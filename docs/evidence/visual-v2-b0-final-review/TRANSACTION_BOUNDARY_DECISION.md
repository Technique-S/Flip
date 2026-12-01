# Captured-base transaction deferral decision (final head `8563e9a`)

## Requirement and prior review finding

- `P7_V2_B_INTEGRATION_PLAN.md:68` assigns B0 the pure ReplaceBinding proposal **and** the captured-base transaction contract, without enabled canvas wiring.
- `P7_V2_B_WIRING_CONTRACT.md:40` requires an internal envelope capturing session identity, accepted revision, exact full-request fingerprint and previous target binding; lines 48-51 require base/token rechecks before a single commit.
- The earlier independent review at `b4ff854` recorded this as an **IMPORTANT gap** because the pure function had no envelope. That finding is preserved, not silently reclassified.

## What the final head actually exposes

Static review of the exact final head:

- `apps/web/src/visual/commands.ts` and `apps/web/src/visual/wiring.ts` export pure synchronous functions only. `proposeReplaceBinding` (`wiring.ts:54-109`) takes `(acceptedExecution, command)`, clones, replaces one slot and returns; it receives no history, proof, session, token, `AbortSignal`, storage or graph-store object.
- Repository-wide search for `proposeReplaceBinding`/`normalizeReplaceBinding` in `apps/web/src` found **only their definitions in `wiring.ts`**. There is no caller in any UI component, agent path, callback, store adapter, route or effect.
- No production UI edit mode or wire-commit control was added; `visual-wiring.spec.ts:689` asserts pure commands initiate no `fetch` and the live canvas stays read-only. No new API route or schema exists.
- `B0_COMMAND_AND_TRANSACTION_CONTRACT.md:30-42` explicitly specifies the seam as **not implemented**, records the authorization refinement that only a successful authorized commit may invalidate current proof, and states B1 must implement and independently verify it. `B0_HANDOFF.md:22` and PR #15 description say the same.

Therefore there is **no reachable wire-commit path** at B0. The deferral is a scope decision made in the approved authorization, not an omission hidden inside a working commit path. It is **not a BLOCKER** for B0. It would become a BLOCKER if any production caller began applying the proposal without the coordinator; no such caller exists at this head.

## Safe-deferral boundary

B0 legitimately establishes: exact one-slot proposal, no-op identity, alias isolation, local capacity/display guards, and native compose as the required authority for both base and proposal. It does **not** establish any commit, retry, cancellation, proof or history transition. No test at B0 may be relabeled as covering those.

## Mandatory B1 implementation and acceptance list

B1 must implement and independently test, before any wiring activation:

1. **Session identity** captured from the shared idle editor and rechecked on response.
2. **Accepted revision** captured and rechecked; a reused `projectId` cannot commit into a new session.
3. **Full-request fingerprint** (`requestKey` of the complete accepted Execution, explicitly not a canonical hash) captured with a clean copy of the previous binding and rechecked against an immutable proposed payload.
4. **Previous target binding** captured and rechecked before commit.
5. **Native compose authority** via the existing `POST /api/v1/compose` with `AbortSignal`; no alternate validator, no optimistic React Flow mutation, no second engine.
6. **Stale/aborted/malformed response rejection**, including generation guards, synchronous pending lock, and the rule that backend work finishing after client abort never commits.
7. **Exactly-once history advancement**: one bounded complete-request entry, revision/dirty transition and Redo clearing only on a successful, still-authorized commit; no-op makes no POST/history/proof change.
8. **Proof invalidation** on successful commit only, retaining prior comparisons as historical; Undo never restores an old proof as current; pending proposals block incompatible execution/export without presenting proposal proof.
9. **Concurrent and duplicate-submit safeguards**, StrictMode/replay idempotence, recovery of complete base-bound proposals, keyboard/tap interaction and gesture token cleanup.

Classifications for this review: B0 transaction behavior = **DEFERRED / NOT IMPLEMENTED**, deferral safety = **PASS**, B1 transaction readiness = **NOT STARTED / NOT TESTED**.
