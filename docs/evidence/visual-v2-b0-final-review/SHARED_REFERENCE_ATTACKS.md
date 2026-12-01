# Shared-reference isolation attacks (exact head `8563e9a`)

Harness: `harness/shared-reference-probe.mjs`; raw output: `shared-reference-attacks.json`.
The harness bundles the checkout's real `commands.ts` and `wiring.ts`, constructs a
native-shaped archived request with deliberate aliases, and observes only. No
production code, fixture or accepted request is edited.

## Constructed aliases (caller-owned)

- `project.referenceCandidate === project.candidate` (shared whole design).
- `externalOutputsAlias === project.candidate.outputs` (shared final-output array).
- `externalInputsAlias === components[1].inputs` (shared NAND input array).
- `externalComponentAlias === components[1]` (shared component object).
- `project.sources[0].identity === imports[0].circuits[0].identity` (nested REF metadata alias).

Byte snapshot of the caller request was taken before and after every operation.

| Attack / assertion | Observed |
|---|---|
| Caller bytes unchanged after output proposal | PASS |
| Caller bytes unchanged after component proposal | PASS |
| Caller bytes unchanged after no-op / rejection | PASS |
| Proposal is a new top-level object | PASS |
| `candidate` object detached in proposal | PASS |
| Final-output array detached in proposal | PASS |
| Component object and input array detached in proposal | PASS |
| Aliased caller output array retains original values in proposal | PASS |
| Aliased `referenceCandidate` retains original candidate values | PASS |
| Aliased caller input array / component retain original values | PASS |
| Nested identity alias unchanged | PASS |
| Exactly one output slot changed | PASS |
| Exactly one NAND input slot changed | PASS |
| Same binding returns the **exact** input object (`===`) | PASS |
| Mutating one proposal does not affect a second proposal from the same base | PASS |
| Mutating proposals does not affect the caller | PASS |
| Replace-and-revert byte parity | PASS |
| Later mutation of caller-owned command record does not affect proposal | PASS |
| Accessor source rejected and getter not invoked | PASS |
| Rejected native compose response | NOT_APPLICABLE_AT_B0 — the pure proposal has no response channel; must be tested by the B1 transaction coordinator |

**Result: 25/25 executed structural/byte assertions passed.** The fix at
`wiring.ts:97-110` (detaching candidate and the changed path after
`structuredClone`) prevents clone-internal aliases from carrying the replacement
into `referenceCandidate` or other shared arrays. Expected new objects are
confined to the proposed clone; all retained values in the accepted input are
byte-identical. This is structural isolation plus canonical byte equivalence,
not a new canonical encoding or hash.
