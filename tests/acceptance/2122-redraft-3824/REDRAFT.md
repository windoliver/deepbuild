# Blind redraft of #2122's canvas test under #3824: its stand-in repeats the ID of each line

#2122's fourth criterion says: "A canvas core that dies or fails to start refuses the call and leaves the hub's core
running. Given a canvas core stand-in that answers its first line and exits, when two calls follow each other, then the
second is refused as unavailable and the process raises no uncaught error." Its test,
`tests/acceptance/2122/canvas.test.ts`, hosts the hub's `Canvas` in a probe beside a stand-in
(`canvas-core-standin.mjs`) that answers the world with `{"ok":true}` and its first call with
`{"ok":true,"reply":{"answered":true}}`: two lines that repeat no ID.

#3824's Scope says: "Each call line carries an ID and each reply repeats it. A reply whose ID isn't the oldest pending
call's ends that core." A hub that does what #3824 asks refuses that stand-in's first answer and ends it, so the first
call is never answered, and the test fails at "first call must really have been answered" for a reason that isn't
#2122's: the pipe's `error` listener is there and the stand-in is what no longer speaks the hub's lines. This folder
redrafts the test with a stand-in that repeats the ID as #3824 asks. The scene and every other expectation are the
original's.

Written from issue #2122 (closed; its fourth criterion and the Scope line on `Canvas.start()`), issue #3824 (Scope and
criteria), the frozen `tests/acceptance/2122/` (`canvas.test.ts`, `canvas-probe.mjs`, `canvas-core-standin.mjs`), the
design (`docs/canvas-primitives.md`, Liveness and recovery; AGENTS.md, Proof), `tests/acceptance/306-redraft-1958/` and
`tests/acceptance/1113-redraft-3549/` for form, and base `20f3f9994`, read only for how the surfaces are driven
(`packages/hub/src/canvas.ts`: `Canvas`, `start`, `send`, `call`). I never read an implementation of #3824, a diff, a
branch, a pull request or another worktree. The original is not edited or deleted.

Run with:

```sh
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --testTimeout=600000 tests/acceptance/2122-redraft-3824/canvas.test.ts
```

It needs `packages/hub/dist` built and nothing else: no hub starts, and no `deep-show` or `deep-hook` is run.

## What the redraft replaces

| Original (path › test) | Criterion | Why the old scene no longer holds | Replaced by |
|---|---|---|---|
| `2122/canvas.test.ts` › AC4: a dead or asynchronously unstartable canvas refuses calls without crashing its host | `#2122.8e992a28` | Its stand-in's answers repeat no ID. Under #3824 a correct hub ends a core whose reply doesn't repeat the oldest pending call's ID, so the first call is refused, the probe ends on that refusal with status 1, and "first call must really have been answered" fails on a right program | `2122-redraft-3824/canvas.test.ts` › #2122.8e992a28 AC4: a dead or asynchronously unstartable canvas refuses calls without crashing its host (redraft 3824) |

What changed, file by file; every other line is the original's:

- **`canvas-core-standin.mjs`.** Each of its two answers now repeats every top-level member of the line it answers
  other than `world` and `call`, under the same name, before `ok` and `reply`. The base's lines hold no other member,
  so on the base its two answers are the original's byte for byte. It still reads the world, answers it, reads its
  first call, closes its input, answers the call and exits 0, all by synchronous reads and writes, so its input is
  closed before the reply can wake the hub's next call.
- **`canvas-probe.mjs`.** A copy, because the original names the stand-in beside itself. Two lines differ. The
  original waited a fixed 50 ms before it printed `HOST still running`, so that an `error` a write had queued could
  run first; the wait ratchet gives a new file no fixed wait, so the probe waits instead for the `close` of each core
  it started, which comes only after that core's three pipes have closed, and a pipe's `error` comes before its
  `close`. The 5 s timer that ends a call that never settles is the original's, marked as the deadline it is.
- **`canvas.test.ts`.** The name gains the criterion's ID and "(redraft 3824)". Nothing else.
- No comments in the three files (ADR 0001); the originals' said what the names now say.

## Kept as they are

- In the redraft: both modes (`closed-pipe`, the stand-in above; `spawn-failure`, a path that doesn't exist); the
  hub's own `Canvas` from `packages/hub/dist/canvas.js` with only the executable's discovery and launch substituted;
  `new Canvas(<a folder>)`, two `canvas.call(world, call)` one after the other, `canvas.close()`; and every
  expectation: the first call answered with `{"answered":true}`, the probe's status 0, `RESULT unavailable`,
  `HOST still running`, and no `Unhandled 'error' event`, `uncaughtException` or `unhandledRejection` on its standard
  error; the probe's 10 s and the test's 30 s.
- Staying where they are: the rest of `tests/acceptance/2122/` (`heavy-queue`, `never-ends`, `product-index`,
  `product-session` and `products-helper.ts`), which no line of #3824 reaches.

## Readings

- **The member that carries the ID** isn't named by #3824 or the design. As in `tests/acceptance/3824/`, the stand-in
  assumes it is a top-level member of the line beside `world` or `call`, which the answer repeats under the same
  name; a world line may carry one or not.
- **The test's name carries `#2122.8e992a28`**, the criterion's ID by `criterionId` of `scripts/proof-change.mjs` over
  the issue's text as given to this job. The original's name carries none.
- **`lane.json`** runs the folder alone, as a load or timing gate: the probe's 5 s and the test's 10 s are bounds a
  loaded sibling can make it miss, and the scene needs the hub's next write to reach the stand-in's closed pipe before
  the hub handles the stand-in's exit. The original runs in the parallel block.

## What the implementer adds outside this folder

In `scripts/lanes-lists.mjs`, so that the original runs by hand only once this folder lands:

```js
redrafted['tests/acceptance/2122/canvas.test.ts'] = 'tests/acceptance/2122-redraft-3824/';
byHand.push('tests/acceptance/2122/canvas.test.ts');
```

Not this folder's, and listed for the implementer: `packages/hub/test/canvas-hub-failure.test.ts` runs a real hub
with `canvas-2122-boundary.mjs`, whose stand-in also answers with lines that repeat no ID.

## Runs

Each under a grant of the machine's throttle, on macOS (18 cores, node 24.22.0). The load wasn't read at these runs;
the same hour's other runs read one-minute loads of 46 to 326.

| Run | Program | Expected | Result |
|---|---|---|---|
| the redraft | the base `20f3f9994`, where #2122's fix is | passes | passed: `FIRST {"answered":true}`, `RESULT unavailable`, `HOST still running` and status 0 in `closed-pipe`; `RESULT unavailable`, `HOST still running` and status 0 in `spawn-failure`; 0.25 s |
| the redraft | the base's `canvas.js` with the one line `child.stdin.on('error', () => undefined);` taken out: a `Canvas` with no listener for the pipe's `error` | fails | failed: in `closed-pipe` the probe ended with status 1 on `Unhandled 'error' event`, `Error: write EPIPE`, after `FIRST {"answered":true}` and before `RESULT`; the four expectations on status, `RESULT unavailable`, `HOST still running` and the standard error each failed |
| the redraft | a throwaway guess at #3824's work: an ID on each line, a reply checked against the oldest pending call's, the core ended on a mismatch | passes | passed, with the same lines as on the base |
| the original, `tests/acceptance/2122/canvas.test.ts` | the same guess | fails, which is why it is redrafted | failed: `first call must really have been answered: expected '' to contain 'FIRST {"answered":true}'`, the probe's status 1 |
| the original | the base | passes | passed |

The two changed programs were never in the checkout. Each was a copy of the base's built `packages/hub/dist/canvas.js`
with those lines changed, kept outside the checkout and loaded in its place by a loader hook
(`NODE_OPTIONS=--import=<the hook>`) in the probe's process; both are deleted. In `spawn-failure` the `Canvas` with no
listener for the pipe's `error` still read `RESULT unavailable` and `HOST still running`: its child's own `error`
listener, which #2122 also added, was left in. Not run: the redraft beside other files in one vitest command, on
Linux, or through the proof lanes.
