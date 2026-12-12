# Blind redraft for #2645: a claim reads its transcript from the end

Written blind, for criteria `#2645.b383ad27` and `#2645.027eeba7`, from the issue's body, #4609's body (the timing
rule), the design (`docs/technical-design.md`: How we know version 0 works, Dogfooding, Wrong programs, Failing on an
assertion, Criteria to tests), `docs/parallel-proof.md` 12a, `AGENTS.md`, `GLOSSARY.md`, and the base's source at
8bb1ff2e8 to learn how to drive it: `packages/hub/src/open-items.ts` (`newestList`), `stop-judging.ts` (`runClaim`:
open items are read before any verdict), `core.ts` (`stopRecords`, `recordUsage`), `packages/adapters/src/live-transcript.ts`,
`packages/readings/src/usage.ts` (`UsageTail`), `hookmap.ts` (`versionOf`), `adapters/claude-code.facts.json`
(`taskList`, `usage`), and the conventions of `tests/acceptance/323/` (the world, the hub as a process, sessions through
deep-hook), `1832/README.md` (the line form) and `3534/twins.json`. No file of another suite is imported.

## How to run

```sh
npm ci
npm run build --workspaces
cargo build --locked -q -p deep-hook
npx vitest run tests/acceptance/2645-redraft-4688/
npx tsc -p tests/acceptance/2645-redraft-4688 --noEmit
```

`DEEP_BIN_DIR`, when set, names the folder holding `deep-hook`; otherwise `target/debug/deep-hook`. A missing binary or
CLI is `BLOCKED`, a test failure. The folder runs alone (`lane.json`): it holds a 100 MB transcript and samples the
hub's resident memory, so nothing else may share the memory or the cores.

## The claims both tests read (`claim.test.ts`)

A world as #323's: a home under `/tmp/dh2645-*`, a git repository with `src/flags.js` (seven flags, all false), a unit
check in `.deepbuild/done.yaml` that always fails, and a handed definition with seven requirements, R1 to R7, each a
drafted check that flag 0 to 6 is true. One Claude Code session through the real `deep-hook claude-code <event>`, each
hook a child of the session's own process (`fixtures/agent.mjs`), and the real hub, `deep hub run`. One task, one prompt.

1. The session starts, types its prompt, reads `src/flags.js`; the test waits for the definition to lock.
2. Catch-up claim: a TodoWrite call with an older list (`Survey the token parsing helpers` in progress, `Sketch the
   session cookie migration` pending), assistant text entries up to 100 MiB (each about 38 KB, with `→`, above U+00FF),
   an Edit setting flag 0, and a Stop. The test waits for its verdict and its `turn.usage`, so the readers that keep
   their place (the live transcript reader, `UsageTail`) have caught up before any measured claim.
3. Claims 1 to 6 (claim 1 the warm-up, 2 to 6 the five runs): each a TodoWrite call with a newest list of its own
   (`Flip flag <n> in the middleware` completed, `Rerun the check for flag <n>` in progress, `Write the refresh test
   for flag <n>` pending), 512 KiB more text, an Edit setting flag n, and a Stop. Every claim is sent back on the unit
   check; each has new passing evidence (one more requirement passes) and new open items, so none stalls. The newest
   call starts about 530 KB from the end (BLOCKED at 1,000,000 or more, or a file under 100 MiB).
4. Each claim's window runs from a start mark before its Stop to an end mark once its verdict and `turn.usage` are in
   the record. Open items are recorded before any verdict (`runClaim`).

### How the test counts (`fixtures/probe.mjs`, `fixtures/probe-worker.mjs`)

The hub runs with `NODE_OPTIONS=--import=<probe.mjs>`. The probe acts only in the process that has `DH2645_PROBE`, and
removes that and `NODE_OPTIONS` from its environment, so the hub's children run without it; the test checks the probe's
pid is the pid the hub's ready line gives. It wraps Node's file reads (`fs/promises` `open` and `readFile`, a file
handle's `read`, `readv` and `readFile`, and `fs`'s `open`, `openSync`, `read`, `readSync`, `readFile`,
`readFileSync`), then `syncBuiltinESMExports()`, so the hub's own imports go through them, and adds every byte read
from the transcript's path to a shared counter. Nothing in the hub's code is replaced: each wrapper calls Node's own.

A worker thread in the hub watches the probe folder. At each window's start mark it has the main thread run a full garbage
collection twice, reads the resident set size and the counter, then samples the resident set every 2 ms until the end
mark, and writes the bytes read in the window, the size at the start and the highest size seen.

## Expected values

| Criterion | Test | Expected |
|---|---|---|
| `#2645.b383ad27` | `claim.test.ts`, first test, on any machine (a count) | On each of claims 2 to 6 the hub reads at most 2,000,000 bytes of the transcript (about 1.2 MB expected), and the claim opens an item for its newest list's in-progress and pending entries and none for that list's completed entry or the older list's |
| `#2645.027eeba7` | `claim.test.ts`, second test, judged by `judgeLimit` | Limit 16,000,000 bytes; runs: each of claims 2 to 6's peak minus starting resident set; PASS passes, FAIL fails, INCONCLUSIVE on a fit reference Mac with every run's idle at 1000 or more fails at an `expect` on the verdict, any other INCONCLUSIVE skips with a note starting `INCONCLUSIVE` |

### The timing rule (#4609) for the memory budget

- Five runs after one warm-up claim. Each `judgeLimit` call gives `limit`, `runs`, `fingerprint` (the module's own
  `fingerprint()`), `loads` and `idle`.
- `idle`: `idleMark()` from `scripts/benchmark.mjs` right after the probe's start mark, `idleSince(mark)` once the
  claim's verdict and usage are recorded. The span holds the whole Stop, the claim's checks and its verdict, seconds
  long, well over 100 ms.
- Load pinned: the test file patches `os.loadavg` to read twice the core count plus one and calls
  `syncBuiltinESMExports()` before it imports `scripts/benchmark.mjs`; `os.cpus()` stays real. Each run's
  `{ start, end }` is that pinned reading, so a judge that decides by the load reads every run loaded.
- Whether the machine is a fit reference Mac is asked of the judge itself: one more `judgeLimit` call with five zero
  runs, five idle readings of 2000 and loads of zero. Its loads are zero so that only the fingerprint decides it.

On the merge base's reader (the twin `reads-whole-transcript`), the first test fails at its first `expect`, naming
about 105 million bytes read, and on a fit reference Mac the second reads FAIL (every run a rise of about 200 MB or
more), failing at its `expect` on the verdict.

## Wrong programs

- `twins/reads-whole-transcript/lines.json`, for both criteria: puts a whole-file read at the head of `newestList` in
  `packages/hub/src/open-items.ts`, `readFile(transcript, 'utf8')` split into lines, the last line naming the tool that
  assigns a list returned. The function's own code stays after it, unreachable, so the file still type-checks. It
  returns the same list, so both tests fail only at the bytes and memory assertions.
- `twins/decides-by-load/lines.json`, for `#2645.027eeba7`: in `scripts/benchmark.mjs`, `judgeLimit` reads a run as
  loaded when its load at start or end is at or above `cpus().length`, and no longer reads `idle`. With the load
  pinned above the cores every run reads loaded, the verdict is INCONCLUSIVE, and on a fit reference Mac with every
  idle at 1000 or more the test fails at its `expect` on the verdict.

## Readings where the issue leaves a choice

- "2 MB" and "16 MB" are read as 2,000,000 and 16,000,000 bytes, the stricter reading; "100 MB" as 100 MiB, the larger.
- "Reads at most 2 MB of the file": every byte the hub's process reads from the transcript over the claim counts,
  whichever reader reads it, not only `newestList`'s. Readers that keep their place are caught up first, as they are
  in a session that grew to 100 MB over many stops. deep-hook's own reads, in another process, do not count.
- "Raises the hub's resident memory": the highest resident set seen in the window, sampled every 2 ms from a thread
  the main thread's work can't hold up, less the resident set after a full collection at the window's start.
- "The same claim": the same shape of claim, a newest TodoWrite call about 530 KB from the end of a transcript of at
  least 100 MiB, made six times in one session (one warm-up, five runs), since a drafted budget is judged on five runs.
  Each run's newest list differs so that each claim's open items name its own list.
- The memory budget holds a reference Mac's reading: off one, or with a run under one idle core, it skips
  `INCONCLUSIVE`, and the wrong programs fail that test only on a fit reference Mac.
- The merge-base halves of both criteria ("reads all 100 MB", "rises by more than the file's size") are shown by the
  twin failing with its numbers, not asserted by a test.

## Wall time

Writing 100 MiB, seven claims with their checks and the fingerprint: expected 4 to 8 minutes on a reference Mac.

## What this suite does not prove

- `codexReadings`: neither criterion here names a Codex transcript; it is the other criteria's.
- That the bytes and memory hold for a reader other than the hub's process.
