// Independent F1/F2 + pure binding-command regressions at the final PR head.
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
for (const [entry, out] of [
  ["apps/web/src/visual/commands.ts", "commands.mjs"],
  ["apps/web/src/visual/wiring.ts", "wiring.mjs"],
]) {
  await esbuild.build({
    entryPoints: [resolve(root, entry)],
    bundle: true,
    platform: "node",
    format: "esm",
    outfile: resolve(scratch, out),
    logLevel: "silent",
  });
}
const commands = await import(pathToFileURL(resolve(scratch, "commands.mjs")).href);
const wiring = await import(pathToFileURL(resolve(scratch, "wiring.mjs")).href);
const sample = async () =>
  JSON.parse(
    await readFile(resolve(root, "docs/schema/m3/examples/half-adder.request.json"), "utf8"),
  );
const pin = (component, number) => ({ component, pin: number });
const cmd = (target, source) => ({ type: "ReplaceBinding", target, source });
const rows = [];
const record = (caseId, pass, detail = {}) => rows.push({ caseId, pass, ...detail });

const base = await sample();
const frozen = JSON.stringify(base);

// F2 corpus on the shared normalizer.
let getterInvoked = false;
const getterPin = Object.defineProperty({}, "component", {
  enumerable: true,
  get() {
    getterInvoked = true;
    return null;
  },
});
Object.defineProperty(getterPin, "pin", { value: 0, enumerable: true });
const corpus = [
  ["plain", pin(null, 0), true],
  ["object-literal prototype", { component: null, pin: 0, __proto__: { x: 1 } }, true],
  ["null prototype", Object.assign(Object.create(null), pin(null, 0)), true],
  ["inherited + decoys", Object.assign(Object.create({ component: null, pin: 0 }), { a: 1 }), false],
  ["getter", getterPin, false],
  ["symbol extra", { component: null, pin: 0, [Symbol("x")]: 1 }, false],
  [
    "non-enumerable extra",
    Object.defineProperty({ component: null, pin: 0 }, "x", { value: 1, enumerable: false }),
    false,
  ],
  ["JSON own __proto__", JSON.parse('{"component":null,"pin":0,"__proto__":{"x":1}}'), false],
  ["computed __proto__", { component: null, pin: 0, ["__proto__"]: { x: 1 } }, false],
  ["negative pin", pin(null, -1), false],
  ["bool pin", pin(null, true), false],
  ["NaN pin", pin(null, Number.NaN), false],
  ["unsafe pin", pin(null, Number.MAX_SAFE_INTEGER + 1), false],
  ["missing pin", { component: null }, false],
  ["extra key", { component: null, pin: 0, extra: 1 }, false],
];
for (const [label, value, shouldAccept] of corpus) {
  let accepted = true;
  try {
    commands.proposeNand(base, {
      type: "AddNand",
      instanceId: "probe",
      inputs: [value, pin(null, 0)],
    });
  } catch {
    accepted = false;
  }
  record(`F2/${label}`, accepted === shouldAccept, { accepted, shouldAccept });
}
record("F2/getter not invoked", !getterInvoked);

let sparseAccepted = false;
try {
  commands.proposeNand(base, { type: "AddNand", instanceId: "p", inputs: [pin(null, 0), ,] });
  sparseAccepted = true;
} catch {
  sparseAccepted = false;
}
record("F2/sparse tuple rejected", !sparseAccepted);

// F1 exact capacity diagnostics.
const budget = [178, 179].map((n) => {
  const r = structuredClone(base);
  r.project.candidate.components = Array.from({ length: n }, (_, i) => ({
    kind: "NAND",
    instanceId: `part${i}`,
    inputs: [pin(null, 0), pin(null, 1)],
  }));
  r.project.candidate.outputs = [pin(`part${n - 2}`, 0), pin(`part${n - 1}`, 0)];
  let message = null;
  try {
    commands.checkInteractiveBudget(r);
  } catch (error) {
    message = String(error.message ?? error);
  }
  return { n, product: (2 * n + 2) * (n + 2), message };
});
record(
  "F1/178 accepted",
  budget[0].message === null && budget[0].product === 64440,
  budget[0],
);
record(
  "F1/179 exact diagnostic",
  /65,160/.test(budget[1].message ?? "") &&
    /65,000/.test(budget[1].message ?? "") &&
    /unchanged/i.test(budget[1].message ?? "") &&
    !/CLI for larger designs/.test(budget[1].message ?? ""),
  budget[1],
);

// Pure binding command matrix.
const target = { kind: "component-input", instanceId: "carry", pin: 0 };
const one = wiring.proposeReplaceBinding(base, cmd(target, pin(null, 0)));
const diff = [];
for (let i = 0; i < base.project.candidate.components.length; i++) {
  const a = base.project.candidate.components[i];
  const b = one.project.candidate.components[i];
  a.inputs.forEach((p, j) => {
    if (JSON.stringify(p) !== JSON.stringify(b.inputs[j])) diff.push(`component[${i}].inputs[${j}]`);
  });
}
record("WB-01 exactly one slot", JSON.stringify(diff) === '["component[1].inputs[0]"]', { diff });
record(
  "WB-01 other sections preserved",
  JSON.stringify(one.imports) === JSON.stringify(base.imports) &&
    JSON.stringify(one.project.sources) === JSON.stringify(base.project.sources) &&
    JSON.stringify(one.project.comparison) === JSON.stringify(base.project.comparison) &&
    JSON.stringify(one.project.candidate.outputs) === JSON.stringify(base.project.candidate.outputs),
);
record("WB-01 caller bytes unchanged", JSON.stringify(base) === frozen);
record(
  "WB-11 no-op identity",
  wiring.proposeReplaceBinding(base, cmd(target, pin("nand0", 0))) === base,
);
let forwardRejected = false;
try {
  wiring.proposeReplaceBinding(base, cmd({ kind: "component-input", instanceId: "nand0", pin: 0 }, pin("carry", 0)));
} catch {
  forwardRejected = true;
}
record("WB-05 forward source rejected", forwardRejected);
const refInput = wiring.proposeReplaceBinding(
  base,
  cmd({ kind: "component-input", instanceId: "nand0", pin: 1 }, pin(null, 0)),
);
record(
  "WB-09 REF input replacement",
  JSON.stringify(refInput.project.candidate.components[0].inputs[1]) === JSON.stringify(pin(null, 0)),
);
const out = wiring.proposeReplaceBinding(base, cmd({ kind: "output", pin: 0 }, pin(null, 0)));
record(
  "WB-10 output slot replacement",
  JSON.stringify(out.project.candidate.outputs[0]) === JSON.stringify(pin(null, 0)) &&
    out.project.candidate.outputs.length === base.project.candidate.outputs.length,
);
const fan = wiring.proposeReplaceBinding(
  base,
  cmd({ kind: "component-input", instanceId: "sum", pin: 0 }, pin(null, 0)),
);
record("WB-06 fan-out allowed", JSON.stringify(fan.project.candidate.components[2].inputs[0]) === JSON.stringify(pin(null, 0)));

const report = {
  sourceSha: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
  results: rows,
  summary: { passed: rows.filter((r) => r.pass).length, total: rows.length },
};
await writeFile(
  resolve(evidence, "final-regressions.json"),
  JSON.stringify(report, null, 2) + "\n",
);
console.log(JSON.stringify({ sourceSha: report.sourceSha, ...report.summary, failures: rows.filter((r) => !r.pass) }, null, 2));
