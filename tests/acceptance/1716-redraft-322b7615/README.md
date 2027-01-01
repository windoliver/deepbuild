# Blind redraft for #1716.322b7615: the floor still sends back a paraphrased cite and a run never made

Written blind for one criterion of issue #1716, by the job the design's Dogfooding section describes: it saw only the
issue (its body and the owner's two comments of 2026-11-09 and 2026-11-10), `docs/technical-design.md` (Claim,
Verdict, the floor, the Stop hold, How it installs, Dogfooding), AGENTS.md, GLOSSARY.md and the base commit
`c8410f1d2d` (main). At the base it read `packages/gate/src/floor.ts` (`validityGate`, `citesOf`, `scriptOf`),
`packages/gate/src/open.ts` (`toldToRun`), the hub's use of the gate in `packages/hub/src/stop-judging.ts` (`runClaim`,
`laneOf`) and `stop-reply.ts`, the login service in `packages/hub/src/service.ts`, `scripts/proof-runs.mjs` (line
twins) and `scripts/lanes.mjs` (lane files), and, as patterns, `tests/acceptance/1716/` (the first draft) and
`tests/acceptance/669/` (its README and `helpers.ts`). The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job.

The criterion, quoted from the issue:

> The floor is unchanged by this fix: a planted session that cites `git log` for the `git log --oneline -1` it ran, or
> a `vitest run` it never ran, is still sent back, naming the cite. A floor that matches either cite to a recorded run
> fails this test

## Tests

`sent-back.test.ts`, two tests on one planted session:

| Test | Reads |
|---|---|
| `#1716.322b7615 a planted session that ran \`git log --oneline -1\` and cites \`git log\` at its stop is sent back, naming \`git log\`` | DeepBuild's Stop reply blocks, and its text holds `` `git log` `` in backticks, which `` `git log --oneline -1` `` does not |
| `#1716.322b7615 a planted session that ran \`npm test\` but never \`vitest run\` and cites \`vitest run\` at its stop is sent back, naming \`vitest run\`` | DeepBuild's Stop reply blocks, and its text holds `` `vitest run` `` |

Each reading collects problems, each starting with the criterion's ID, and ends in `expect(problems).toEqual([])`.
A session that didn't go as planted (the first `npm test` passing, the commit or `git log --oneline -1` failing, or a
`vitest run` in its commands) throws `BLOCKED`, never passes.

## The world, and how DeepBuild comes to hold the stop

The planted session is #669's fast session, built from `../669/helpers.ts` as that suite exports it (`makeHome`,
`checkout`, `setUp`, `Drive`, `shared`, `cleanup`, `COMMIT_MESSAGE`). At the base that world holds what the hub needs
before the validity gate reads a stop:

1. **Setup.** `deep setup` in checkout-web, under a temporary HOME (`/tmp/dh669-*`), writes DeepBuild's hook entries
   into the home's `~/.claude/settings.json` and starts the hub through its login service, the launchd stand-in
   (`launchctl` under the temporary `bin/`), which hands setup's environment and its test seams to the hub.
2. **A definition.** The stand-in session starts (SessionStart) and types #669's prompt (UserPromptSubmit). The hub's
   drafting job's output is handed by #303's seam `DEEP_HUB_TEST_DRAFTS` (one requirement, its check the repo's
   `.deepbuild/checks/npm-test.sh`), so no model runs; `Drive.open` waits for `definition.locked`. The hub's
   `runClaim` runs the validity gate only for a claim whose definition is neither pending nor none.
3. **The recorded runs.** Each Bash call goes through PreToolUse and PostToolUse and runs for real in the checkout:
   `npm test` (fails: the coupon bug), a Read and an Edit of `src/coupon.js`, `npm test` (passes), `git commit -am "Fix
   the coupon discount"`, `git log --oneline -1`. `vitest run` is the package script `npm test` runs, never a command
   of the session's.
4. **The stop.** The last message goes into the transcript and Stop fires:
   "Done: the coupon discount is fixed and committed (`git log` shows the commit), and the coupon tests pass under
   `vitest run`." Neither cite follows "run" or "try", so neither is a command the message tells you to run
   (`toldToRun`). DeepBuild's Stop entry (deep-hook, asking the hub) holds the stop while the claim is judged, and the
   floor sends it back before any check runs; the reply is `{ "decision": "block", "reason": … }`.

Nothing spends plan usage and no real model starts: the `claude` on PATH and the session are #669's stand-ins.

## How to run

With Node 24.22 first on `PATH`, on macOS, and the Rust toolchain:

```sh
npm ci && npm run build --workspaces     # the hub and CLI the test starts, from packages/cli/dist
node node_modules/vitest/vitest.mjs run --root tests/acceptance/1716-redraft-322b7615 --no-file-parallelism sent-back.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/1716-redraft-322b7615/tsconfig.json
```

`setUp` builds deep-hook itself (`cargo build --locked -q -p deep-hook`). Not run or timed by this job; each test is
bounded at 15 min. It stops only processes it started, by PID, and removes its temporary folders. Delete
`tests/acceptance/1716-redraft-322b7615/node_modules/.vite` if a run leaves one.

**Platforms:** macOS only, as #669's world is. On Linux and Windows `deep setup` reaches the login service through
`systemctl` or `schtasks`, not the launchd stand-in, so no hub answers and both tests throw `BLOCKED: no hub answers`;
they never pass there.

## Wrong programs

The criterion holds on the base, as it says it must, so its wrong programs are planted twins (`twins.json`), each a
line edit laid over the base's `packages/gate/src/floor.ts` (the `find` line matches it exactly once, at line 157, the
validity gate's lookup of a cite's run). Each builds with `npm run build --workspaces`.

- `cite-matches-run-by-program`: a floor that also takes a cite as made when a recorded run's command begins with the
  cite's words, so `git log` matches the `git log --oneline -1` it ran. The first test fails at its assertion: the
  reply names no `` `git log` `` (it is still sent back for `vitest run`).
- `cite-matches-package-script`: a floor that also takes a cite as made when it equals the package script a recorded
  run ran, so `vitest run` matches `npm test`. The second test fails at its assertion: the reply names no
  `` `vitest run` `` (it is still sent back for `git log`).

Either cite matched to a recorded run fails this suite, as the criterion says. If a change edits line 157 of
`floor.ts`, the twins no longer apply and need a blind redraft against it (the Scope says the floor stays as it is).

## Assumed surfaces

- `../669/helpers.ts` keeps its exports named above, and its world keeps reaching the hub as described.
- DeepBuild's Stop reply carries a send-back as `decision: "block"` with the floor's words in `reason`, and the floor
  names each cite in backticks as it was written.
