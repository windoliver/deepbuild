# #2402's budget criterion, blind redraft for #4609's timing rule

Drafted blind at `8bb1ff2e8` (main) from issue #2402's body, issue #4609's body (the rule a timing judge follows now),
the criterion text, the design ("How we know version 0 works", Dogfooding, Wrong programs, "Failing on an assertion",
Criteria to tests), `docs/parallel-proof.md` 12a, `AGENTS.md`, `GLOSSARY.md`, and the export's source:
`scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`),
`benchmarks/extension-host.mjs`, `packages/extension-host/src/` (`host.ts`'s `hookRequest`, `aside.ts`,
`host-api.ts`'s `HookRequest`), `packages/extension-host/runtime/deep.mjs` (the hook method),
`packages/hub/src/core.ts`'s `extensionHook`, `packages/contracts/src/hook.ts`, and other suites for their conventions
(`../1015-redraft-4644a/` for the merge base read at run time, `../2365-redraft-ac5/` for running the merge base's
TypeScript from an export, `../350/` for hook handler packages, `../1832/README.md` for the line form of a twin,
`../1830-redraft-4609/` for the decides-by-load wrong judge).

## Criterion

| ID | Text | Test |
|---|---|---|
| `#2402.bd6cb8d9` | Budgets, on the reference Mac in the local preflight, compared with the merge base: a `tool.before` whose handlers all reply in time gains under 0.1 ms (drafted) | `budget.test.ts` |

Expected value: the time a `tool.before` takes here, less the time the same call takes at the merge base, is under
0.1 ms per call on each of five runs, judged by `judgeLimit` with `limit: 0.1`.

## Run

```
npx vitest run tests/acceptance/2402-redraft-4688/
npx tsc -p tests/acceptance/2402-redraft-4688 --noEmit
```

It needs a git checkout with `origin/main`, `npm ci` and the workspace's TypeScript build (`npm run build --workspaces`,
for the other packages' `dist/`), as every suite that opens a record does. Nothing is missing silently: no merge base,
no export, or a side that doesn't start fails the test as `BLOCKED`.

## What is timed

- **The surface.** The extension host's `hook` for `tool.before`, the call the hub's `extensionHook` makes for every
  tool call (deadline 500 ms, `EXTENSION_HOOK_MS`; bound `contextBoundFor(500)`), with four packages loaded in the hub
  (each listed in the release), each with one `tool.before` handler that replies at once with a short context. The
  request's data is the newest `tool.before@N` contract fixture.
- **Two sides, one process each** (`side.mjs`): this checkout's `packages/extension-host/src/index.ts`, and the merge
  base's, exported with `git archive` into a temp folder. Both run the host from its TypeScript sources the same way
  (`node --experimental-transform-types`, `resolve.mjs` mapping the sources' `.js` imports to `.ts`); every other
  workspace package (record, asks, supervisor, contracts, ...) is this checkout's built one on both sides. So the two
  sides differ in the extension host alone, which is where the change puts its per-call work (the set-aside lookup and
  the count's clearing per handler).
- **Each side's host home** is a short folder under `/tmp` (`/tmp/d2402-XXXXXX/<side>`): the host puts each package's socket at `<home>/ext-XXXXXX/s`, and under macOS's `$TMPDIR` that path passes the 104-byte socket limit (`listen EINVAL`).
- **The merge base**: `git merge-base HEAD origin/main`, or `HEAD^1` when HEAD is on origin/main (as
  `../1015-redraft-4644a/` reads it), printed as `the merge base: <sha> (...)`.
- **A run**: six rounds; each round times one batch of sequential calls on each side, the side that goes first
  alternating. The run's value is (the change's total ms - the merge base's total ms) / (6 x calls), in ms per call,
  taken as 0 when negative (`judgeLimit` takes no negative run; the raw value is printed). The batch size is set from
  the warm-up so a run lasts about 1.5 s.
- **Warm-up**: four rounds of 2,000 calls a side, untimed.
- **Five runs**, judged by `judgeLimit({ limit: 0.1, runs, fingerprint, loads, idle })` from `scripts/benchmark.mjs`.
- **No Rust and no release build**: the code under test is TypeScript run by Node, so 12a's release build has nothing
  to build here.

## Idle and load

- **Idle**: `idleMark()` before each run's first batch and `idleSince(mark)` after its last, in the test process, so
  each reading spans the whole run, both sides' batches, about 1.5 s: well over the 100 ms floor.
- **Load pinned**: at the top of `budget.test.ts`, before `scripts/benchmark.mjs` is imported, `os.loadavg` is replaced
  with one that answers 4 x the cores + 1 and `module.syncBuiltinESMExports()` is called; `os.cpus()` stays real. The
  `loads` given to `judgeLimit` are read from that planted load at each run's start and end. A judge that decides by
  the load reads every run loaded; the judge that decides by `idle` doesn't.
- **Verdicts**: FAIL fails. PASS passes. INCONCLUSIVE skips with a message starting `INCONCLUSIVE` when this machine
  isn't a fit reference Mac (`fingerprint()` against `references`: model, chip and memory, mains power, Low Power Mode
  off, thermal state nominal, a macOS build) or a run left under one core idle or unread. On a fit reference Mac with
  every run at 1,000 or more thousandths idle, INCONCLUSIVE (or BLOCKED) fails at `expect(verdict.status).toBe('PASS')`.

## Wrong program

`twins/decides-by-load/lines.json` edits `scripts/benchmark.mjs`'s `judgeLimit`: the three lines that read `idle` are
replaced by three that read `loads`, calling a run loaded when its load at start or end is at or above `cpus().length`,
and `idle` is ignored. With the load planted above the cores every run reads loaded, the verdict is INCONCLUSIVE, and on
a fit reference Mac with idle cores the test fails at its `expect` on the verdict. Off a reference Mac it skips, as the
real judge's run does there.

## Wall time

Two sides start in parallel (a record, four packages installed, checked and loaded each: seconds), the warm-up takes a
few seconds, and the five runs about 8 s. Estimate: under 2 minutes on a reference Mac, nothing built.

## Readings where the issue leaves a choice

- **"A `tool.before`"** is read as the extension host's answer to one hook request of that kind, the part of a tool call
  the change touches. The hub's own share of the change on this path (in `extensionHook`, a test of `reply.failed` and
  `reply.aside` before queueing the record's note) is not on the timed path here: timing it needs a hub per side, whose
  socket and process noise is far above 0.1 ms. That share is one branch per call.
- **"Handlers all reply in time"**: four handlers, each replying at once, so none is counted or set aside; the side
  checks every reply has no failure, no set-aside and no deny, and the first one carries all four contexts.
- **"Gains under 0.1 ms"**: per call, the change's time less the merge base's, on the same machine in alternated
  batches.
- **Only the extension host differs between the sides**: the merge base's other packages aren't built in the export,
  so this checkout's builds serve both sides. If the merge base's extension host can't run against them, its side
  fails to start and the test reads BLOCKED.
