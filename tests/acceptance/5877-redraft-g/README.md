# Acceptance test for #5877, blind redraft g: AC4, two sessions granted in turn

Written blind from issue #5877 (its criterion AC4), the design sections it links (`node scripts/design-section.mjs
--issue 5877`: Check input: playtest, Replica `deep_drive`, Parallel sessions and plan limits), the dispute line in
this job's brief, and the base commit `77dd5dfb16` (main). No other suite or branch of this issue was read.

Dispute line: a session kept from every replica while the other session plays its runs must read as waiting for that
whole time, even when the other session's replica holds come one after another with short gaps between them, and on a
machine where one play takes only tens of milliseconds (the reference Mac).

## The surface

The smallest real one: an extension host (`packages/extension-host`, its public entry) with the first-party playtest
plug-in (`packages/checks/playtest`) installed and loaded, a real lease table (`packages/leases`, `openLeases`) that
declares the replica kind at a bound of four set for the test (`pool(4)`), and four real `deep-drive` processes
(`target/debug/deep-drive`, built with `cargo build -p deep-replica --bin deep-drive`) that play each call the host
hands its replica. The piece is the playtest kit's maze (`packages/checks/playtest/fixtures/maze.wasm`) with its route
bot, played for 120 s a run. Two check runs, one a session, each ask for twenty runs at once through `runCheck`.

The lease table is wrapped only to read it: each replica lease granted and released is timed by its holder as it
passes through, and every call goes on to the real table.

The reading: for each session, the longest stretch from the two checks' start to that session's last release during
which it held no replica lease. Nothing the other session does ends that stretch, so a gap between the other
session's holds can't reset it; only the waiting session's own grant does. It must be no longer than one run's
length, the longest replica hold of either session, plus the lease's turn of 250 ms (drafted): the lease hands a
freed replica to the oldest ask at that ask's next turn. Its failure names each session's wait, where it began, the
run's length and the turn.

## Criterion, test, twin

| Criterion | Test | Twin | Runs on | Reading |
|---|---|---|---|---|
| `#5877.98cd357e` AC4 | `in-turn.test.ts` | base `77dd5dfb16` | Spark (Linux), any machine | passes on the Spark, 2026-12-21, unit blind-5877g-2: both checks pass with testsRun 20 and at_once 4, each session's longest wait within one run and the turn (4.3 s for the test) |
| `#5877.98cd357e` AC4 | `in-turn.test.ts` | `one-session-lease`: the host's play takes its replica lease as one holder's, every replica to the session that asked first until it is done (`packages/extension-host/src/host.ts`) | Spark (Linux), any machine | fails at its wait assertion on the Spark, 2026-12-21, unit blind-5877g-2: one session waited 2372 ms with no replica from the start, against one run's length of 269 ms and the turn of 250 ms (518 ms); the other waited 9 ms |

Run: `node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5877-redraft-g --no-file-parallelism`,
after `npm ci`, `npm run build --workspaces` and the `deep-drive` build. A missing `deep-drive` fails BLOCKED.
The reference Mac's reading is the implementing session's to take; this job ran nothing there.

On the Spark the suite's type check passed. `node scripts/repo-rules.mjs` exited 1 on two findings that name no file of this folder
(`INVALID deps` reading `crates/deep-fonts/Cargo.toml`, and `BLOCKED physics-build`), main's, listed and not proven.
