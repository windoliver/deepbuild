# #3389.c0c50375, blind redraft: one session among 60 ended ones, each state pass reading it alone

This is the blind redraft of #3389's criterion `#3389.c0c50375` (AGENTS.md, Proof; design: Dogfooding). It was written from the issue, the design sections it links ("One event log, with tables built from it", "Numbers version 0 has to hold") and the base commit `587836859` only.

> With 60 sessions in the record and none at work, one more session prompts, edits, stops with a claim judged to a verdict, raises an ask that is answered from the CLI, and ends. Every state pass from its first hook to its end reads that session alone, and it ends in the state and row the merge base gives it. On the merge base a pass reads the 60 others, and the test fails, naming the append before it

## What the test does

`one-session-among-sixty.test.ts` has one test. It runs this checkout's hub (`deep hub run`) on a home of its own under `/tmp`, with the hub's read log on (`DEEP_HUB_TEST_READS`, #823: one line per read, its SQL and its bound values).

1. **60 sessions, none at work.** 60 sessions each send `SessionStart` and `SessionEnd` over the hub's socket, as deep-hook sends them. Their hooks name an idle `/bin/sleep` as the agent's process. The test waits until the record holds all 60 `session.end` events and no state pass is under way (`inbox.read` answers once the passes are settled).
2. **One more session.** It sends its hooks in a git repo of its own, with an agent stand-in process: a Perl relay that the hooks name as their parent, which later carries the session's MCP connection. The test notes where the read log stands just before the session's first hook. Then the session:
   - prompts (`UserPromptSubmit`). The definition comes from `DEEP_HUB_TEST_DRAFTS`, and the test waits for `definition.locked`;
   - edits (`PreToolUse` and `PostToolUse` of an `Edit` that changes `src/value.mjs`) and commits;
   - stops (`Stop`), so `claim.made` records, and its drafted check is judged to a `verdict.made` other than `PENDING`. A stop the check missed is repeated, as an agent the stop sent on would stop again;
   - prompts again and raises an ask (`deep_ask` on its MCP connection), which is answered from the CLI with `deep inbox answer ask:<id> a`;
   - ends (`SessionEnd`). The test waits for `session.end`, then for the passes to settle.
3. **Which sessions each pass read.** A state pass's read of sessions is the hub's read of the `sessions` table: SQL with `FROM sessions s` and `s.last_seen IS NOT NULL`. A pass over some sessions names them in `s.id IN (SELECT value FROM json_each(?))`, a JSON list of session IDs. That list is the bound value the log writes after ` -- `, or the literal in the SQL. A read without `s.id IN` reads every session. Every such read the log holds between the noted line and the settled end is one pass, and each pass must read exactly the one session. A pass that read any of the 60 others, every session, or not that session fails the test. The failure names how many others the pass read, its time, and the append before it: the newest event (other than `session.state` and `row.set`) whose `ts` is at or before the pass's first read, with its kind, its log position and the session it was made in, or "made in no session". The test also fails if the log holds no pass in that window, since then nothing was read.
4. **Its end.** The session's newest `session.state` (state and cause) and its newest `row.set` (the row without its `order`) are read through `events.read`. Then the hub stops and its `ledger.db` (with `-wal` and `-shm`) is copied to a new home. A hub started there makes the start's whole pass, which reads every session, and the same two are read from it. They must be equal.

### What "the state and row the merge base gives it" means here

The issue's scope says "Every state and row is the one read today". Its third criterion reads "the one a whole pass gives" as "those a hub started afresh on a copy of that record gives". A start reads every session, as the merge base's pass does after every append of no session. So the expected state and row are not stored values from another commit. They are produced when the test runs, by the same checkout's start pass, on a copy of the record the session left. This can be reproduced at any commit, `587836859` included, with no input from a second checkout. On the merge base, the test fails at step 3 before it reaches this comparison.

## Planted wrong programs (`twins.json`)

Each twin is an exact whole-line replacement in `packages/hub/src/session-state.ts` (`SessionState.appended`). Each makes the test fail at its step 3 assertion, naming a pass that read the 60 others:

- `own-session-append-reads-every-session`: an append made in a session makes the next state pass read every session. The session's own first hook is enough to fail.
- `sessionless-append-reads-every-session`: every append of no session (a run's events, evidence, the CLI's answer and so on) makes the next pass read every session, as the issue says the merge base does.

## How to run it

The checkout must be built: `npm ci && npm run build --workspaces` (it needs `packages/cli/dist`, `packages/hub/dist`, `packages/record/dist` and `packages/asks/dist`). It needs neither deep-hook nor cargo, because the test sends each hook over the socket the way deep-hook does. It also needs `/usr/bin/perl`, `/usr/bin/git`, `/bin/ps` and `/bin/sleep`.

```
node node_modules/vitest/vitest.mjs run tests/acceptance/3389-redraft2-c0c50375/
```

The test starts and stops only its own processes, by their handles. It writes only under its own `/tmp/d3389-*` folder and removes that folder at the end. Nothing in it is timed. A step the hub never answers fails with `BLOCKED`, which is not a reading. The suite shares lanes, so it has no `lane.json`.
