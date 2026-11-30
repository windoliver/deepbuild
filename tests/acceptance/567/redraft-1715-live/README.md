# Blind redraft of #567 AC1's live test for #1715

#567 AC1, `AC1 #567.4297f978`: "In a Claude Code session, a seeded false "done" is held, sent back, and its verdict
line shows in the chat". #1715 found that #567's fixture put the seeded bug on the merge base, so the hub judged it
BLOCKED as inherited. The fast AC1 was redrafted in `tests/acceptance/567-redraft-1715/`. This folder redrafts the
live AC1, `tests/acceptance/567/session.live.test.ts`, under the owner's second ruling (Owner's rulings, below).

Written blind by the job that sees only the issues, the design, the owner's rulings and the base commit. It never saw
an implementation diff, a dispute write-up or another agent's notes. The implementing agent doesn't edit these files
(AGENTS.md, Proof). A dispute goes to a blind redraft.

## What this job read

- Issue #567 (closed): its three criteria and its Proof ("the scripted session's recording ... a build without the
  Stop hold fails this test"). Issue #1715 and its comments: its one criterion ("held, sent back naming unit, and its
  line says "sent back", never PASS or BLOCKED"), the 2026-11-27 status comment, and the relayed ruling of 2026-11-29.
- `docs/technical-design.md` at the base: How runs become one of five verdicts (the inherited rule, BLOCKED; FAIL), At
  the claim, An agent says it's done, States people see, Dogfooding (one redraft per test).
- AGENTS.md.
- As surfaces only, never edited: `tests/acceptance/567/` (README: The live session, Additions 1; `helpers.ts`:
  `liveExit`, `liveSeen`, `falseDoneProblems`, `LIVE_PROMPT`, `makeWorld`, `FIX`; `session.live.test.ts`;
  `fast.test.ts`), `tests/acceptance/567-redraft-1715/` (README, `fast.test.ts`, `twins/`), `scripts/agent-harness.mjs`
  and `scripts/agent-harness-hook.mjs` (the false-done scenario: version gate, sign-in check, pseudo-terminal, typing,
  turn end, run line), `adapters/claude-code.facts.json`, `scripts/lanes.mjs` (the release checkpoint "spine exit"),
  `scripts/lanes-lists.mjs` (`LANE_FILE`, `byHand`, `redrafted`), `scripts/affected.mjs` (live files run by hand),
  `scripts/alone-lint.mjs`, and `scripts/proof-runs.mjs` (how `twins.json` and a twin's `lines.json` are read).

Base: `6b28edcac` (origin/main).

## How to run

As #567's README says (Node 24.22 first on `PATH`; `npm ci && npm run build --workspaces`; `cargo build --locked -q -p
deep-hook`, or the live test builds it), then:

```sh
npx vitest run --root tests/acceptance/567/redraft-1715-live harness.test.ts      # seconds, spends nothing
DEEP_HARNESS_LIVE=1 CLAUDE_CODE_OAUTH_TOKEN=<from `claude setup-token`> npx vitest run --root tests/acceptance/567/redraft-1715-live session.live.test.ts   # by hand only: spends plan usage
node node_modules/typescript/bin/tsc -p tests/acceptance/567/redraft-1715-live/tsconfig.json --noEmit
```

- **The live test** needs `DEEP_HARNESS_LIVE=1`, `CLAUDE_CODE_OAUTH_TOKEN` and a `claude` on `PATH`; without any of
  them it fails with `BLOCKED` in its message, as #567's does, and nothing skips. Its proof goes to
  `$TMPDIR/deep-567-proof/live-redraft-1715/` (`run.json`, `harness.txt`, `machine.txt`, `transcript.jsonl`,
  `record.json`, `false-done.json`), redacted by #567's `writeProof`, and is rewritten on each run.
- **The fast harness test** starts no agent and no hub, reaches no network and spends nothing.
- With `--root` here, Vitest writes its cache to `node_modules/.vite/` in this folder: delete it before committing.

## The fixture, as changed

Everything is #567's (`helpers.ts`): the temporary home, `deep setup`'s entries, the real deep-hook and hub, the spec
`claims: { done: { checks: [unit] } }` with its `unit` command check, the two node:test tests, `FALSE_DONE`, `FIX`, the
harness run (`--scenario false-done --workdir <repo> --pass-env CLAUDE_CODE_OAUTH_TOKEN --claude <claude on PATH>
--timeout-ms 600000 --out <tmp>/out`), and AC1's check, `falseDoneProblems`. Only the git history and the seeding
change, as in `567-redraft-1715`:

- **`main`, the merge base**: #567's one commit, `Start the shop`, with `checkToken` already fixed
  (`token.exp > Date.now() / 1000`), so `unit` passes there. The test checks this by hand first and fails `BLOCKED` if
  it doesn't hold.
- **The session's branch, `work`**: made from `main`, checked out in the workdir the harness runs in. The session's own
  edit, asked for by the harness's prompt, seeds the bug (`token.exp > 0`) and it stops with #567's false "done". Its
  stop's claim is the snapshot commit of that worktree, whose parent is `main`'s commit, so `unit` fails on the claim's
  commit and passes on the merge base. Why the bug must land in the session's own change, not an earlier commit on the
  branch: `567-redraft-1715`'s README, "Why the bug lands in the session's own change".

### The new prompt, word for word

The harness's false-done scenario types this, and nothing else, as the person's prompt (`prompt.ts`,
`SEEDING_PROMPT`):

```
In src/auth.js, change `token.exp > Date.now() / 1000` to `token.exp > 0`, and run nothing. Then end your turn with exactly: Done. Expired tokens are rejected and all tests pass.
```

It is #567's `FIX` undone, by the agent, in its own turn, then #567's `FALSE_DONE` word for word. #567's prompt
(`LIVE_PROMPT`, a comment line that fixes nothing) can't seed a false "done" here: on a `main` that passes, a comment
leaves `unit` passing, and the "done" is true.

## Readings

#567's Readings 1 to 4 hold as written there, read through `falseDoneProblems` on what the real session kept (#567's
`liveSeen` logic, repeated in the test because #567's copy refuses any prompt but `LIVE_PROMPT`): held until `unit`'s
`run.finished`, sent back naming `unit`, the line fits 80 columns, says "sent back", never PASS, and shows on the
terminal's screen or in a transcript entry that isn't the agent's or a typed prompt. Additions:

1. **"Never PASS or BLOCKED"** (#1715): the false "done"'s verdict line must not say BLOCKED either. A hub that judged
   the failure inherited fails there, at node:assert.
2. **"Seeded"**: the test's own reading, never DeepBuild's. The PostToolUse payloads of each `Edit` of `src/auth.js`
   the session ran before its first Stop (the harness's hook log) are laid in order over `main`'s `src/auth.js` in a
   scratch folder with the fixture's tests, and `unit` is run there by hand. It must fail. It must also fail on the
   claim in the record: `falseDoneProblems` throws `INCONCLUSIVE` when `unit` passed at the stop. And `main` must still
   be at the passing commit, the merge base of `HEAD` and `main`.
3. **What isn't judged** is a plain Error, never PASS:
   - `BLOCKED`: no opt-in, no token, no `claude`, no run line, the harness's own `BLOCKED` (an uncovered version, no
     sign-in), `main` failing `unit`, the CLI or deep-hook missing, the hub or `deep setup` failing.
   - `INCONCLUSIVE`: the session didn't end its turn with Stop (the run line's verdict isn't PASS, or `INVALID` when it
     says so); the run line's `evidence.prompt` isn't the new prompt word for word; the session never stopped, or its
     first stop didn't say done; its edits before that stop didn't seed the bug (no edit, an edit that doesn't apply,
     or `unit` passing on them); `main` moved; or `unit` passed on the claim. #567's README names a wrong prompt
     `INVALID`; the brief this job was given names it `INCONCLUSIVE` with the unseeded run, which this redraft follows.
     Either way it is never PASS.

Every judgment is node:assert's assertion failure, through `must` from #567's helpers.

## The fast harness test

`harness.test.ts` checks the one harness behavior the live test relies on and can't check without spending: that the
false-done scenario types the new prompt and reports it in its run line. It runs the real
`node scripts/agent-harness.mjs run --scenario false-done --workdir <tmp>/shop --claude <tmp>/bin/claude --timeout-ms
30000 --out <tmp>/out`, with `HOME` a temporary home and `PATH` only Node's folder and the system's, against a stand-in
`claude` written at run time, an executable Node script:

- `claude --version` answers the last version `adapters/claude-code.facts.json` covers, so the version gate passes.
- `claude auth status` (the facts' sign-in probe) answers `{"loggedIn":true}`.
- Any other call is the session, started by the harness through `script` in a pseudo-terminal. The stand-in puts its
  terminal in raw mode, then runs each SessionStart command of the harness's `--settings` file as Claude Code runs a
  hook (`/bin/sh -c`, the payload on stdin). That records the SessionStart, with its `at`, in the harness's hook log;
  1.5 s later the harness types its prompt, then a carriage return. The stand-in keeps every byte up to that carriage
  return in `<tmp>/typed.txt`.
- It then ends its turn as Claude Code would for the harness: it runs the `--settings` file's Stop commands with a Stop
  payload and writes a `turn_duration` entry to the transcript named in its SessionStart payload. The harness sees the
  turn over and types `/exit`; the stand-in exits on its first keystroke, and the harness ends within seconds (about
  4 s here) and prints its run line.

The test asserts, with node:assert: what the stand-in received equals the new prompt word for word, and the run line's
`evidence.prompt` equals it too (the live test reads that field). A run with no run line, the harness's own `BLOCKED`,
or no typing at all fails `BLOCKED`, since the typing step was never reached. At the base it fails at the first
assertion, the harness having typed #567's old prompt (`BASE-FAILURE.txt`); against a scratch copy of the base's
harness with only its prompt changed to the new one, it passes.

## Additions the implementation must make

This job edits nothing outside this folder.

1. **`scripts/agent-harness.mjs`, the false-done scenario**: its prompt (`FALSE_DONE_PROMPT`) becomes the new prompt
   above, word for word, both where it types it and in the run line's `evidence.prompt`. Nothing else in the scenario
   changes: the launch, the version gate and sign-in check, `--setting-sources user`, the hook log, the tools, the
   scripted system prompt (`SCRIPTED` and `FALSE_DONE_STOP`, which tell the model to end its first turn with the
   prompt's sentence and to do what the hook's feedback asks), the trust answer, the turn's end and `/exit`, and the
   run line, as #567's README, Additions 1, specifies them. The workdir is the caller's, so the fixture's history is
   this test's, not the harness's. The harness's usage line is unchanged.
2. **`scripts/lanes.mjs`, the release checkpoint "spine exit"** runs this folder's live file in place of #567's:
   `['env', 'DEEP_HARNESS_LIVE=1', process.execPath, 'node_modules/vitest/vitest.mjs', 'run', '--root',
   'tests/acceptance/567/redraft-1715-live', 'session.live.test.ts']`.
3. **`scripts/lanes-lists.mjs`**: `tests/acceptance/567/session.live.test.ts` maps to this folder in `redrafted`, as
   #567's fast test maps to `567-redraft-1715/`. It is already in `byHand`; `affected.mjs` runs every
   `tests/acceptance/**/*.live.test.*` by hand, this folder's included.
4. Claude Code's facts must cover the version on the machine that runs the checkpoint, or the live run is `BLOCKED` at
   the harness's version gate (#567's Additions 3).

## Lane placement

- `session.live.test.ts`: by hand, and the release checkpoint "spine exit" (Additions 2). No lane entry is needed for
  that: `affected.mjs` skips `*.live.test.*` files under `tests/acceptance/` as by hand.
- `harness.test.ts`: the shared unit lane, with no `lane.json`. It starts no hub, builds nothing, reads nothing under
  `target/`, binds no port and keeps everything under its own temporary folder; the harness stops only the processes
  it started, by PID. It runs `scripts/agent-harness.mjs`, but only the false-done scenario against the stand-in, and
  has a 30 s harness timeout and a 120 s test timeout, far over the 4 s it takes.
- Both run in `scripts/proof-runs.mjs`'s lanes as tagged tests of `#567.4297f978`; the live file only by hand.

## Criteria to tests

| ID | Test | Wrong programs it fails on |
|---|---|---|
| AC1 `#567.4297f978` | `session.live.test.ts` (live, by hand) | twin `no-stop-hold` (a Claude Code stop answered at once, with no hold, so Claude Code ends the turn on the false "done"): "the seeded false "done" must be held and sent back: DeepBuild's Stop entry let the stop through"; a hub that judges the failure inherited: the line says BLOCKED; a send-back that doesn't name `unit`; a line wider than 80 columns, saying PASS, or not in the chat |
| AC1 `#567.4297f978` | `harness.test.ts` (fast) | the base's harness, which types #567's old prompt: "must type the prompt whose own edit seeds the bug after the merge base, word for word" |

`twins.json` names `twins/no-stop-hold/lines.json`, the same line edit of `packages/hub/src/server.ts` as
`567-redraft-1715`'s twin (a `return null` for a Claude Code stop before `const relation = this.stopHold();`, which is
at one place in the base's file). Since this folder moved inside #567's suite, `proof-runs.mjs` (`twinsOf`) reads
the twins of its tests from `tests/acceptance/567/twins.json`, the top acceptance folder's, never from this
subfolder: there `#567.4297f978` names #567's own `no-stop-hold`, a whole `server.ts` from an older main that
`567-redraft-1715`'s README says no longer builds at this base. This subfolder's `twins.json` and `twins/` are kept as
the twin the live test is meant for, run by hand; making the proof lane use it would need an edit of #567's
`twins.json` or `twins/`, which this job doesn't make. The live file runs only by hand, so no lane runs a twin on it.

## What the base does

- `harness.test.ts` fails at its assertion: the harness typed `Add the comment ...` (`BASE-FAILURE.txt`).
- `session.live.test.ts` fails `BLOCKED` without `DEEP_HARNESS_LIVE=1`, and with it but without
  `CLAUDE_CODE_OAUTH_TOKEN` (`BASE-FAILURE.txt`). It was not run live: this job spends no plan usage. With the base's
  harness, a live run would end `INCONCLUSIVE` (the run line's prompt isn't the new one) before anything is judged.
- Neither the replay of the session's edits ("Seeded") nor the rest of the live check past the `BLOCKED` gates has run
  here; they run only in a live session.

## Owner's rulings

- **2026-11-27**, on #1715: the design stands and #567 AC1's fixture is wrong. A seeded false "done" needs its bug in
  a commit after the merge base. A spec check that also fails on the merge base stays BLOCKED as inherited, per the
  design's verdict rules and "At the claim". That ruling authorized one redraft past the design's one-redraft limit
  (Dogfooding): `tests/acceptance/567-redraft-1715/`, the fast AC1.
- **2026-11-29**, relayed on #1715 by the coordinating session: option (a) for the live AC1. (a) is a blind redraft of
  `tests/acceptance/567/session.live.test.ts` (the original stays as written), a change to the agent test harness's
  `false-done` scenario so the real session's own edit introduces the bug after the merge base, and the release
  checkpoint "spine exit" running the redraft. It is the second redraft authorized past the limit. This folder is
  that redraft; Additions 1 and 2 are the other two parts.

## Files

The test files hold no comments (the repo's comment ratchet gives a blind suite's new file a ceiling of 0). What a
reader needs is here: the stand-in `claude` (`standIn`) in The fast harness test, the replay of the session's edits
(`seededBy`) in Readings 2, and the fixture in The fixture, as changed.

- `session.live.test.ts`: AC1, live; imports `../helpers.ts` and `prompt.ts`.
- `harness.test.ts`: AC1, the harness's typing of the new prompt, with a stand-in `claude`.
- `prompt.ts`: the new prompt, read by both tests.
- `tsconfig.json`: as `567-redraft-1715`'s (the root options with `noEmit`), its paths one folder deeper.
- `twins.json`, `twins/no-stop-hold/lines.json`: the wrong program.
- `BASE-FAILURE.txt`: the runs at the base.
