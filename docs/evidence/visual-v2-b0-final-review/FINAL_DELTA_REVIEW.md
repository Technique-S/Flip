# P7-V2-B0 final-head independent delta review

## Exact targets and ancestry (verified locally after fetch)

| Item | SHA | Verification |
|---|---|---|
| Accepted baseline | `2fa7281ba01557f484cef2878e484b6e16f3ffd2` | ancestor of PR head (`merge-base --is-ancestor` exit 0) |
| Previously reviewed implementation | `b4ff854c1b4b5e2164f8dee1bebd5575cf98e227` | ancestor of PR head (exit 0) |
| Final production implementation | `35d997aa161fa7ce5fa1e156453bb69f33ef80c1` | ancestor of PR head (exit 0) |
| **Reviewed final PR head** | **`8563e9ae3f1f64bf00166d8b6bdfa2e5816e5f5e`** | GitHub API PR #15 `head.sha` matches; check runs all reference this SHA |
| Original independent evidence | `dedacc09603091e754d771c28144b9d09e33f23c`, `b15c111d8f6ae694adaf84d56ee427d6a2642558` | both objects exist and remain unchanged; no edits made to those branches |

PR #15 state via GitHub API: `state=open`, `draft=true`, `merged=false`, `mergeable_state=clean`, 5 commits, 83 changed files, 21,879 additions / 47 deletions. The review branch was created at the exact final PR head; the earlier CONDITIONAL PASS at `b4ff854` does **not** cover the two later production commits and is not reused as evidence for them.

## Delta `b4ff854..8563e9a`

Commits, in order:
1. `35550556d29081a506ddff2e5d9899dd08e21889` — `fix: retain table guards before request serialization`.
2. `35d997aa161fa7ce5fa1e156453bb69f33ef80c1` — `fix: isolate binding replacement from shared design references`.
3. `8563e9a` — documentation/evidence only.

Production and test delta (3 files, +57/−5):

| Path | Change |
|---|---|
| `apps/web/src/visual/commands.ts` | `interactiveCapacity` split: `pinTableCapacity` computes P/W/score/counts without serializing; `checkInteractiveBudget` checks score, nIn, outputs first, then computes `size(requestKey(r))` only for the byte limit. Thresholds/order unchanged. |
| `apps/web/src/visual/wiring.ts` | After `structuredClone`, detaches `project.candidate`, the changed component/its inputs array, or the outputs array, so aliases retained in the clone keep their original values. |
| `apps/web/tests/visual-wiring.spec.ts` | Additive regressions for guard order and aliasing. |

All other 80 changed files are new documentation under `docs/ux/visual-v2-b/implementation/**`. Against the accepted baseline the production delta remains only these three files (+1012/−47). **No schema, backend/Python, canonical fixture, CI workflow, release-integrity, trust-policy, dependency lock or accepted evidence file changed.** Frozen docs and all prior independent evidence remain untouched.

## Independent disposition

| Item | Disposition |
|---|---|
| F1 remediation | **PASS** — guard order verified with a serialization sentinel (0 calls on precheck failures, 1 on byte check); exact 65,000 acceptance, first reachable 65,250 rejection, 255/256 and 1 MiB boundaries unchanged; accurate cause-specific diagnostics. See `GUARD_AND_CAPACITY_RETEST.md`. |
| F2 remediation | **PASS** — 15 hostile pin records, sparse tuple, accessor non-invocation, prototype cases. See `final-regressions.json`. |
| Atomic binding correctness | **PASS** — exactly one slot, no-op identity, self/forward rejection, fan-out, REF input and output slots, native compose agreement. |
| Shared-reference immutability | **PASS** — 25/25 aliasing and mutation attacks. See `SHARED_REFERENCE_ATTACKS.md`. |
| Native validation preservation | **PASS** — 28/28 native compose/parse cases at the exact head. |
| Guard ordering / resource controls | **PASS** — no capacity limit raised; no expensive serialization before required prechecks. |
| Captured-base deferral | **SAFE AT B0** — no reachable commit path; see `TRANSACTION_BOUNDARY_DECISION.md`. B1 requirements documented, not claimed implemented. |
| Exact-head CI / custody | **PASS** (hosted 4/4 success; local 89 browser, 28 showcase, lint/build/parity/release/ruff/custody); local full Python remains conditional — see `CI_AND_CUSTODY_VERIFICATION.md`. |
| SEC-01 | **OPEN/HIGH**, unchanged; functional green does not close it. |

## Findings

1. No production defect found in the two post-review fixes. Both corrections are narrow and additive to the pure command boundary.
2. The 65,001 exact score is not constructible under the ≤255 interface bounds (`65,001` has no factor pair with P=2n+O, W=n+E in range); the smallest reachable score above the limit is 65,250. The guard is strict `>65,000`, so the boundary is still exercised exactly.
3. Codex's retained 691-pass/11-fail local Python run and 11 isolated retries are preserved as historical evidence. This reviewer's independent full run at the exact final head was clean: **702 passed in 732.85 s**, so the earlier local timing uncertainty is resolved without rewriting it.
4. B1/B2 interaction, transaction and physical-device behavior remain unimplemented and untested; no B0 evidence may be read as closing them.

**Overall verdict for this delta: CONDITIONAL PASS** — functional B0 correctness is established at the exact final head; merge readiness is gated by the retained local full-Python uncertainty and the formal B1 transaction authorization, not by a production defect.
