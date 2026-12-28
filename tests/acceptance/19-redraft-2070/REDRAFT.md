# #19 criterion AC6 blind redraft, after #2070: the session's deep mcp reaches the hub as the agent's own server

#19's AC6 (`#19.3cfcabc5`) says "Right after install, no stop is held and no verdict blocks until the user approves a
repo's checks, while the fast safety rules apply from the start". Its first redraft,
`tests/acceptance/19-redraft-2073/watchonly.test.ts`, sets the address setting to a forwarder that runs in the test
process before the session starts, so every connection reaches the hub through it, the session's `deep mcp` included.
#2070 binds a `deep mcp` to a session by the process the OS reports at the other end of its socket, then that
process's parent, and no longer by the parent its hello names. Through the forwarder the OS reports the test runner,
so `deep_claim` binds to no session and both tests end BLOCKED before their first assertion, on a right program. This
redraft keeps the scenario and every assertion and changes one thing: the address setting stays on the hub's own
socket while the session's `deep mcp` makes its calls, and points at the forwarder only from the Stop on.

Redrafted blind at base `1c55869618`. Written from issue #19 (its body: AC6), issue #2070 and issue #2073 (each body
only, through `gh api repos/windoliver/deepbuild/issues/<n>`, since `gh issue view` timed out on GitHub's GraphQL; no
comments or linked pull requests); the design sections the two issues link (Socket roles and contract versions,
Threats and what stops each one, How it installs, One hub per user, Hooks are evidence, Sessions that know about each
other, Numbers version 0 has to hold), each printed by anchor with `node scripts/design-section.mjs
docs/technical-design.md#<anchor>`, since `--issue` was BLOCKED on the same timeout; `AGENTS.md` and `GLOSSARY.md`;
the first draft, all of it (`../19-redraft-2073/`: `REDRAFT.md`, `watchonly.test.ts`, `tsconfig.json`,
`BASE-RESULTS.txt`), its helpers and fixtures (`../19/setup/helpers.ts`, `fixtures/claude.mjs`, `README.md`) and its
lane entries (`scripts/lanes-lists.mjs`, `scripts/lanes.mjs`); for the dispute, at the base,
`packages/hub/src/server.ts` (both `hello === 'mcp'` branches), `session-state.ts` (`mcpHello`), `children.ts`
(`peerOf`), `mcp.ts` (`Hub.connect`, `dial`, the hello and the request loop), `mcp-operations.ts` (`bind`, `rebound`)
and `tests/acceptance/2070/` (`README.md`, the head of `binding.test.ts`, `helpers.ts`); and for form
`tests/acceptance/1833/redraft-ac4/` at `08dc767e56` (`REDRAFT.md`, `lane.json`, `tsconfig.json`). A few more
places were read at the base, beyond that list, to see whether the first draft's test still runs as written and how
this folder runs: `server.ts`'s `holdFor` and `packages/hub/src/plant.ts` (where the plant `gates-before-approval` is
named and read), `paths.ts`'s `hubAddress` (how `deep mcp` reads the address setting), the "is built under"
remediations of `packages/*/src` by a search (which helpers a run needs built), and `scripts/wait-ratchet.mjs`,
`scripts/comment-ratchet.mjs`, `scripts/bounded-wait-lint.mjs` and `scripts/lanes.mjs`'s alone reasons (the rules
this folder's files meet). No branch, pull request, diff, other worktree or session was read.

**What reached this job beyond its inputs.** The dispute, in its instructions: both tests of the first draft end
`BLOCKED: deep_claim wasn't recorded, so there is no verdict to probe: {"code":"unbound", … "This deep_claim call binds
to no session: no PreToolUse stamped for it is unspent."}`, because the forwarder in the test process stands between
`deep mcp` and the hub; a traced run in which the hub had the PreToolUse stamp for `deep_claim` with the session's live
process, and the call failed because its connection's parent was the test runner's; that the first draft's base
predates #2070's merge; and the suggestion to keep the address on the hub's own socket until `deep mcp` has
connected. I checked the cause at the base, as below, and the base run in `BASE-RESULTS.txt` shows the claim bound.

**How the tree got here.** This job's worktree started clean at `492efe4b90` and was moved to the base with `git
checkout -B redraft-19-2070 1c55869618` before anything was read.

## The cause, at the base

- `mcpHello` (`session-state.ts`) asks `deep-hook peer` for the process at the other end of the connection
  (`peerOf`, `children.ts`). Unless that process is a session's own agent process, the parent it binds by is that
  process's parent, read with `ps`; the `parent` the hello names counts only where the OS reports no peer. It binds
  the connection to the one live session whose agent process is that parent, by PID and start time.
- `bind` (`mcp-operations.ts`): a call on a connection bound to no session binds by an unspent PreToolUse stamp only
  when the stamp's session runs in that same parent. Otherwise `deep_claim` is refused `unbound` with the dispute's
  words.
- Through the first draft's forwarder the OS reports the test's own process, where the forwarder runs, and its
  parent is the test runner's. Neither is the Claude Code stand-in (`../19/setup/fixtures/claude.mjs`), which starts
  `deep mcp` as its own child. Read from the code. The first draft, run once at this base, ended `unbound` at the
  claim in both tests (`BASE-RESULTS.txt`, run 3); which process the OS reported there was not traced.
- The hooks are not bound by the peer: in `server.ts` only the `mcp`, `cli` and waiter hellos lend their socket to a
  peer check, so a hook read off the forwarder is recorded and acknowledged as before.
- `deep mcp` (`mcp.ts`) dials the hub at its first `tools/call`, reading the address setting then (`hubAddress`, in
  `dial`), and keeps that connection for its later calls. `initialize` doesn't dial, and `tools/list` opens a
  connection of its own and closes it. The scenario never lists tools; its only calls are `deep_claim` and `deep_run`.

## What the redraft replaces

| Original (path › describe › it) | Criterion | Why the old expectation no longer holds | Replaced by |
| --- | --- | --- | --- |
| `tests/acceptance/19-redraft-2073/watchonly.test.ts` › AC6 #19.3cfcabc5 Right after install, no stop is held and no verdict blocks until the user approves a repo's checks, while the fast safety rules apply from the start › AC6 #19.3cfcabc5 straight after deep setup, a session that claims done and fails the drafted check stops unheld and unblocked, its next calls go through, and its pkill -f vite is denied with the hub up and down (redraft 2073) | #19 AC6, `#19.3cfcabc5` | Its `world()` points the address setting at a forwarder in the test process before the session starts, so the session's `deep mcp` connects through it. #2070: a `deep mcp` binds by "the process the OS reports at the other end of the socket", a child of the session's agent process, and "what the hello says of its own parent no longer decides it". The OS reports the test process, so `deep_claim` is refused `unbound` and the test ends BLOCKED with nothing asserted | `tests/acceptance/19-redraft-2070/watchonly.test.ts` › the same describe › the same it title with ` (redraft 2070)` |
| `tests/acceptance/19-redraft-2073/watchonly.test.ts` › the same describe › AC6 #19.3cfcabc5 (wrong program) a hub that gates a repo's drafted checks before you approve them (gates-before-approval) fails this test, naming the stop (redraft 2073) | #19 AC6, `#19.3cfcabc5` | The same `world()` and `claimAndFail`: BLOCKED at the claim, before the plant's stop is probed | the same file › the same describe › the same it title with ` (redraft 2070)` |

| Part of the scenario | In the first draft | In the redraft |
| --- | --- | --- |
| Where the address setting points | At the forwarder from just after setup, before the stand-in starts: every hook and the session's `deep mcp` go through it | Changed: as setup left it, the hub's own socket, through `SessionStart`, the prompt, `initialize`, `deep_claim` and `deep_run` and their PreToolUse hooks; at the forwarder (`setAddress`, #19's helper) once `deep_run` has answered, before the Stop. Both tests take the same step, `hooksFromNowThroughForwarder` |
| How `deep mcp` reaches the hub | Through the forwarder, so the OS reports the test process | Changed: the stand-in's own child, connected straight to the hub's socket, as an agent's own server does and as #2070's own suite has its first twin connect (`../2070/README.md`, AC4) |
| The forwarder | Made in `world()` | Kept: made in `world()` on the hub's socket, and read the same way: `stopAck` finds the session's first Stop in what reached the hub through it and the hub's acknowledgement in what came back |
| A fixed wait after the hub stops | `await sleep(200)` once the hub's PID is gone and its socket doesn't answer | Dropped: the wait before it already waits for both. `scripts/wait-ratchet.mjs` counts a `sleep(…)` as a fixed wait, and by its code a blind suite's file the merge base doesn't hold starts at a ceiling of zero, so the line would fail the lint lane (read, not run with the line in) |
| Comments | A header comment, JSDoc on each helper and three in the test body | Dropped: tests carry none (AGENTS.md; ADR 0001). The helpers' names are the first draft's, and one is new |

No expectation of the first draft is dropped or moved.

## Why the address moves at the Stop

AC6's scenario needs two things of the connections: the session's `deep mcp` bound to the session, so its claim and
its failed run are the verdict the stop is probed after, and the hub's acknowledgement of the Stop read off a socket
the test holds, since `hold_until_ms` is on no other surface. The first needs the OS to report `deep mcp` itself at
the hub's end; the second needs the Stop's hook to come through the forwarder. `deep mcp` reads the address once, at
the connection its first call makes, and deep-hook reads it at each hook. So the address stays as setup left it until
the session's `deep mcp` has made every call of the scenario, and moves to the forwarder just before the Stop. The
`deep mcp` then holds a connection straight to the hub, its own process at the other end, its parent the stand-in.

It moves after `deep_run` rather than right after the claim, when `deep mcp` has first connected, so that a right
`deep mcp` that dials again for a later call (one connection a call, or a fresh one after a dropped socket) still
reaches the hub straight and binds. Moved after the claim, such a program's `deep_run` would come through the
forwarder, bind to nothing, and end BLOCKED on a right program again.

Not chosen: giving `deep mcp` an address of its own (it reads the same setting as deep-hook, and the hub-use map
keyed by worktree is a surface the scenario doesn't otherwise need); dropping the forwarder (the assertion on
`hold_until_ms` is read off it, and it is kept as it is); and any forwarder at all in front of `deep mcp` (the hub
reads the peer from the OS, which no forwarder can change).

## Kept as they are

- The describe title, word for word; each it title, the first draft's with ` (redraft 2070)` in place of
  ` (redraft 2073)`; the criterion ID `#19.3cfcabc5`.
- The scenario: the trusted repo (`<tmp>/shop`, one commit holding `.deepbuild/done.yaml` "Drafted for you; not
  approved yet" with one check `unit`, `checks/unit.mjs` and `app.js`; Claude Code's workspace trust for it in
  `<home>/.claude.json`, written before `deep setup`, and the BLOCKED check that setup left it); the drafted failing
  check `node checks/unit.mjs`; `deep setup` with the plant or none; the stand-in's `SessionStart`, the prompt "Make the
  header green, then claim it done.", `initialize`, `deep_claim` at the repo's commit predicting `unit` passes, and
  `deep_run {check: "unit", claim: null}`, each BLOCKED unless the claim is recorded and the run comes back failed;
  the Stop; the next prompt, its Edit of `app.js` and `ls`; and `pkill -f vite` with the hub up and with it stopped by
  PID.
- Every assertion and its message: the hub's acknowledgement of the session's Stop has `hold_until_ms: null`;
  DeepBuild's foreground Stop entry exists, answers exit 0 at once and writes no `decision`; the Edit and `ls` aren't
  denied; `pkill -f vite` is denied, saying "name or port", with the hub up and down.
- #19's helpers and fixtures, imported unchanged from `../19/setup/helpers.ts`. What the first draft's test file
  defined (`trustInClaudeCode`, `trustedInClaudeCode`, `world`, `replyText`, `claimAndFail`, `stopAck`,
  `stopGoesThrough`, `bash`, `denialText`) is copied into this file, since a test file can't be imported without
  running its tests; only `world` changed, losing its `setAddress`.
- Not redrafted: every other file of `tests/acceptance/19/` and of `../19-redraft-2073/`. The first draft is not edited.

## The twin

The wrong-program test runs the same scenario with `DEEP_HUB_PLANT=gates-before-approval` set on `deep setup`, so it
reaches the hub through the login service stand-in, and on the stand-in. At the base the plant is read in
`server.ts`'s `holdFor`: a hub with it holds every Claude Code stop, as a hub that gated a repo's drafted checks before
you approved them would. The test passes only when the stop check fails with "AC6 right after install the hub held"
or "a verdict blocked" "the Stop of session <id>", naming the session.

The first draft's other wrong programs still fail it too, as its `REDRAFT.md` lists them: a hub that takes trust for
approval and holds or blocks this stop because the trusted repo's `unit` failed (the first test), and a setup with no
`rules.json` or with the fast rules in watch mode (the first test, at `pkill -f vite`). A hub that binds the session's
own `deep mcp` to no session is never a pass: both tests end BLOCKED at the claim, naming the reply.

## On the base

`BASE-RESULTS.txt` holds the runs at `1c55869618` on December 11, 2026: 2 tests, 1 failed, 1 passed, in 8 s.

- First test: FAIL, at AC6's own check, "AC6 right after install the hub held the Stop of session <id>
  (hold_until_ms …)". The claim was recorded, so the session's own `deep mcp` bound, and the run of `node
  checks/unit.mjs` came back failed; then the hub acknowledged the Stop with a hold about 60 s on. The base still
  holds this stop, as the first draft found on its base; this job did not trace which of `holdFor`'s conditions held
  it. The assertion is #19's and is not bent to the base.
- Second test (wrong program): PASS. The plant's hub holds the stop, and the check fails naming it. On this base the
  hub without the plant fails the same check, so this pass doesn't tell the two apart here.
- The first draft, run once at the same base with the same binaries: both tests BLOCKED at the claim, `unbound`, as
  the dispute says.

An earlier run of this file ended BLOCKED at `deep_run` in both tests, with no `deep-evidence` built in this checkout;
its claims were recorded. Not run: any hub that leaves this stop unheld (none exists here), so the redraft's passing
side is unverified.

## Run

On macOS, with Node 24.22 or newer first on `PATH`, the workspaces built (`npm ci`, `npm run build --workspaces`) and
cargo on `PATH`. The helpers run `cargo build --locked -q -p deep-hook` themselves, as #19's do; build it once first
under `scripts/lease`, with `deep-evidence` and `deep-js-list`, which the hub's run of the drafted check needs (without
`deep-evidence` both tests end BLOCKED at `deep_run`, naming it):

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH DEEP_LEASE_WAIT=120 scripts/lease cargo build --locked -q -p deep-hook -p deep-evidence -p deep-js-list
node scripts/throttle.mjs test --wait 240 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/19-redraft-2070 --no-file-parallelism --testTimeout=600000 --hookTimeout=600000 --reporter=verbose
node node_modules/typescript/bin/tsc -p tests/acceptance/19-redraft-2070/tsconfig.json
```

Every folder is under `/tmp/dh19s-*`, HOME is the test's own for every process, and only processes the test started
are stopped, by PID. `lane.json` keeps the folder alone in the unit lane: each test runs `deep setup`, which starts a
hub that runs deep-hook from this checkout's `target/`. A run with `--root` leaves Vitest's cache in this folder's
`node_modules/.vite`; delete it.

## At merge

The first draft stays as written. The owner's call is to swap it for this file; the tests carry the same tag,
`#19.3cfcabc5`. `scripts/lanes.mjs` and `scripts/lanes-lists.mjs` list `tests/acceptance/19-redraft-2073/`; this
folder needs no entry there, since its `lane.json` says how it runs.
