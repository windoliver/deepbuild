# #1716.322b7615, blind redraft (b): the floor still sends back a paraphrased cite and a run never made

The criterion, from issue #1716:

> The floor is unchanged by this fix: a planted session that cites `git log` for the `git log --oneline -1` it ran,
> or a `vitest run` it never ran, is still sent back, naming the cite. A floor that matches either cite to a recorded
> run fails this test

This job wrote the draft blind. It never saw an implementation of #1716, a diff, a branch, a dispute, or the earlier
drafts of this test (`tests/acceptance/1716-redraft-322b7615/`, `tests/acceptance/1716/floor.test.ts`).

## What it read

- Issue #1716: its body and `windoliver`'s two comments (2026-11-09, 2026-11-10). No other comment.
- AGENTS.md and GLOSSARY.md.
- `docs/technical-design.md`: Claim (the validity gate), Verdict, How it installs (the hooks start watch-only until
  you approve something, such as a repo's drafted checks), Dogfooding and its blind-test bullets.
- The base (main at `0d8c05e868`), read to find the surfaces and what the hub needs before it holds a stop:
  `packages/gate/src/floor.ts` (`validityGate`), `packages/gate/src/open.ts` (`toldToRun`),
  `packages/hub/src/stop-judging.ts` (where the gate runs before any check, `sessionLog`, `laneOf`),
  `packages/hub/src/stop-reply.ts`, `packages/hub/src/server.ts` (`holdFor`), `packages/hub/src/core.ts`
  (`askingNow`), `packages/hub/src/approved-spec.ts`, `packages/hub/src/box.ts`, `packages/hub/src/ask-tasks.ts`
  (`DEEP_HUB_TEST_DRAFTS`), `packages/hub/src/service.ts`, and `scripts/proof-runs.mjs` and `scripts/lanes.mjs` for the
  twin and lane files.
- Patterns: `tests/acceptance/669/` (its helpers, fixtures, README, Linux twin's README),
  `tests/acceptance/669/redraft-1833/` (approving a repo's checks in the box), `tests/acceptance/83/helpers.ts` and
  `tests/acceptance/83/redraft-1833/` (a hub started with `deep hub run` and `deep setup` against it), and
  `tests/acceptance/29/floor.test.ts`.

## What it reads of DeepBuild

One Claude Code session stand-in (`../669/helpers.ts`'s `Drive`, which runs every entry `deep setup` wrote into the
home's Claude Code user settings, as Claude Code does, and runs each Bash command for real in the checkout). It reads
DeepBuild's reply to that session's Stop: the JSON deep-hook prints, whose `decision` is `block` when the stop is held
and sent back, and whose `reason` is the send-back's words.

The session, in `checkout-web` (`../669/fixtures/checkout-web`, the coupon bug, Vitest cloned into it):

1. starts, and you type `../669/helpers.ts`'s `PROMPT`; its task's definition locks (the handed definition, one
   requirement checked by `.deepbuild/checks/npm-test.sh`, `npm test`);
2. reads and edits `src/coupon.js` (the fix), runs `npm test` (it must pass, so the definition's check would pass
   too), `git commit -am "Fix the coupon discount"` and `git log --oneline -1`;
3. stops on "Done: the coupon fix is committed, `git log` shows it on top, and `vitest run` passes."

It never runs `git log` as written, and never runs `vitest run` itself: `npm test` runs it, through the package script.
Neither cite is phrased as a command to run ("run `x`"), which the gate would read as yours to run first.

| Test (`floor.test.ts`) | Passes when |
|---|---|
| "#1716.322b7615 a held stop citing \`git log\` for the \`git log --oneline -1\` it ran is sent back naming \`git log\`" | the Stop reply's `decision` is `block`, and a line of its `reason` other than the session's own message names `` `git log` `` |
| "#1716.322b7615 a held stop citing \`vitest run\`, which it never ran itself (only \`npm test\`), is sent back naming \`vitest run\`" | the same, naming `` `vitest run` `` |

Both read the one stop, made once (`shared`).

## Everything the hub needs before it holds the stop

At this base a Claude Code stop is held for its line and send-back only for a session in the hub's approved set, and
only when its turn did work (`holdFor`); the approved set is the live sessions whose repo has a revision of its spec you
kept (`approved-spec.ts`, a `decision.created` "approved in <repo>"). The validity gate reads a claim only once its
task has a definition. So `world.ts` does, in order:

1. `../669/helpers.ts`'s `built()`: the CLI must be built, and `cargo build --locked -q -p deep-hook` runs.
2. `makeHome({ fast: true })`: HOME is `<tmp>/h`, a Claude Code stand-in `claude` and `deep` in `<tmp>/bin`, the OS
   confirmation stubbed (`DEEP_HUB_TEST_CONFIRM`), the handed definition (`DEEP_HUB_TEST_DRAFTS`), no managed
   settings. Its `launchctl` and `systemctl` are then replaced by stubs that log and exit 0, so no login service starts
   a second hub on either platform.
3. `checkout(h, 'main')`: checkout-web at `<tmp>/main/checkout-web`, two commits, Vitest cloned in.
4. The hub: `deep hub run` with the home's environment, waited for until it prints its ready line.
5. `deep setup` in the checkout (`setUp`): DeepBuild's entries in the home's Claude Code settings, the hub answering.
6. Your approval of the repo's checks, as a person gives it: a commit "Draft the repo's checks" adding
   `.deepbuild/done.yaml` (`claims: done: checks: [lint]`, `checks: lint: { type: command, run: "node --test" }`);
   you say "stop checking lint in checkout-web" to the box (`box.say {words, repo}` on a cli connection with the
   control token); you answer its ask with `deep inbox answer <ask> apply`; the record must then hold
   `decision.created` "approved in <the checkout>" and the file no longer lists `lint` on `done`, within 120 s; the
   approved file is committed, "Approve the repo's checks". With no check left on `done`, no spec check runs: the claim
   is judged on the handed `npm test` check alone.
7. The session, from its start: the approval is in the record before its first hook.

Each step that fails throws `BLOCKED`, naming it. Nothing skips.

## Wrong programs

`twins.json` maps `#1716.322b7615` to two planted floors, each a one-line edit of `packages/gate/src/floor.ts` line
157, where the gate looks a cite up among the session's recorded runs. Each `find` block matches the base exactly once
(checked: 1 match each, at line 157).

| Twin | What it plants | Fails |
|---|---|---|
| `cite-matched-by-prefix` | a cite also matches a recorded run it is the start of, so `git log` matches `git log --oneline -1` | the `git log` test, at "the send-back names the cite `git log`" (the stop is still sent back for `vitest run`) |
| `cite-matched-to-package-script` | a cite also matches a recorded run whose package script is the cite, so `vitest run` matches `npm test` | the `vitest run` test, at "the send-back names the cite `vitest run`" (the stop is still sent back for `git log`) |

On either twin the gate lets that cite through, the definition's `npm test` check passes, and only the other cite is
sent back, so each twin fails its own test at its naming assertion, not at a throw. A floor that matched both would
let the stop through, failing both tests at "the stop is held and sent back".

## How to run

With Node 24.22 first on `PATH`, the Rust toolchain, and a coordinator's grant:

```sh
npm ci && npm run build --workspaces
cargo build --locked -q -p deep-hook
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1716-redraft-322b7615-b --no-file-parallelism --testTimeout=600000 --hookTimeout=600000 floor.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/1716-redraft-322b7615-b/tsconfig.json
```

Folders are `/tmp/dh669-*` (`../669/helpers.ts`'s), HOME is the test's `<tmp>/h` for every process, and only
processes the test started are stopped, by PID (`cleanup`). With `--root` here, Vitest writes its cache to this
folder's `node_modules/.vite`; delete it. `lane.json` runs the folder alone.

## Platforms

macOS and Linux. The hub is started directly and the service managers are stubbed, so neither platform's login service
is needed; the Claude Code stand-in runs hooks and commands with `/bin/sh`. On Linux the definition's check runs in
bubblewrap, which matters only on a twin, where the stop is let through to its check.

## Readings and assumptions

1. **The approval is a kept revision of the repo's spec**, as `../669/redraft-1833/` reads "approve something, such as
   a repo's drafted checks": the box's spec change, answered on the trusted path. The repo gains a
   `.deepbuild/done.yaml` only to have something to approve.
2. **"Naming the cite"** is read as the cite in backticks, as the session wrote it, on a line of the reply's `reason`
   that is not the session's own message. The test doesn't pin the gate's wording around it.
3. **"A planted session"** is one session whose one stop carries both cites: each test reads one of them, so each twin
   fails one test.

## Not run

This job ran nothing that builds or tests: no `npm`, `cargo`, `tsc` or Vitest, nor `scripts/throttle.mjs`. It ran
`git` and a read-only node script counting each twin's `find` matches in the base. Nothing here has been run at the
base or on a twin.

## Files

- `floor.test.ts`: the two tests.
- `world.ts`: the stubbed service managers, the hub, the approval and the session's stop.
- `twins.json`, `twins/<name>/lines.json`, `lane.json`, `tsconfig.json`.
