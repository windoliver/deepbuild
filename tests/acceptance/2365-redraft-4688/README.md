# #2365's first criterion, redrafted blind for #4688: the added-megabyte pass, judged on each run's idle cores

Drafted blind against the export of `main` at `8bb1ff2e8`, from issue #2365's body, #4609's body (the timing rule),
the criterion text and the design. Nothing was built or run while drafting.

## What was read

- The issue bodies of #2365 and #4609, and the criterion `#2365.76739980` as given.
- `docs/technical-design.md` (How we know version 0 works, Dogfooding, Wrong programs, Failing on an assertion, Criteria
  to tests), `docs/parallel-proof.md` 12a, `AGENTS.md`, `GLOSSARY.md`.
- Source: `packages/archive/src/` (`index.ts`, `copy.ts`, `copy-file.ts`, `copy-worker.ts`), its README and
  `package.json`; `packages/evidence/src/helper.ts`, `scrub.ts`, the store's interface; the record's and asks' open
  options; `packages/hub/src/core.ts` for the record's readers; `adapters/claude-code.facts.json` for where a transcript
  lives; `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`);
  `scripts/wait-ratchet.mjs`; `benchmarks/archive.mjs`, `benchmarks/archive-growth.mjs` and
  `benchmarks/tasks/0066-archive-growth.json` for how the perf lane opens the archive; `reports/2365.md`.
- Other suites for conventions: `tests/acceptance/20/` (helpers, budgets, tsconfig), `tests/acceptance/1832/README.md`
  (the line form), `tests/acceptance/4291-redraft-4609/`, `tests/acceptance/4689/plants/counters.mjs`, other suites'
  `twins.json` and `lane.json`. Nothing is imported from them.

## Run

`npx vitest run tests/acceptance/2365-redraft-4688/` (alone, as `lane.json` says), and
`npx tsc -p tests/acceptance/2365-redraft-4688 --noEmit`. `npm ci` must have run in the checkout; the test builds the
rest itself.

## What the files do

- `pass.test.ts`: the two tagged tests. Its setup builds what is timed, writes the transcript, archives it, makes it
  gain 1 MB, and runs one warm-up and five measured passes, each in a fresh process on a fresh copy of the archived
  state, as `benchmarks/archive-growth.mjs` does.
- `fixture.mjs`: writes or appends a seeded Claude Code transcript (prompts, answers, `tool_use` and `tool_result`
  entries in Claude Code's JSONL shape) and reports its bytes, its tool-result share and its longest line.
- `pass.mjs`: one archive pass in its own process, opened as the hub opens it (`openArchive` over the record with the
  adapters' transcript readers, the evidence store and the asks core, from the packages' build output). It reports the
  pass's wall time, the longest stretch with no 5 ms timer served, the resident memory rise and peak, the bytes the
  evidence store gained, and whether the session's newest copy reads back as the transcript.

### What is built and timed

The archive is TypeScript; its scrub runs the Rust helper `deep-evidence`. The setup runs
`cargo build --locked --release -p deep-evidence`, then `npm run build` in `contracts`, `evidence`, `record`,
`adapters`, `asks`, `github` and `archive` (the archive's runtime closure), so a twin laid on the sources is compiled
into what runs. `helperPath()` takes the newer of `target/release` and `target/debug`; when a debug helper is newer, the
setup sets the release binary's modification time to now, and every pass reports the helper it ran, which the first
test requires not be a debug build (`docs/parallel-proof.md` 12a). No new crate.

## Expected values (criterion `#2365.76739980`)

The workload: a Claude Code transcript of 100,000,000 to 100,100,000 bytes, its tool-result lines 93.5% to 94.5% of its
bytes, exactly one line over 1 MB and that line 2,000,000 to 2,200,000 bytes, archived by a first pass; then 1,000,000
to 1,100,000 bytes appended, in the same shape.

1. `#2365.76739980 … adds under 2 MB to the evidence store` (any machine): the first copy reads back as the transcript;
   in each of the six passes after the gain, the pass leaves nothing undone, records one new copy covering the whole
   grown transcript, whose parts read back in order as the transcript, and the evidence store's bytes grow by under
   2,000,000.
2. `#2365.76739980 … ends within 1 s, serves a 5 ms timer at least every 50 ms and raises resident memory by under
   64 MB`: the five runs after the warm-up, judged by `judgeLimit` with limits 1000 ms, 50 ms and 64,000,000 bytes.
   PASS passes; FAIL or BLOCKED fails; INCONCLUSIVE fails on a fit reference Mac with every run's idle at or above
   1000, and is otherwise skipped with a message starting `INCONCLUSIVE`.

## The timing rule (#4609)

- **Idle per run.** `idleMark()` is taken just before a sample's state is copied and `idleSince(mark)` just after its
  pass process exits, so each reading spans the copy, the child's start, opening the record and store, the pass, and
  the read-back of the 101 MB copy and transcript: several hundred milliseconds at least, well over 100 ms.
- **Load pinned.** Before `scripts/benchmark.mjs` is imported, the test process (the one whose `judgeLimit` decides)
  replaces `os.loadavg` with one returning twice the cores plus one and calls `syncBuiltinESMExports()`; `os.cpus()`
  stays real. Every `loads` reading passed to `judgeLimit` comes from that planted load, so a judge that reads the load
  reads every run loaded, and one that reads `idle` does not.
- **Fit reference Mac.** Read from `fingerprint()` against `references` and the judge's conditions (mains power, Low
  Power Mode off, thermal state nominal, a macOS build), not from a `judgeLimit` call.

## Wrong programs (`twins.json`)

- `decides-by-load`: `judgeLimit` calls a run loaded when its one-minute load at start or end is at or above the core
  count, and ignores `idle`. On a fit reference Mac the second test fails at its INCONCLUSIVE `expect`.
- `reads-whole-file`: `copy()` in `packages/archive/src/copy-file.ts` reads the whole transcript into one buffer and
  decodes it to one string before copying. The rise reads about 200 MB more; on a reference Mac `judgeLimit` reads
  FAIL and the second test fails at its FAIL `expect`, whose message names each run's peak resident memory.
- `copies-whole-again`: `copy()` never takes the copied prefix as verified, so the grown transcript is stored whole
  again. The first test fails on any machine at the evidence `expect` (about 101 MB added).

## Readings where the issue leaves a choice

- **"2 MB", "64 MB", "1 MB", "100 MB"** are read as decimal megabytes, as `benchmarks/tasks/0066-archive-growth.json`
  has them.
- **Resident memory rise**: the larger of two differences, each within one counter: the highest
  `process.memoryUsage.rss()` read at each timer tick and at the end, less the reading just before the pass (after a
  forced GC); and the process's lifetime peak (`resourceUsage().maxRSS`) after the pass less before it. The process is
  the pass's own process, with its copy worker thread.
- **The 5 ms timer**: a 5 ms `setInterval` on the pass process's main thread; the longest stretch is the largest gap
  between ticks, counting the pass's start to the first tick and the last tick to its end.
- **The evidence store**: the bytes of every file under the store's folder, before and after the pass.
- **The transcript's content** holds nothing the scrub masks, so each copy can be checked against the file's own
  hash; the first test checks this on the first copy, so a fixture the scrub changes fails there, named.
- **Not tested here**: the merge base's own readings (5.8 s, 1.2 s, above 800 MB, a whole copy) are the issue's Proof,
  a showing of the base, not a property of the change; the tests would fail there through the evidence and judge
  `expect`s. The hub's own hourly pass is not started; the pass runs in a process of its own, as the issue's probe ran.

## Wall time

Estimated on a reference Mac: the release helper build (seconds when cached, a few minutes cold), seven `tsc` builds
(one to two minutes), the 100 MB fixture (seconds), the first copy (around ten seconds), six passes with their copies
(under a minute). Well under 18 minutes; the setup is bounded at 15.
