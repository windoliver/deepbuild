# #1018 AC1, blind redraft: one base run serves five sessions

Written blind for criterion `#1018.a7bf0857`. The implementing agent doesn't edit these files (AGENTS.md, Proof). A
dispute goes to a blind redraft.

## What was read

- The issue body of #1018 and its design sections: How runs become one of five verdicts (Pinned to a commit, Carried
  across sessions, Fail before, pass after), An agent says it's done, Sessions that know about each other.
- `AGENTS.md` at the base (commit `88f72667d`).
- At the base, to find where to enter and never for an expected value: `packages/hub/src/shared-runs.ts`,
  `packages/hub/src/gate-runner.ts` (`stemOf`, `carry`, `onBase`, `verdictOf`, `runsOf`), `packages/hub/src/plant.ts`,
  `packages/gate/src/checkouts.ts` (`baseCheckout`), `packages/gate/src/scheduler.ts`, `packages/record/src/index.ts`,
  `packages/verdicts/src/types.ts`, `scripts/wait-ratchet.mjs`, `scripts/split-lists.mjs`.
- For conventions: `tests/acceptance/2060` (README, helpers, carry.test.ts), `tests/acceptance/3229` (helpers.ts,
  fixtures/agent.mjs, lane.json, tsconfig.json), `tests/acceptance/2067-redraft-ac1/README.md`. Nothing is imported from
  them: `helpers.ts` and `fixtures/agent.mjs` are this folder's own copies, adapted from 3229's, with no comments.

## Criterion to test

| Tag | Test (in `shared-base-run.test.ts`) | What it proves |
|---|---|---|
| `#1018.a7bf0857` | `five sessions in five worktrees from one commit claim fixes with a 60 s base run of the same check: …` | Of all runs of `.deepbuild/checks/fix.sh` on the merge base, there is exactly one. The four claims that didn't run it each have a verdict string, or a line from `changes.read`, that says `carried` and names that run's handle. Each of the five claims' last `verdict.made` has a `ts` no more than 70,000 ms after the latest `claim.made` of the five. |
| `#1018.a7bf0857` | `(wrong program keys-runs-by-session) a runner that keys runs by session runs five base runs and fails, naming the second` | Under the plant there are five base runs. The same judgement then fails, and its message names the second base run's handle. |

## The scenario

- **The sample repo.** `src/cart.mjs` has a total that ignores the discount. `test/cart.test.mjs` checks that total. Where
  the total is wrong, the test waits 60 s and then fails on `assert.equal` at line 8. Where the total is right, it passes
  at once. `.deepbuild/checks/fix.sh` is `node --test test/cart.test.mjs`. The definition handed to the hub
  (`DEEP_HUB_TEST_DRAFTS`) has R1 with that check, `on_base: fails` and `asserts: ['test/cart.test.mjs:8']`. So a head
  run on a fix takes about a second, and the base run takes 60 s. The repo is committed on `main`, and five linked
  worktrees are cut from that one commit.
- **The sessions.** There are five Claude Code stand-ins (`fixtures/agent.mjs`). Each fires its hooks through the real
  `deep-hook`, from its own worktree, and types the same prompt. Each locks its own task. Each writes its own correct fix
  to `src/cart.mjs`; the fixes differ only by an export naming the session. Then all five stop at once. So their head
  runs never share a key, and the same check runs over the same test files on the same merge base.
- **Reading the results.** Everything comes from the hub's record, followed over its socket (`stream.subscribe`), and from
  `changes.read`. A base run is a `run.started` of the check whose commit is the merge base. A claim is settled once its
  own runs have ended and its last `verdict.made` comes after them. That verdict also has to follow its own base run, or
  name a base run that has ended. The test waits up to 10 min for every claim to settle, then judges what it has.
- **BLOCKED (thrown), never a pass:** a hub that doesn't start, a hook the record never holds, a prompt that locks no
  task, a stop that makes no claim, or a fix whose own head run doesn't pass (then no base run is due).

## Run it

```sh
npm ci
npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/1018-redraft-ac1/ --testTimeout=1800000 --hookTimeout=180000
node node_modules/typescript/bin/tsc -p tests/acceptance/1018-redraft-ac1/tsconfig.json
```

There are two tests, each with a hub of its own and run one after the other (`lane.json`). The first takes about 1.5
min. The second takes about 2 to 3 min: its five base runs of 60 s compete for check slots. Folders go under
`/tmp/dh1018a-*` and are removed after each test. HOME is the test's own. There is no network, no model and no real
`claude`. A process is stopped only by the PID it was started with.

## Wrong program

The existing hub plant `keys-runs-by-session` (`packages/hub/src/plant.ts`; `gate-runner.ts` `stemOf` adds the session to
the key's stem). No twins: `twins.json` isn't needed. Under it, each session's base key is its own. Nothing is waited for
and nothing carries, so five base runs run. The test first checks that the plant does this (five base runs). It then
requires the criterion's judgement to fail with a message that names the second base run's handle.

## Expected result at the base commit (`88f72667d`)

Both tests are expected to **pass**, because the base already shares base runs across sessions (`onBase` waits for an
equal key's run and names it as `<check> carried its base run <run> from <claim> in <session>`), and the plant exists. No
test is expected to fail at the base. This job ran nothing (RULES 7), so this is a reading of the code, not a run.

The one risk is the 70 s bound. The base run starts only after the first head run passes, and its checkout and sandbox
start add to its 60 s. On a heavily loaded machine, a verdict 70 s after the last claim could be missed, and the
assertion's message gives each claim's verdict time in ms. That bound is the criterion's own (a timing criterion,
AGENTS.md: best effort under load).
