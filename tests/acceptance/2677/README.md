# Acceptance proof for #2677: the hub's month, its churn and each session's own processes

Written first and blind, on December 10, 2026, at the base `1c55869618` (main), by a job that saw only issue #2677's
body (no comment), the design (`node scripts/design-section.mjs --issue 2677`: Numbers version 0 has to hold, and One
hub per user, a tiny hook client, and extensions in-process; `docs/parallel-proof.md` section 12a and its Reading rule),
`AGENTS.md`, `GLOSSARY.md`, the two reports the issue links (`reports/memory-hillclimb-2026-11-10.md` and
`reports/package-story-memory-2026-11-13.md` at `ccbdefd1f`), and the base's code and tests. No pull request, other
branch, other worktree or other session's notes was read. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft by this job (design: Dogfooding).

Each ID is `#2677.` and the first 8 hex digits of the SHA-256 of the criterion's text, trimmed, white space collapsed
(the trace lane's rule).

| Criterion | ID | Held by |
|---|---|---|
| 1. The hub's footprint and peak at a start on the 30-day record | `#2677.03b2bfc7` | `start-footprint.test.ts` |
| 2. Growth over 5,000 cycles | `#2677.353de900` | a task of `benchmarks/budgets.json` (below) |
| 3. No class of object grows past 1% | `#2677.74e9c19e` | the same task |
| 4. An idle `deep mcp`, and each session's own processes | `#2677.e639eba5` | `sessions.test.ts`, its first two tests |
| 5. A waiter while it waits, deep-hook for a 1 MiB PostToolUse | `#2677.1f2fb669` | `sessions.test.ts`, its last two tests |
| 6. `deep mcp` fed 1 GB, an archive pass in the hub | `#2677.e408f3bf` | `feeds.test.ts` |
| 7. What was made reads the same after the cycles | `#2677.0503d5e2` | the same task as 2 and 3 |

## How to run

On a reference Mac, with the workspace built (`npm ci`, `npm run build --workspaces`) and a deep-hook and a
deep-evidence under this checkout's `target/` (`cargo build --release --locked -p deep-hook -p deep-evidence`; the
hub's archive copies through deep-evidence, and without either every file stops `BLOCKED` at its start):

```sh
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/2677
node node_modules/typescript/bin/tsc -p tests/acceptance/2677/tsconfig.json
```

Every folder is under `/tmp/dh2677-*`, removed after its file; `HOME` is a temp folder and the caller's `DEEP_*`,
`CLAUDE*`, `CODEX*`, `GH_*`, `GITHUB_*`, `ANTHROPIC_*`, `OPENAI_*`, `AI_AGENT*`, `TMUX*` and `NODE_OPTIONS` are dropped;
`DEEP_HUB_TEST_CONFIRM` stands for the OS confirming you, so no login service is touched. Every process is one a file
started, stopped by its PID; `start-footprint.test.ts`'s hubs are started by `deep hub start --root`, which detaches
them, so the file stops each by `deep hub stop --root` and then by the PID `deep hub status --root` gave.

## Readings, as decided here

- **1 MB is 10^6 bytes**, as #824, #2654 and #3504 read it.
- **Physical footprint** is the kernel's `phys_footprint`, and **peak** its `lifetime_max_phys_footprint`, both read by
  `benchmarks/process-reader.mjs` (`readSinceStart`), the benchmarks' one reader (#2698): the numbers `vmmap -summary`
  prints as "Physical footprint" and "Physical footprint (peak)". A process's reading includes its children; a peak is
  the process's own. deep-hook's peak for one hook call is `/usr/bin/time -l`'s "peak memory footprint", the same
  counter for a command that ends (`readCommand` in the same reader reads it the same way). **Resident memory** in
  criterion 6 is `ps -o rss=`, sampled every 50 ms.
- **`deep mcp`** is the command of that name, `node packages/cli/dist/main.js mcp`. The issue's readings of it (16.9 MB,
  peak 19.4 MB, beside a Node process that loads nothing at 12.8 MB) are the Nov 13 report's readings of that Node
  process, and #2654, whose 1 GB feed criterion 6 tightens from 96 to 64 MB, read the same one. At the base, `deep
  setup` writes `deep-hook mcp` as a session's `deepbuild` server (#3504), and the design says `deep mcp` answers the
  same; #3504's own suite holds that server and `deep-hook mcp actions` under 5 MB together. An owner who reads "an idle
  `deep mcp`" as the server setup writes, and not the command, should ask for a redraft of criterion 4's first test and
  criterion 6's first test.
- **A session's own processes** are the ones `deep setup` writes for Claude Code and a session runs: `mcpServers.deepbuild`
  and `mcpServers['deep-actions']` in `~/.claude.json`, and the waiter (the Stop entry with `asyncRewake` in
  `~/.claude/settings.json`), each read with the processes under it. The hub is no session's own process and isn't
  summed (#824's 25 MB summed it too; the hub's own footprint is printed beside each reading, unjudged).
- **Five runs, the median.** Criterion 1 says so. Criteria 4 and 5's single-process ceilings are drafted from medians of
  six runs, so they are judged at the median of five runs too; every run is printed.
- **Gate.** Off macOS, off a reference Mac (`crates/deep-show/reference-macs.json` against `sysctl hw.model`), off mains
  power, in Low Power Mode or with the thermal state not nominal, a test prints its readings and skips as INCONCLUSIVE,
  never PASS. Load is no gate: the issue says memory doesn't move with it. Every reading prints the machine, its macOS
  build and the one-minute load. A reading that can't be taken is missing, never 0, and fails its `expect`.

## Criterion 1, `#2677.03b2bfc7`: `start-footprint.test.ts`

"After a start on the 30-day record the hub's footprint is at most 82 MB and its peak at most 96 MB, at the median of
five runs (drafted from 86.7 and 97.5 MB and the levers the reports name)"

- **What it runs.** #16 AC12's record, seeded as `tests/acceptance/16/budgets.test.ts` seeds it, through the record's
  `openRecord` (`packages/record/dist`): 30 days, 20 sessions a day of ten turns (`session.start`, then per turn a
  `user.ask`, 13 `tool.before`/`tool.after` and an `agent.stop`), 90,600 events, the Nov 13 report's record. It is seeded
  once and copied into a fresh root for each of five starts. Each start is `deep hub start --root <root>` with `HOME` a
  temp home, so the hub runs as the login service runs it (the service's own Node flags, from `service.ts`), and is
  ready when that command returns, its core answering `hub.health`. 15 s later the hub's own process is read: footprint
  and peak. Then `deep hub stop --root`.
- **Expected value.** The median footprint at most 82,000,000 bytes and the median peak at most 96,000,000 bytes.
- **How it fails.** At the footprint `expect` or the peak `expect`, naming the median, the excess and all five runs.
- **Twins for the implementer to plant.**
  1. `start-holds-16mb`: `packages/hub/src/server.ts`, `runHub`, after the ready line is written: keep a module-level
     `Buffer.alloc(16_000_000, 1)`. Expected: each footprint about 16 MB higher, the footprint `expect` fails naming
     the median over 82 MB.
  2. `start-peaks-48mb`: the same place, before the ready line: allocate and fill a 48,000,000-byte buffer, then drop
     it. Expected: the peak `expect` fails naming the median peak over 96 MB.

## Criteria 2, 3 and 7: a task of `benchmarks/budgets.json`, not a test

"Over the 5,000 cycles the hub's retained heap grows under 1 MB and its footprint under 10 MB. A planted hub that keeps
one entry per cycle in any one of the stores above fails, naming the cycle count and the growth"

"A heap snapshot at cycle 5,000 holds no class of object whose count is more than 1% above its count at cycle 1,000. A
planted hub that keeps one small object per ended session in a map no criterion names fails, naming the class"

"A claim's verdict, a retried action's result and an ended job's row read after the 5,000 cycles are what they were when
made. A planted hub that lets go of a verdict it has not written fails, naming the claim"

- **Why a task.** The issue says each criterion is a target of a task in `benchmarks/budgets.json`, and 5,000 cycles of
  `benchmarks/hub-churn.mjs` take about 90 minutes beside the merge base (`scripts/lanes.mjs`, the `hub churn` lane),
  past what a test may take (AGENTS.md: an hour). By `docs/parallel-proof.md` 12a, the budget window's record for the
  commit proves a criterion once a task names it in `criteria`, and ticks only what it measured. No tagged test here
  carries these three; the trace lane leaves them to the window.
- **What the task must be.** One task (or one per criterion) whose `criteria` names `#2677.353de900`,
  `#2677.74e9c19e` and `#2677.0503d5e2`, running `benchmarks/hub-churn.mjs` for 5,000 cycles after its warm-up, each
  cycle as the issue's Scope says: a session that starts, makes a claim judged to PASS, shows one revision, makes one
  source call, one action call with a request ID, one job that ends, one series call, answers one ask, and ends; every
  tenth session's agent killed with no SessionEnd (at the base, `--killed` kills every one or none). Its last JSON line
  carries:
  - `cycles` (5,000), `heapGrowthBytes` (the retained heap of every thread after full collections, last reading less
    the first after warm-up), `footprintGrowthBytes` (the hub's physical footprint, the same reader as above, where the
    base reads `rss`), each per 1,000 cycles too;
  - the class counts of the core thread's heap snapshot at cycle 1,000 and at cycle 5,000, by constructor name, and
    `classesOver`: each class whose count at 5,000 is more than 1.01 times its count at 1,000, with both counts;
  - for criterion 7, each claim's verdict, each retried action's result (the same request ID called again after the
    cycles) and each ended job's row as read when made and as read after cycle 5,000, with `changed`: each that reads
    differently or not at all, by its claim, request ID or job;
  - the ten largest holders in the core thread's heap by retained size, as the Proof asks.
- **Expected values.** `heapGrowthBytes` under 1,000,000 and `footprintGrowthBytes` under 10,000,000 over the 5,000
  cycles; `classesOver` empty; `changed` empty. A reading that can't be taken makes the task INCONCLUSIVE or BLOCKED,
  never PASS. Since `validateBudgets` refuses a limit of 0, the two empty lists are judged by the task's `targets` and
  its bench's `judge` mode (`judgeTargets`, as `archive-growth` is), or as counts held to a ceiling the reader can't
  reach on a passing run; either way a FAIL line names the cycle count and the growth (2), the class (3), or the claim
  (7).
- **Twins the task must fail on**, each run as the task's command with the twin built, the FAIL line read from its
  output:
  1. Criterion 2, one per store the issue lists, each keeping one entry per cycle: `results-kept` (the extension
     host's action results by request ID never let go, `packages/extension-host`), `jobs-kept` (the runner keeps each
     ended job's whole output, `packages/runner`), `stops-kept` (the asks core keeps every stop of a live session,
     `packages/asks`), and the same for claims and revisions (#1866), source answers and series names (#2650) and each
     run's output (#2652). Expected: heap growth over 1 MB, the FAIL naming 5,000 cycles and the growth.
  2. Criterion 3, `ended-notes`: `packages/hub/src/session-state.ts`, on each session's end, put
     `new EndedNote(id, Date.now())` (a two-field class declared there) into a module-level `Map` nothing reads.
     Expected: `EndedNote`'s count at 5,000 about five times its count at 1,000, the FAIL naming `EndedNote`.
  3. Criterion 7, `verdict-dropped`: the gate lets go of a claim's verdict it hasn't written yet when the claim's
     session ends (the verdict is held in memory only and dropped from its map at `session.end`). Expected: after the
     cycles a claim reads no verdict or a different one, the FAIL naming that claim.

## Criterion 4, `#2677.e639eba5`: `sessions.test.ts`, its first two tests

"An idle `deep mcp` holds at most 16.5 MB and is within 4 MB of a Node process that loads nothing, and its peak is at
most 19 MB (drafted from 16.9 and 19.4 MB). Each session past the first adds under 20 MB to the summed footprint of its
own processes (drafted; #824 holds 25 MB). A planted `deep mcp` that loads the whole hub package fails, naming the
growth"

- **The home.** A hub (`deep hub run`, with the service's `--expose-gc`) on a temp home, then `deep setup` with the hub
  already answering, as #3504's suite does. The servers and hooks are read from what setup wrote.
- **Idle `deep mcp`.** Five runs: `deep mcp` started in the home's work folder, `initialize`, `notifications/initialized`
  and `tools/list` (it must list tools), and beside it a Node process that loads nothing (`node -e 'setTimeout(() =>
  {}, 2 ** 30)'`), started in the same run; 6 s later (the Nov 13 report's wait) both are read. Expected, at the median
  of five: footprint at most 16,500,000 bytes, footprint less the empty process's at most 4,000,000, peak at most
  19,000,000. "Within 4 MB" is read as at most 4 MB more than the empty process.
- **Thirty sessions.** Each session is a stand-in agent (`stand-in-agent.mjs`, after #824's `hub-sessions.mjs`): in a
  work folder of its own, it starts the two servers setup wrote as its children (`initialize`, `tools/list`), runs its
  SessionStart, UserPromptSubmit and Stop hooks as Claude Code runs them, then leaves the waiter waiting. One session is
  opened and read, then 29 more (five at a time), and all are read after 6 s, each root process one at a time with its
  children, a Node process that loads nothing read beside each. Expected: (sum with 30 less sum with 1) / 29 under
  20,000,000 bytes.
- **How it fails.** At the `expect` that names the median (or the added megabytes per session), the excess and each run.
- **Twins.**
  1. `mcp-loads-hub`: `packages/cli/src/main.ts`, the `mcp` branch: `await import('@deepbuild/hub')` before `runMcp`.
     Expected: the idle `deep mcp` reads well over 16.5 MB and over 4 MB more than the empty process; the first test
     fails naming the growth.
  2. `session-runs-node-mcp`: twin 1, and `packages/hub/src/setup.ts` writes the `deepbuild` server as
     `{ command: process.execPath, args: [cli, 'mcp'] }`. Expected: each added session's own processes over 20 MB; the
     second test fails naming the megabytes per session.

## Criterion 5, `#2677.1f2fb669`: `sessions.test.ts`, its last two tests

"A waiter holds under 5 MB while it waits, and deep-hook peaks under 6 MB for a PostToolUse with 1 MiB of output (the
design's rows are 5 and 10 MB)"

- **Waiter.** The 30 waiters of criterion 4's sessions, each still waiting, each read with its children. Expected: the
  largest under 5,000,000 bytes.
- **deep-hook.** The PostToolUse command setup wrote, run five times under `/usr/bin/time -l` through `/bin/sh -c` as
  Claude Code runs it, in the first session's folder, fed a Bash call whose `tool_response.stdout` is 1,048,576
  characters of build log. It must exit 0. Expected: the median peak under 6,000,000 bytes. The deep-hook is the one
  setup finds or builds under `target/`, the newest of `release` and `debug`.
- **Twins.**
  1. `waiter-holds-6mb`: `crates/deep-hook/src/waiter.rs`, at the start of the wait: a `vec![1u8; 6_000_000]` kept
     (and read once after) until the wait ends. Expected: the waiter test fails naming the largest waiter over 5 MB.
  2. `hook-copies-output`: `crates/deep-hook/src/main.rs`, after reading stdin (line 489 at the base): keep five
     copies of the input (`let copies: Vec<String> = (0..5).map(|_| input.clone()).collect();`, used after the
     reply). Expected: the PostToolUse peak over 6 MB; the last test fails naming it.

## Criterion 6, `#2677.e408f3bf`: `feeds.test.ts`

"`deep mcp` fed 1 GB with no newline stays under 64 MB, and an archive pass over a 100 MB transcript that gained 1 MB
raises the hub's resident memory by under 64 MB"

- **The feed.** `deep mcp` with no hub, after `initialize` and `tools/list`, is fed 1,000,000,000 bytes of `a` a MiB at
  a time, then a newline and a `tools/list`, which it must answer with its tools. Its peak footprint is read every
  250 ms and once after. Expected: under 64,000,000 bytes.
- **The archive pass.** A 100 MB Claude Code transcript written by #2365's fixture (`tests/acceptance/2365/probe/
  fixture.mjs`, which `benchmarks/archive-growth.mjs` uses too) under the temp home's `~/.claude/projects`, a hub
  started on it, the session's SessionStart sent as deep-hook sends it, and the hub's pass at its start awaited (its
  `transcript.archived` for the session, read through `events.read`). After 10 s the hub's resident memory is read five
  times (the median is the baseline), the transcript gains 1 MB (the fixture's `append`), and the session's SessionEnd
  copies it now, by the archive's same path (`archive.session`, the hub's `session.end` handling). Resident memory is
  sampled every 50 ms until the second `transcript.archived`, 2 s past it. Expected: peak less baseline under
  64,000,000 bytes, and the second copy at least 1 MB longer than the first.
- **Twins.**
  1. `mcp-holds-the-line`: `packages/hub/src/mcp.ts`, `LINE_CAP` raised from 16 MiB to 2 GiB. Expected: `deep mcp`
     holds the feed, its peak far over 64 MB; the feed test fails naming it.
  2. `archive-reads-whole`: `packages/archive/src/copy.ts`, each copy first reads the whole transcript into one buffer
     (`readFileSync(path)`) and hashes it. Expected: the rise is over 100 MB; the archive test fails naming the rise.

## Lane

`lane.json` keeps the suite alone with reason `shared: memory` (each file reads physical footprints and resident memory;
the owner's #3066 ruling makes memory a shared resource), and lists the three files as `slow`: each takes minutes (a
30-day seed and five hub starts; a hub, `deep setup` and 30 sessions; a 1 GB feed and a 100 MB archive). None is timed.

## Base run

`BASE-FAILURE.txt` holds what each file printed at the base `1c55869618`, under the throttle's test grant on a
Mac17,10 with Node v26.14.0 (the repo pins 24.22.0; an idle deep mcp read 19.78 MB under 24.22.0 and 19.11 MB under
26.14.0, so the version moves no verdict). In short:

- `#2677.03b2bfc7` fails as the base lacks the work: 136.27 MB at the median, peaks 169 to 187 MB.
- `#2677.e639eba5` idle: skipped `INCONCLUSIVE`, the gate reading the Mac off mains power that once (later tests
  read it on mains); its reading, 20.20 MB at the
  median, 7.3 MB over an empty Node and a 20.29 MB peak, is over all three limits. Thirty sessions pass at the base:
  setup writes deep-hook's own mcp (#3504), under 6 MB a session.
- `#2677.1f2fb669` waiters pass at the base (1.47 to 1.51 MB); the PostToolUse hook fails, 7.24 MB at the median.
- `#2677.e408f3bf` the 1 GB feed passes at the base (38 MB peak, #2654's line cap). The archive test has no base
  reading: its first run stopped `BLOCKED` with no deep-evidence built, and its second, where the base hub did copy
  the 100 MB transcript at its start (`transcript.archived`, 100,042,569 bytes), because the test matched the
  archive's `session:` handle wrongly. Both are fixed and every file now checks both binaries first; the run of the
  fixed test got no grant within the hour, was stopped, and is `INCONCLUSIVE`.
