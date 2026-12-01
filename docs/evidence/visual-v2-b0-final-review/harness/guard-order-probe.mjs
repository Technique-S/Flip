// Independent guard-order and capacity-boundary probe at the final B0 PR head.
// No production files are modified. Instrumentation is metric-only: a toJSON
// sentinel counts full-request serialization attempts.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";

const root = process.cwd();
const evidence = resolve(root, "docs/evidence/visual-v2-b0-final-review");
const scratch = resolve(root, ".test-tmp/v2b0-final-review");
await mkdir(scratch, { recursive: true });
const esbuild = await import(
  pathToFileURL(resolve(root, "apps/web/node_modules/esbuild/lib/main.js")).href
);
const bundle = resolve(scratch, "commands.mjs");
await esbuild.build({
  entryPoints: [resolve(root, "apps/web/src/visual/commands.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: bundle,
  logLevel: "silent",
});
const { checkInteractiveBudget } = await import(pathToFileURL(bundle).href);
const sample = async () =>
  JSON.parse(
    await readFile(resolve(root, "docs/schema/m3/examples/half-adder.request.json"), "utf8"),
  );

function instrument(r) {
  let calls = 0;
  Object.defineProperty(r.project.comparison, "toJSON", {
    configurable: true,
    enumerable: false,
    value() {
      calls++;
      const rest = { ...this };
      delete rest.toJSON;
      return rest;
    },
  });
  return () => calls;
}

async function observe(label, mutate) {
  const r = await sample();
  await mutate(r);
  const count = instrument(r);
  let accepted = true;
  let message = null;
  try {
    checkInteractiveBudget(r);
  } catch (error) {
    accepted = false;
    message = String(error.message ?? error);
  }
  return { label, accepted, serializationCalls: count(), message };
}

function findProduct(target) {
  for (let n = 1; n <= 255; n++) {
    for (let external = 0; external <= 255; external++) {
      const w = n + external; // all replacement components are NANDs (A=1)
      if (target % w) continue;
      const p = target / w;
      const outputs = p - 2 * n;
      if (outputs >= 1 && outputs <= 255) return { n, external, outputs, p, w };
    }
  }
  return null;
}
async function productCase(target) {
  const shape = findProduct(target);
  if (!shape) throw new Error(`no shape for ${target}`);
  const r = await sample();
  r.project.candidate.nIn = shape.external;
  r.project.candidate.components = Array.from({ length: shape.n }, (_, i) => ({
    kind: "NAND",
    instanceId: `part${i}`,
    inputs: [
      { component: null, pin: 0 },
      { component: null, pin: 1 },
    ],
  }));
  r.project.candidate.outputs = Array.from({ length: shape.outputs }, () => ({
    component: null,
    pin: 0,
  }));
  return r;
}
async function padTo(targetBytes, multibyte = false) {
  const r = await sample();
  const unit = multibyte ? "é" : "x";
  r.project.comparison.trustAssertion = "";
  const emptyBytes = new TextEncoder().encode(JSON.stringify(r)).length;
  const delta = targetBytes - emptyBytes;
  const width = multibyte ? 2 : 1;
  if (delta < 0 || delta % width) throw new Error(`cannot hit ${targetBytes} exactly`);
  r.project.comparison.trustAssertion = unit.repeat(delta / width);
  const actual = new TextEncoder().encode(JSON.stringify(r)).length;
  if (actual !== targetBytes) throw new Error(`padding mismatch ${actual} != ${targetBytes}`);
  return r;
}

const rows = [];
rows.push(
  await observe("score 64,440 (178 NANDs)", (r) => {
    r.project.candidate.components = Array.from({ length: 178 }, (_, i) => ({
      kind: "NAND",
      instanceId: `part${i}`,
      inputs: [
        { component: null, pin: 0 },
        { component: null, pin: 1 },
      ],
    }));
    r.project.candidate.outputs = [
      { component: "part176", pin: 0 },
      { component: "part177", pin: 0 },
    ];
  }),
);
const atLimit = findProduct(65000);
if (!atLimit) throw new Error("no 65,000 shape");
for (const [label, extraOutputs] of [
  ["score 65,000 exact limit", 0],
  ["score 65,250 first reachable above limit", 1],
]) {
  rows.push({
    label: `${label} shape`,
    shape: { ...atLimit, outputs: atLimit.outputs + extraOutputs },
  });
  rows.push(
    await observe(label, async (r) => {
      Object.assign(r, await productCase(65000));
      if (extraOutputs) r.project.candidate.outputs.push({ component: null, pin: 0 });
    }),
  );
}
for (const count of [255, 256]) {
  rows.push(
    await observe(`external inputs ${count}`, (r) => {
      r.project.candidate.nIn = count;
      r.project.candidate.components = [];
    }),
  );
}
for (const count of [255, 256]) {
  rows.push(
    await observe(`outputs ${count}`, (r) => {
      r.project.candidate.outputs = Array.from({ length: count }, () => ({
        component: null,
        pin: 0,
      }));
    }),
  );
}
for (const [label, bytes, multibyte] of [
  ["UTF-8 bytes 1,048,576", 1048576, false],
  ["UTF-8 bytes 1,048,577", 1048577, false],
  ["UTF-8 bytes 1,048,576 multibyte", 1048576, true],
  ["UTF-8 bytes 1,048,578 multibyte", 1048578, true],
]) {
  rows.push(await observe(label, async (r) => Object.assign(r, await padTo(bytes, multibyte))));
}
rows.push(
  await observe("malformed source nOut fallback", (r) => {
    delete r.project.sources[0].nOut;
  }),
);

const report = {
  sourceSha: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
  note: "Metric-only instrumentation; no project transport change and no native claim.",
  cases: rows,
};
await writeFile(resolve(evidence, "guard-order-probe.json"), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({ sourceSha: report.sourceSha, cases: rows }, null, 2));
