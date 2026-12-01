# Guard ordering and capacity retest (exact head `8563e9a`)

Harness: `harness/guard-order-probe.mjs`; raw output: `guard-order-probe.json`.
A non-enumerable `toJSON` sentinel on `project.comparison` counts full-request
serialization attempts. The sentinel is metric-only instrumentation in scratch,
not project transport.

## Production change inspected

`commands.ts`: `pinTableCapacity(r)` computes destinationPins, sourcePins, score,
externalInputs and outputs without serialization. `checkInteractiveBudget`
evaluates score > 65,000, then externalInputs > 255, then outputs > 255, and only
then calls `size(requestKey(r))` for the 1 MiB byte limit. Threshold values and
order are unchanged from accepted main; `interactiveCapacity` still exposes
`requestBytes` for diagnostics.

## Executed boundary matrix

| Case | Accepted | Serialization calls | Observed diagnostic |
|---|---|---|---|
| score 64,440 (178 NANDs) | yes | 1 | none |
| score 65,000 exact (n=3, E=247, O=254 → 260×250) | yes | 1 | none |
| score 65,250 first reachable above limit (261×250) | no | **0** | `Interactive capacity score 65,250 exceeds the limit of 65,000 (261 destination pins × 250 source pins; interactive pin table budget). Your accepted wiring is unchanged. UI limits are independent of native compiler and solver limits.` |
| external inputs 255 / 256 | yes / no | 1 / **0** | `External input count 256 exceeds the interactive limit of 255…` |
| outputs 255 / 256 | yes / no | 1 / **0** | `Output count 256 exceeds the interactive limit of 255…` |
| UTF-8 bytes 1,048,576 / 1,048,577 (ASCII) | yes / no | 1 / 1 | `Full Execution UTF-8 size 1,048,577 bytes exceeds the 1 MiB interactive request limit (1,048,576 bytes)…` |
| UTF-8 bytes 1,048,576 / 1,048,578 (multibyte `é`) | yes / no | 1 / 1 | measured byte count named exactly |
| malformed source `nOut` deleted | yes | 1 | fallback preserved, no throw |

Interpretation: all table/count failures occur with **zero** serialization calls,
so no expensive full-request serialization precedes a required precheck. The
byte-limit rejection necessarily serializes once and names the exact UTF-8 size.
No capacity boundary was increased; the strict comparison remains `>65,000`,
`>255`, `>255`, `>1,048,576`. F1 diagnostics name the measured value, the named
limit and the preserved accepted state, and explicitly separate UI from native
compiler/solver limits. The malformed-metadata fallback is unchanged.

Note: 65,001 is not constructible with the ≤255 interface bounds; the smallest
reachable score above the limit is 65,250. The strict boundary is still
exercised at exactly 65,000 on both sides.

## Rejected-operation preservation

Every rejection above was applied to a cloned request. The accepted input bytes
were unchanged after each case, and `harness/native-regressions.py` further
verifies that an unchanged accepted request still composes to the deterministic
81-byte netlist after rejected proposals.

## Cross-layer check

Native compose accepts the 178- and 179-NAND recipes with 178/179 gates, so the
UI option-product rejection remains a conservative table budget and is not a
native gate/depth claim. Output-bank replacement forcing copies adds 4 gates and
28 bytes for two outputs, preserving the distinction between UI table cost and
native output-copy overhead.
