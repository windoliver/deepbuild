# Acceptance tests for #6363: a work run ends an attempt that hangs

Written blind from issue #6363 (Scope, the seven criteria, Proof), its two design sections and the base `9c28e3f4ad`, by a
job that saw no implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft.

| AC | ID | What the test reads | File |
| --- | --- | --- | --- |
| AC1 | `#6363.c81b94e5` | One slot. #100's agent writes an uncommitted file and hangs in a Bash call whose process sleeps. Between 29 and 36 awake minutes the record holds `work.attempt` `ended`, cause `stalled`, its verdict holding a clock time and the open call; the agent and its call's process are gone, by PID; attempt 2 runs in the same worktree and finds the file with the same bytes | `stuck.test.ts` |
| AC2 | `#6363.e8c296ab` | #100's call prints nothing and spins a core for 2 awake hours: no end on the record, its agent alive. After 36 silent minutes its `deep work show` row holds a clock time (Scope: "Its row says since when there has been no word") | `stuck.test.ts` |
| AC3 | `#6363.c5227f56` | In AC2's run, after 36 silent minutes, #101 (a permission prompt nobody answers), #102 (stopped at its plan window) and #103 (its last message promised a check in an hour) each have no end on the record and a live agent | `stuck.test.ts` |
| AC4 | `#6363.2df50331` | AC1's run goes on: attempts 2 and 3 end as attempt 1 did, one ask besides the approval names #100, #101 starts, and #100 has no fourth attempt | `stuck.test.ts` |
| AC5 | `#6363.66f47b98` | Once #100 hangs, the hub's `ps` fails. After 36 silent minutes it has no end and a live agent, and its row says its processes can't be read | `stuck.test.ts` |
| AC6 | `#6363.26da3ba7` | #100 hangs, the clock steps 8 h at once, the record holds `machine.slept` of 8 h, and 10 awake minutes later nothing was stopped | `stuck.test.ts` |
| AC7 | `#6363.f4693844` | Two hubs side by side, ten hung attempts each: the mean time of a pass of the hub under test less that of the hub with no check, five rounds, judged by `judgeLimit` against 5 ms | `budget.test.ts` |

The issue's #7 is #100 here and its #8 is #101, as the fixture forge numbers issues from 100.

## Plants

Each is a value of `DEEP_HUB_PLANT` the implementation adds to `packages/hub/src/plant.ts`. A hub that doesn't list one
refuses to start, which reads BLOCKED.

| Plant | What the planted hub does | Read by | Its failure names |
| --- | --- | --- | --- |
| `stuck-without-limit` | What the merge base does: it makes no check for a stuck attempt at all. It reads no processor time, ends no silent attempt and adds nothing to a pass | AC1; AC7's side with no check | `#100` and `silent for 36 min` |
| `stuck-on-silence-alone` | It ends an attempt as stuck once it has had no hook and no transcript growth for 30 minutes, whatever processor time its processes used. The rest is as built | AC2 | the call, `npm run simulate` |
| `stuck-counts-sleep` | It counts the time the machine slept as silence with no work, so a hung attempt is over its 30 minutes at the first look after a sleep of 8 h. The rest is as built | AC6 | `#100` and `8 h` |
| `stuck-reads-in-pass` | Every pass reads the process list once for each live attempt, one after the other, and waits for each | AC7 | not under 5 ms |

AC3, AC4 and AC5 name no planted program. Their wrong program is the merge base: it ends #102 and #103 at the next passes
(their turns ended), never ends a hung attempt, and its row says nothing of processes. AC6 passes on the merge base,
which ends nothing, so it has a plant.

## Surfaces

- `deep work "<scope>"`, its approval, `deep work show --json` and #1332's `World`, played forge and played agent, imported
  by path. `Run.start` opens a `World`, adds five behaviors to its played agent (`fixtures/quiet-agent.mjs`), puts a `ps`
  first on the hub's PATH (`fixtures/ps.sh`, which calls `/bin/ps` until the test's file exists), gives the account a plan
  window, and starts the hub again with a stepped clock.
- The record, by `events.read`: `work.attempt`, `machine.slept`, `ask.created`, `permission.request`, `agent.stop` with cause
  `plan_window_spent`, `promise.set`. The last three only show that the fixture is waiting as meant; a missing one is BLOCKED.
- `test.clock` and `windows.report`.
- `Work.prototype.pass` in `packages/hub/dist/work.js`, timed in the core's thread by `fixtures/pass-probe.mjs`.

## Readings of what the criteria leave open

- **30 minutes on a stepped clock.** The clock steps 9 s about once a second, under the 10 s the hub calls a sleep. When a
  loaded hub misses a look and records a sleep, that time is taken off and the test steps on, so every minute here is an
  awake minute. An attempt may end from 29 minutes (the clock is read just after the hang) to 36.
- **Says since when, and which call.** The verdict holds a clock time (`hh:mm`, in any longer form) and either `Bash` or the
  call's command.
- **Computes.** One child process of the agent spins one core. About 9 s of stepped time pass in each real second, so
  its processor time is some 10% of the hub's clock and less on a loaded machine.
- **Open question to you.** A permission prompt. A `deep_ask` gives up its slot within 10 s (#1332's AC5), so it can't be
  silent for 30 minutes.
- **Waiting for its plan window.** The account's five-hour window reads 97% used and the agent's turn stops on
  `rate_limit` before it changed anything. The criterion makes no exception for an unchanged worktree.
- **A wake-up due in an hour.** Its turn ended with an uncommitted file. It is judged after 36 minutes, before the wake-up.
- **The row says why.** The row's text names processes and that they can't be read, or are unknown.
- **The merge base's pass** is `stuck-without-limit`'s, read at the same time under the same load. Passes that read the forge
  are left out on both sides. The clock steps 3 s a second, so a check on any interval up to minutes falls due and its
  cost is in the mean. A loaded machine, or one that is no reference Mac, reads INCONCLUSIVE, a skip and never a pass.

## Not covered

Linux where the hub reads processes without `ps` (AC5's stand-in is a `ps`), a session you started yourself, a check of the
hub's own under way, Codex attempts, a wake-up that is overdue.

## Run

```sh
export PATH="$HOME/.local/share/fnm/node-versions/v24.22.0/installation/bin:$PATH"
npm ci && scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook -p deep-evidence -p deep-show -p deep-js-list
node scripts/throttle.mjs test --wait 10 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6363 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/6363/tsconfig.json
```

`stuck.test.ts` runs its worlds beside each other, up to four hubs at once, and takes about 15 minutes on a quiet Mac, set
by AC2's 2 hours. `budget.test.ts` takes about 5 minutes, and 10 where it can judge its plant.

The base run is owed: when this was written the worktree had no built helpers, so no `BASE-FAILURE.txt` is here. Expected on
the base: AC1 and AC4 fail naming #100 silent for 36 min, AC2 on its row, AC3 on #102 and #103, AC5 on its row, AC6 and
AC7 BLOCKED on their plants.
