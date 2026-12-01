# CI, local suite and custody verification (final head `8563e9a`)

## Hosted exact-head CI (GitHub Checks API)

`GET /repos/Technique-S/Flip/commits/8563e9ae.../check-runs` returned `total_count=4`;
all four check runs have `status=completed` and `conclusion=success`, all keyed to
the exact final PR head:

| Job | Run | Conclusion |
|---|---|---|
| contracts (ubuntu-latest) | [45972793311](https://github.com/Technique-S/Flip/actions/runs/45972793311/job/140417067942) | success |
| contracts (windows-latest) | [45972793311](https://github.com/Technique-S/Flip/actions/runs/45972793311/job/140417068267) | success |
| contracts (ubuntu-latest) | [45972802143](https://github.com/Technique-S/Flip/actions/runs/45972802143/job/140417098436) | success |
| contracts (windows-latest) | [45972802143](https://github.com/Technique-S/Flip/actions/runs/45972802143/job/140417098433) | success |

GitHub API PR #15: `state=open`, `draft=true`, `merged=false`, `mergeable_state=clean`,
`head.sha=8563e9ae...`, base `2fa7281...`. Older implementation-head CI runs
(45913094979 / 45913100097 at `35d997a`) are **not** substituted for the final head.

## Local suites executed at the exact head

| Command | Result | Evidence |
|---|---|---|
| `npx playwright test --config playwright.config.mjs` | **89 passed**, 0 failed/skipped | `browser-local.txt` |
| `node apps/showcase/build.mjs` then `node apps/showcase/test.mjs` | **28 passed** | `showcase-local.txt` |
| `npm run lint --prefix apps/web` | exit 0 (31 files) | `local-checks.txt` |
| `npm run build --prefix apps/web` | exit 0 (`tsc --noEmit` + build) | `local-checks.txt` |
| `node docs/schema/check-canonical.mjs` | 6 canonical vectors passed | `local-checks.txt` |
| `node scripts/check_m45_release_package.mjs` | PASS: 19 checksummed inert files, 130 local links, no scripts/server/RPC/wallet | `local-checks.txt` |
| `python -m ruff check .` | All checks passed (see note) | `local-checks.txt` |

Setup caveat retained honestly: the first showcase attempt produced 2 passed /
26 failed because `apps/showcase/dist` had not been built (`ERR_FILE_NOT_FOUND` on
`dist/revision.html`). After the unchanged build step, the full showcase passed
28/28. This was a missing-artifact setup failure, not a product change, and is
not relabeled as a clean first attempt. Ruff initially reported 11 line-length
errors, all in this reviewer's new harness file; they were wrapped and the final
check passed. No production file was edited to obtain a green result.

## Reported 691-pass / 11-fail local Python run

Codex's retained evidence (`implementation/b0-evidence/python-first-failures.json`,
`python-retry-observations.json`): initial full local run **691 passed / 11 failed**
in 2051.05 s. The 11 failures are:

- 3 × 5,000-gate benchmarks returning `INTERRUPTED` → UNKNOWN via `WINDOWS_JOB_COMMIT`;
- a 120 s corpus-regeneration subprocess timeout;
- worker-cleanup and CLI/API compare cases returning UNKNOWN instead of SAT/DIFFERENT;
- 4 agent-portable cases (`OPERATION_DEADLINE` / `BUDGET_EXHAUSTED` instead of COMPLETE/CANCELLED/STALE) plus one CLI/API reproduction-hash mismatch.

All 11 passed in a **separate** 180.28 s retry at the implementation head. The
original full-run M3/M4 acceptance reports remain FAIL and are retained. That
history is preserved, not relabeled.

**Independent clean full run at the exact final head:** this reviewer executed
`python -m pytest -q --tb=line` from `8563e9ae...` and observed
**702 passed in 732.85 s (0:12:12), 0 failures**, recorded in
`pytest-full-local.txt`. This is a single clean invocation at one exact head and
supersedes the earlier local uncertainty for merge-readiness purposes; the older
691/11 run and its isolated retries remain untouched as historical evidence.

## Custody / credential checks

`python scripts/check_m1_repository.py --require-clean` was executed on the
independent evidence commit `a0e739bbf566187ea89e734534b88caa59c2c359` (clean
working tree) and returned **PASS**. Release trust/bootstrap, canonical parity
and release-package integrity were independently executed above and passed. No
wallet, signing, RPC expansion, broadcast, deployment or public solver hosting
was performed; SEC-01 remains OPEN/HIGH.
