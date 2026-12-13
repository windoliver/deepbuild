# #2676 AC6, blind redraft c

AC6 (`#2676.5662d38e`): `deep off`, a new ask, an ask's default at its deadline, a session that went away and a
package's new notice are each seen within the time they are seen on the pinned base. A planted hub with its timers
stopped fails, naming the ask that never took its default.

Written blind at `1c55869618` from the issue, its two design sections and the base's hub code: `authority.ts`,
`confirm.ts`, `trusted-actions.ts` (`confirmCommand`), `server.ts` (`gates.off`, `stream.subscribe`, `runHub`'s ready
line), `core.ts` (its beats), `beat.ts`, `session-flags.ts` (`gatesWatched`), `session-state.ts` (`goneSessions`), and
the asks core's settings and default. Nothing after the base and none of the first draft was read.

## What changes from the dispute

The first draft ran `deep off` against a hub whose environment had every `DEEP_*` variable removed, so on macOS the
hub asked deep-confirm, which has no key on a fresh temp home, and `deep off` exited 3 before anything could be timed.
At the base the OS prompt is stood in for by `DEEP_HUB_TEST_CONFIRM` (`confirm.ts`, `Confirmer.you`): a file reading
`confirmed` is the OS confirming you. This redraft still removes every `DEEP_*`, `NODE_OPTIONS`, `CLAUDE*` and
`ANTHROPIC*` variable, then sets only that one, pointing at a file in the test's temp home, for the hub and for every
`deep` command. The hub's own peer check still runs: `deep off` is run before any session exists, so no agent's process
tree holds it. If `deep off` still doesn't exit 0 the test says BLOCKED, naming its output, rather than timing nothing.

## The base's times

Neither the issue nor the design gives a number, so the times are the base's own: in `core.ts` at the base the gates,
asks and gone beats each run every 1000 ms, and a new ask is appended as it is raised, with no beat to wait for. Each
event must reach the hub's stream within that beat plus 1500 ms for a loaded machine: `deep off` within 2500 ms of
exiting 0, a new ask within 1500 ms of `deep_ask`, a session gone within 2500 ms of its agent's process ending, and the
default within 2500 ms after the deadline the ask was created with. Each bound is the deadline of a wait for the
event's frame, so a test fails only when the frame hasn't come by then. Each reading is printed as a diagnostic.

A package's new notice is not covered: it needs a sandboxed package loaded, which this 30-minute job could not stand up.

## How it runs

```sh
npm ci && npm run build --workspaces
node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/2676-redraft-c/seen.test.mjs
TWIN_2676C=timers-stopped node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/2676-redraft-c/seen.test.mjs
```

Two tests in `seen.test.mjs`, each starting `deep hub run` on its own temp home under `/tmp`, reading the hub's stream
as a `stream.subscribe` client with the control token. The second sets the taste kind's deadline to `1m` with its
recommended default in the home's `config.json`, starts a Claude Code session by sending its hook lines as deep-hook
sends them (deep-hook itself isn't built), raises the ask through `deep mcp`'s `deep_ask`, and ends a second session
by killing its stand-in agent, a `/bin/sleep` it started. It takes a little over a minute; the first about 10 s.

## The planted twin

`twins/timers-stopped.mjs`, loaded into the hub alone with `NODE_OPTIONS=--import`: every `setInterval` and every
`setTimeout` of 250 ms or more never fires. Expected: the second test fails, naming the ask that never took its
default.

Neither the tests nor the twin have run yet: no test grant came before this was committed (`BASE-FAILURE.txt`).
