# Blind redraft (c) for #1716.322b7615: the floor still sends back a paraphrased cite and a command never run

Written blind, as one redraft of the test for this criterion of #1716 (design: Dogfooding; AGENTS.md, Proof):

> The floor is unchanged by this fix: a planted session that cites `git log` for the `git log --oneline -1` it ran,
> or a `vitest run` it never ran, is still sent back, naming the cite. A floor that matches either cite to a recorded
> run fails this test

## What it read

- Issue #1716's body and the owner's own comments (the Nov 9 tracker review and decision), nothing else on it;
- AGENTS.md, GLOSSARY.md; `docs/technical-design.md` (Claim and the validity gate, Verdict, How it installs, Dogfooding);
- base `d9d324236c` (origin/main): `packages/gate/src/floor.ts` (`validityGate`), `packages/gate/src/open.ts`
  (`toldToRun`), `packages/hub/src/stop-judging.ts` (the claim's fast lane, `sessionLog`, `judging`), `stop-reply.ts`,
  the parts of `core.ts` that mark work since a claim, `scripts/proof-runs.mjs` (lines.json twins), `scripts/lanes.mjs`
  and `scripts/lanes-lists.mjs` (lane.json);
- `tests/acceptance/669/` (its README and `helpers.ts`, imported here) and `tests/acceptance/669/redraft-1833/` (how a
  person approves a repo's checks in the box, copied here as `approveChecks`).

It saw no earlier draft of this criterion's test, no suite under `tests/acceptance/1716*/`, no PR or branch for #1716
and no run output.

## How it runs

macOS only, as `tests/acceptance/669/fast.test.ts` (its launchd stand-in starts the hub; on Linux its `systemctl`
stand-in starts none and each test fails `BLOCKED`). Node 24.22 first on `PATH`, the Rust toolchain:

```sh
npm ci && npm run build --workspaces
cargo build --locked -q -p deep-hook
node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/1716-redraft-322b7615-c/floor.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/1716-redraft-322b7615-c/tsconfig.json
```

Its timeouts are in the file (20 minutes a test, 2 for cleanup); `lane.json` runs it alone and slow. Each test makes
its own home under the temp folder (HOME `~` is that home for every process it starts) and stops only the processes
it started, by PID, through 669's `cleanup`.

## The criterion

- **Surface**: a Claude Code session (669's stand-in, firing the user settings' hooks) in checkout-web, whose checks a
  person approved through the box (`box.say "stop checking lint in checkout-web"`, then `deep inbox answer <ask>
  apply`), with `deep setup`'s hub holding its Stop; the Stop hook's reply to the stop, `{"decision":"block","reason"}`
  being the send-back. The session prompts, runs `npm test`, fixes the coupon, runs `npm test` again, commits, then
  runs the command it will cite and stops.
- **Expected value**:
  - The session ran `git log --oneline -1` and its last message cites `` `git log` ``: the reply blocks, and its
    reason names `` `git log` ``. After it runs `git log --oneline -1` again and cites `` `git log --oneline -1` ``,
    the reply names no `` `git log --oneline -1` `` (the control: the floor matches a cite written as run).
  - The session ran `npm test` (whose package script is `vitest run`) and never `vitest run`, and its last message
    cites `` `vitest run` ``: the reply blocks, and its reason names `` `vitest run` ``. After it runs `npm test`
    again and cites `` `npm test` ``, the reply names no `` `npm test` ``.
- **Wrong programs**, planted on `packages/gate/src/floor.ts` (twins.json, each a lines.json edit matching once):
  - `git-log-prefix-matches-run`: a floor that matches the cite `git log` to the recorded run `git log --oneline -1`
    by prefix. The first test fails (the stop citing `git log` is not sent back naming it); the second passes.
  - `vitest-matches-npm-test-script`: a floor that matches the cite `vitest run` to the recorded `npm test` because
    the package script `npm test` runs is `vitest run`. The second test fails; the first passes.
