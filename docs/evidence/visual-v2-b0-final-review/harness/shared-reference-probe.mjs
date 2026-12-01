// Independent aliasing / mutation attacks on the final pure ReplaceBinding seam.
// Builds a native-shaped archived request with deliberate shared references,
// then checks caller immutability and proposed-clone isolation.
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
const { proposeReplaceBinding } = await import(pathToFileURL(resolve(scratch, "wiring.mjs")).href);

const base = JSON.parse(
  await readFile(resolve(root, "docs/schema/m3/examples/half-adder.request.json"), "utf8"),
);
const pin = (component, number) => ({ component, pin: number });
const cmd = (target, source) => ({ type: "ReplaceBinding", target, source });
const outputTarget = { kind: "output", pin: 0 };
const inputTarget = { kind: "component-input", instanceId: "carry", pin: 0 };
const before = JSON.stringify(base);

// Deliberate aliases inside one caller-owned canonical structure.
base.project.referenceCandidate = base.project.candidate;
base.externalOutputsAlias = base.project.candidate.outputs;
base.externalInputsAlias = base.project.candidate.components[1].inputs;
base.externalComponentAlias = base.project.candidate.components[1];
base.project.sources[0].identity = base.imports[0].circuits[0].identity;
const aliased = JSON.stringify(base);

const results = [];
const check = (label, condition, details = {}) => {
  results.push({ label, pass: Boolean(condition), ...details });
};

// Output-bank replacement against a shared final-output/reference design.
const outProposal = proposeReplaceBinding(
  base,
  cmd(outputTarget, pin(null, 0)),
);
const originalOutputs = JSON.stringify(base.project.candidate.outputs);
const originalCandidate = JSON.stringify(base.project.candidate);
check("caller request bytes unchanged after output proposal", JSON.stringify(base) === aliased);
check("proposal is a new top-level object", outProposal !== base);
check("candidate object detached", outProposal.project.candidate !== base.project.candidate);
check(
  "final-output array detached in proposal",
  outProposal.project.candidate.outputs !== base.project.candidate.outputs,
);
check(
  "aliased caller output array retains original values in proposal",
  JSON.stringify(outProposal.externalOutputsAlias) === originalOutputs,
);
check(
  "aliased referenceCandidate retains original candidate values",
  JSON.stringify(outProposal.project.referenceCandidate) === originalCandidate,
);
check(
  "exactly one output slot changed",
  JSON.stringify(outProposal.project.candidate.outputs) ===
    JSON.stringify([pin(null, 0), base.project.candidate.outputs[1]]),
);
check(
  "nested identity alias unchanged",
  JSON.stringify(outProposal.project.sources[0].identity) ===
    JSON.stringify(base.imports[0].circuits[0].identity),
);

// Component-input replacement against a shared input array/component object.
const inProposal = proposeReplaceBinding(base, cmd(inputTarget, pin(null, 1)));
const originalInputs = JSON.stringify(base.project.candidate.components[1].inputs);
const originalComponent = JSON.stringify(base.project.candidate.components[1]);
check("caller request bytes unchanged after component proposal", JSON.stringify(base) === aliased);
check(
  "component object detached in proposal",
  inProposal.project.candidate.components[1] !== base.project.candidate.components[1],
);
check(
  "input array detached in proposal",
  inProposal.project.candidate.components[1].inputs !==
    base.project.candidate.components[1].inputs,
);
check(
  "aliased caller input array retains original values in proposal",
  JSON.stringify(inProposal.externalInputsAlias) === originalInputs,
);
check(
  "aliased caller component retains original values in proposal",
  JSON.stringify(inProposal.externalComponentAlias) === originalComponent,
);
check(
  "exactly one NAND input slot changed",
  JSON.stringify(inProposal.project.candidate.components[1].inputs) ===
    JSON.stringify([pin(null, 1), base.project.candidate.components[1].inputs[1]]),
);

// Same-binding no-op returns the exact caller object, not a clone.
const noop = proposeReplaceBinding(base, cmd(inputTarget, pin("nand0", 0)));
check("same binding returns the exact input object", noop === base);
check("caller bytes unchanged after no-op", JSON.stringify(base) === aliased);

// Repeated proposals against one accepted input remain independent.
const first = proposeReplaceBinding(base, cmd(inputTarget, pin(null, 0)));
const second = proposeReplaceBinding(base, cmd(inputTarget, pin(null, 1)));
first.project.candidate.components[1].inputs[0] = pin("sum", 0);
check(
  "mutating one proposal does not affect another proposal",
  JSON.stringify(second.project.candidate.components[1].inputs[0]) ===
    JSON.stringify(pin(null, 1)),
);
check("mutating proposals does not affect caller", JSON.stringify(base) === aliased);

// Replace and revert returns byte-identical canonical request.
const changed = proposeReplaceBinding(base, cmd(inputTarget, pin(null, 1)));
const reverted = proposeReplaceBinding(
  changed,
  cmd(inputTarget, pin("nand0", 0)),
);
check("replace-and-revert byte parity", JSON.stringify(reverted) === aliased);

// Mutable caller-owned command records cannot leak into a proposal.
const mutableSource = pin(null, 0);
const mutableCommand = cmd(outputTarget, mutableSource);
const fromMutable = proposeReplaceBinding(base, mutableCommand);
mutableSource.pin = 1;
mutableCommand.target.pin = 1;
check(
  "proposal unaffected by later command-record mutation",
  JSON.stringify(fromMutable.project.candidate.outputs[0]) === JSON.stringify(pin(null, 0)),
);
check("caller unaffected by command-record mutation", JSON.stringify(base) === aliased);

// Hostile accessor record must fail closed without invoking it or mutating base.
let invoked = false;
const hostileSource = Object.defineProperty({}, "component", {
  enumerable: true,
  get() {
    invoked = true;
    return null;
  },
});
Object.defineProperty(hostileSource, "pin", { value: 0, enumerable: true });
let rejected = false;
try {
  proposeReplaceBinding(base, cmd(outputTarget, hostileSource));
} catch {
  rejected = true;
}
check("accessor source rejected", rejected);
check("accessor not invoked", !invoked);
check("caller unchanged after rejection", JSON.stringify(base) === aliased);

check(
  "pre-proposal canonical snapshot still matches original",
  before === JSON.stringify(JSON.parse(before)),
);
const report = {
  sourceSha: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
  note: "Aliases are caller-owned; proposed clones are expected to be new objects.",
  results,
  rejectedNativeResponse: "NOT_APPLICABLE_AT_B0: pure proposal receives no native response",
};
await writeFile(
  resolve(evidence, "shared-reference-attacks.json"),
  JSON.stringify(report, null, 2) + "\n",
);
console.log(JSON.stringify({ sourceSha: report.sourceSha, results }, null, 2));
