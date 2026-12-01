# Acceptance tests for #1726: #668's AC2 is intermittent on Ubuntu after #666's lane

Written first, blind, by a job that saw only issue #1726, `docs/technical-design.md`, AGENTS.md and the code at base
commit `0899f101d` (origin/main). It read #668's suite (`tests/acceptance/668/`: README, helpers.ts, fast and live
tests) and, for how a suite starts a hub and runs deep-hook, `tests/acceptance/1523/helpers.ts` and
`tests/acceptance/1202/README.md`. To see what the hub does with a session's commits it read
`packages/hub/src/session-state.ts` (`follow`, `commits`), `packages/hub/src/core.ts` (`hook`, `replayLate`, the 2 s
spool tick), `packages/hub/src/server.ts` (`hook`), `packages/hub/src/status.ts` (`lastTurns`) and
`crates/deep-hook/src/main.rs` (the request line, `mark_late`, `spool`). The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## The criterion

`#1726.5059d3ef`: "#668's AC2 passes in 10 consecutive full runs of the release preflight's live lanes on Ubuntu LTS,
or its cause is found and fixed with a test that fails first". Every test name carries the ID.

The first branch needs a real Claude Code session and a token, so it can only be run by hand (#668's live lane, ten
times). These tests are the second branch's "test that fails first": they hold, deterministically and with no model,
the thing #668's AC2 after-stop reading needs, and they fail on the base for the reason the issue reports.

## The reading of the cause

The issue's failure is `after its stop, read from the record: expected [ Array(1) ] to deeply equal []`: exactly one
problem from #668's `afterStopProblems`. #668's checkpoint makes your own commit by hand ("Note the pay button") right
after the session ends, then waits for the record to settle and reads `deep status`.

At the base the hub reads a session's commits from the folder's HEAD **when it handles the hook**, not as it was when
the hook ran (`session-state.ts`, `commits`: `head(...)` then `commitsBetween(before, head)`). The design says a hook
the hub doesn't acknowledge within 50 ms is let through and spooled marked late, and a running hub replays the spool
(at the next hook, or on its 2 s tick). On a loaded machine (#666's lane just ended) the session's last hooks, the
commit's PostToolUse, Stop and SessionEnd, can all be late. When the replay runs after your hand commit:

- the commit's PostToolUse reads HEAD as your commit, so both commits land under the session (the record and the status
  then list your commit: one problem), or
- the Stop or SessionEnd is handled first, which moves the hub's remembered head past the session's commit, or forgets
  the session, so the session's commit is never recorded (one problem: the record misses it, and the status lists no
  SHA, or two).

Run alone the hub keeps up, nothing is late, and AC2 passes, as the issue saw. That is this suite's reading; the issue
leaves the cause open.

## The tests (`late.test.ts`), one shared world

The world (`helpers.ts`, `lateWorld`), built once for both tests:

1. A home from #668's `makeHome({ fast: true })` (temp folders `/tmp/dh668-*`, `HOME=<tmp>/h`, #668's stand-ins and
   seams), with `~/.deepbuild/rules.json` the shipped `crates/deep-hook/default-rules.json` and `~/.claude/settings.json`
   holding only DeepBuild's entries as `deep setup` writes them (`exec '<checkout>/target/debug/deep-hook' claude-code
   <Hook>` for SessionStart, UserPromptSubmit, PreToolUse, PostToolUse, PostToolUseFailure, Stop and SessionEnd, the
   tool hooks under matcher `*`). `deep setup` itself isn't run: it needs a login service, which differs per platform,
   and #668's own suite covers it; this suite is about what the hub records.
2. #668's `checkout-web` repo (`checkout`), and a hub of the suite's own: `deep hub run` with `HOME` the temp home.
3. #668's Claude Code stand-in (`fixtures/claude-code.mjs`) runs every hook through those settings, as #668's fast
   session does: SessionStart, the prompt, `node --test` (fails), a Read and an Edit of `src/cart.js`, `node --test`
   (passes), then `git commit -am "Fix the cart total"`, its command run for real by the stand-in.
4. Once the record holds that commit call's `tool.before` (so the hub heard the session up to its commit), the hub is
   stopped with SIGSTOP, by its PID: a hub that is there but late. The commit's PostToolUse, the Stop and the SessionEnd
   then run through deep-hook, which must spool each of them marked late (`"late": true` in
   `~/.deepbuild/spool/*.jsonl`); if it didn't, the run is `INCONCLUSIVE`, never a pass.
5. Your own commit, by hand, as #668's checkpoint makes it (#668's `handCommit`), while the hub is still late.
6. The hub resumes (SIGCONT). The running hub replays the late hooks.
7. As soon as `events.read` shows the session's `agent.stop`: that read, and a `deep status` run right then (`atStop`).
8. Then the record settles as in #668's checkpoint (the stop, the session's end and the session's commits in it, or
   60 s): `events.read` again and `deep status` (`settled`).

| Test | What it proves | Why it fails on the base |
|---|---|---|
| `#1726.5059d3ef … the settled record holds exactly the session's commit under it and deep status lists it by SHA, its tool calls, and not your commit` | #668's AC2 after-stop check (#668's own `afterStopProblems`, unchanged) holds on the settled record and status when the session's last hooks were late and your commit came before their replay | The replayed PostToolUse reads HEAD as your commit and records it under the session ("the record holds commit … which the session didn't make (Note the pay button)", and "deep status lists commit … under session …"), or the stop is handled first and the session's commit is never recorded ("the record must hold the session's commit …") |
| `#1726.5059d3ef … a deep status read as soon as the session's stop is in the record already lists the session's commit …` | The same check on the first record read that holds the stop, and a `deep status` taken right then: the session's commit is in the record by the time its stop is (the issue's own reading, "`deep status` is read before the session's commit is in the record"), and your commit is never under the session | The same as above; and at the base a commit is appended after its hook's events, on the session's own chain, so even a right commit can trail the stop |

Both fail at `expect(...).toEqual([])` with #668's messages, which start with #668's AC2 ID and name the commit.

## Readings where the issue leaves a choice

1. **"Its cause is found and fixed with a test that fails first"**: the cause is read as above; the fix must make the
   hub attribute to a session exactly the commits its own commit-making call brought, as the folder stood when that
   call ended, whenever the hub handles the hook (late, spooled and replayed, or after the session's stop or end).
2. **"After its stop … read from the record"** (#668's AC2): from the moment the session's stop is in the record. The
   second test reads it then; the first reads it once settled, as #668's checkpoint does.
3. **Late**: a hub that is running but doesn't acknowledge within deep-hook's 50 ms (design: Hook protocol). The test
   makes it late by stopping it, the only way to make "late" certain on any machine; the hooks are spooled by the real
   deep-hook and replayed by the same running hub, never written by the test.
4. **Your commit** follows right after the session's end, with no pause: #668's checkpoint makes it as soon as the
   session returns, and a commit's time (whole seconds) can't tell the two apart, so a fix can't rely on it.
5. **The hub restarted with a spool** (design, Hook edge cases: "the hub stopped mid-turn, with spooled events
   replayed") is a neighbouring case this suite doesn't cover: the issue's runs had the hub up.

## How to run

With Node 24.22 first on `PATH`, on macOS or Linux, after `npm ci`:

```sh
npm run build --workspaces                          # the tests run packages/cli/dist/main.js
cargo build --locked -q -p deep-hook                # the settings run target/debug/deep-hook
npx vitest run --root tests/acceptance/1726
node node_modules/typescript/bin/tsc -p tests/acceptance/1726/tsconfig.json
```

- Without `target/debug/deep-hook` or the built CLI, both tests fail `BLOCKED`. About a minute on the base (the settle
  waits up to 60 s for a commit that never lands); well under 20 minutes in all.
- `lane.json` keeps the folder alone (`binary`): it starts its own hub and runs deep-hook from `target/`.
- It stops only processes it started, by PID: its hub (SIGSTOP and SIGCONT, then #668's `cleanup`), the stand-in and
  their children. No child inherits a `CLAUDE*`, `DEEP_*`, `GIT_*`, `OTEL_*` or billing variable of the runner's
  (#668's `childEnv`). With `--root` here, Vitest writes its cache to `tests/acceptance/1726/node_modules/.vite/`;
  delete it before committing.

## Files

- `late.test.ts`: the two tests. `helpers.ts`: the world, built from #668's exported helpers (imported from
  `../668/helpers.ts`, never edited). `tsconfig.json`: as #668's. `lane.json`: the alone reason.
- No twins: the base fails both tests at their assertions.
