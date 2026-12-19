# #6029 runs, 2026-12-18 (Mac, 18 cores, local time)

Every run went under `node scripts/throttle.mjs test --wait 240 --`, as `node node_modules/vitest/vitest.mjs run --root tests/acceptance/<folder> [file] --no-file-parallelism --testTimeout=600000 --hookTimeout=600000 --reporter=verbose`. The load is the 1-minute load average read at each run's start. Trees other than this checkout are exports of 2500bfa8d8 with this checkout's `node_modules`, every workspace's `dist` and `target/debug`'s four binaries, the redraft folders copied in, and the listed plant or twin applied with its `lines.json` and `packages/hub` rebuilt.

## The plants

- `plants/hub-answers-pr-late`: the hub acks a PreToolUse hook that matched `pr-needs-ask` 400 ms late, so deep-hook misses its 50 ms and holds the call with its own words, as on 21fc30a468. Every other hook is answered at once.
- `plants/refusal-drops-part-of`: `closesGate` refuses on its own ruling, but its words drop "Say Part of #n instead": `… while a requirement of <task> is unproven: <left>.`

## The disputed tests on the late hub: FAIL on the hold's words

| Test | Load | Outcome |
|---|---|---|
| `322-redraft-b/part-of.test.ts` | 39.89 | FAIL: the refusal keeps the pull request at Part of: expected 'deep-hook: spooled …' to contain 'Part of #7' |
| `322-redraft-a/part-of.test.ts` | 55.40 | FAIL: the refusal must keep the pull request at Part of: expected 'deep-hook: spooled …' to contain 'Part of #7' |
| `322/coverage.test.ts`, its tree a git checkout | 15.41 | FAIL: AC9 #322.5c042dfa the refusal names Part of: deep-hook: spooled …, but its sync didn't finish within the hook's 50 ms |

A first run of `322/coverage.test.ts` in a tree with no `.git` failed earlier, at its tag check: the hub lands a session outside any repo in a workspace of its own, where no test is tagged. That run is not evidence either way, and the tree was made a git checkout for the run above.

## The redrafts

| Where | `322-redraft-6029a` | `322-redraft-6029b` |
|---|---|---|
| Its job's base run, 2500bfa8d8 | 2 passed (load 39.4) | 2 passed (load 91.1) |
| This checkout at c0a0f9d1db, the retirement in (load 10.85, 10.65) | 2 passed | 2 passed |
| This checkout at 75e498d648, main merged, workspaces rebuilt, the base's binaries (load 85.74, 79.67) | 2 passed | INCONCLUSIVE, unplanted: the machine's own load made deep-hook miss its window, at the session start (closes, "1-minute load 79.7 on 18 cores") and at the PR saying Closes #322 (coverage, "1-minute load 76.4 on 18 cores"); not run again |
| Late hub (load 14.97, 15.93) | closes and coverage INCONCLUSIVE: deep-hook didn't hand the session's PreToolUse hook to the hub in time …; 1-minute load 14.8 / 15.0 on 18 cores | closes and coverage INCONCLUSIVE: … deep-hook did not hand the hook to the hub in time, so the hub never ruled on it (1-minute load 15.6 / 15.9 on 18 cores) |
| Refusal drops Part of (load 14.82, 15.61) | closes FAIL: the refusal must keep the pull request at "Part of"; coverage passed (below) | closes and coverage FAIL: the refusal must keep … at "Part of" |
| Twin `unproven-means-uncovered` / `unchecked-criteria-not-unproven` (#322.91ab2030) | closes FAIL: the refusal must name R1 (…), which no verdict has proven | closes FAIL: the refusal must name the unproven criterion … or its requirement R2 |
| Twin `coverage-not-from-tags` / `untagged-criterion-takes-folder-test` (#322.5c042dfa) | coverage FAIL: the requirement quoting #322.91ab2030 must take as its check the test in tests/acceptance/322/ tagged with that ID | coverage FAIL: the criterion #322.e6d2a70c has no tagged test, so it must be uncovered, with no check |

`322-redraft-6029a`'s coverage test passes on the refusal that drops Part of: the refusal quotes each unproven criterion, and two of its criteria's texts say "Part of", which its `/\bpart of\b/i` reads. `322-redraft-6029b`'s coverage test reads the refusal with its own criterion's text taken out and fails there, so #322.5c042dfa's refusal words stay held; the retired `322/coverage.test.ts` maps to `322-redraft-6029b`.
