# Blind draft of #303's budget criterion: turning a message into a task adds under 5 ms to the prompt hook

Criterion `#303.447eb97a`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: turning a
message into a task adds under 5 ms to the prompt hook". A first draft from the issue, the design and the base commit
(`98d8c9d0e`), judged by #4609's rule for a timing run (each run's `idle` decides whether it is loaded; its load is a
reading that decides nothing).

## What was read

`AGENTS.md`, `GLOSSARY.md`; issue #303's body and #4609's body; `docs/technical-design.md` (How we know version 0 works:
Dogfooding, Wrong programs, Failing on an assertion, Criteria to tests); `docs/parallel-proof.md`; `scripts/benchmark.mjs`
(`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`, `measureOnce`); `tests/acceptance/1832/README.md` (the line form of
a twin); `benchmarks/hub.mjs` (the `prompt` mode and its request shape) and `benchmarks/tasks/0025-hub-prompt.json`;
`packages/hub/src/ask-tasks.ts` (which prompts open a task), `packages/hub/src/core.ts` and
`adapters/claude-code.facts.json` (a prompt's `from` comes from its transcript entry, joined by `prompt_id`);
`packages/hub/src/log-reads.ts` (`events.read`); and, for conventions only, `tests/acceptance/311-redraft-4609/`,
`tests/acceptance/16/helpers.ts`, `tests/acceptance/34/budgets.test.ts`, `tests/acceptance/67/hub.ts`.

## The test

`prompt-hook.test.ts`, one test:
`#303.447eb97a turning a message into a task adds under 5 ms to the prompt hook`.

1. Starts the built hub (`node packages/cli/dist/main.js hub run`) on a fresh home under `/tmp`, and one Claude Code
   session in a folder outside any repo, as `benchmarks/hub.mjs prompt` does. Each prompt is first written to the
   session's transcript as a typed entry (`promptId`, `turnOrigin: human`), then sent as a `UserPromptSubmit` hook request
   with its `prompt_id`, one connection each, as deep-hook makes it. A hook is timed from the request's write to the hub's
   `exit` line.
2. A pair is one prompt that asks for a change, `make the auth middleware reject expired tokens in the h<k> handler`, and
   one that only asks a question, `explain how the auth middleware checks expiry in the h<k> handler` (the issue's own
   two first prompts, numbered so each is new). Their order swaps each pair. 50 pairs warm up, then five runs of 200
   pairs.
3. A run's figure is the median hook time of its 200 change prompts less the median of its 200 questions, in ms, taken
   as 0 when it is below 0. Each run's `idle` is `idleSince(idleMark())` over the run, and its `loads` the one-minute load
   read at its start and end.
4. After the runs, `events.read` (as the app) must show every change prompt recorded as a `user.ask` from `person` with
   one task, every question from `person` with `tasks: []`, and one `task.created` per change prompt. Otherwise it fails
   with `FAIL`: a time that turns no message into a task proves nothing.
5. Judged by `judgeLimit({ limit: 5, runs, fingerprint, loads, idle })` from `scripts/benchmark.mjs`, imported from the
   repo, under the fingerprint read before the runs and the one read after.

**The load is pinned.** Before `scripts/benchmark.mjs` is imported, the test sets `os.loadavg` to return twice the
machine's cores plus one and calls `module.syncBuiltinESMExports()`, so every one-minute load the judge could read, in
`loads` or on its own, is above the cores. `os.cpus()` is left real, so `idle` is the machine's. Both are restored after.

**Outcomes.** PASS under both fingerprints passes. FAIL fails at an assertion starting `FAIL`. BLOCKED, a missing build or
a hub that doesn't start throws. INCONCLUSIVE on a fit reference Mac (a probe `judgeLimit` call with zero runs, two cores
idle and zero load reads PASS under both fingerprints) with every run's `idle` at 1000 or more fails at an assertion
starting `FAIL the judge read the load`. Any other INCONCLUSIVE (not a reference Mac, a run under one core idle, an
unread `idle`) is a skip whose message starts `INCONCLUSIVE`.

## Expected values

| | Value |
|---|---|
| Limit | 5 ms added per prompt that opens a task |
| Runs | five, after 50 warm-up pairs; 200 pairs a run, about 400 to 1,500 ms a run, well over the 100 ms `idle` needs |
| Planted load | `2 × cores + 1` for the 1-, 5- and 15-minute readings |
| Record | 1,050 change prompts, each `from: person` with one task; 1,050 questions, each `from: person`, `tasks: []`; 1,050 `task.created` |

## The twin

`twins.json` names `judge-reads-load` for `#303.447eb97a`. Its `lines.json` replaces the three lines of `judgeLimit` that
read `idle` with lines that read `loads` instead: a run is loaded when its start or end load is at or above
`cpus().length`, a call without loads is unread, and `idle` is ignored. Under it, with the load planted above the cores,
the test reads INCONCLUSIVE on a fit reference Mac with every run's `idle` at one core or more, and fails at its
assertion `FAIL the judge read the load`. The find lines match once in the base file; the edited file passes
`node --check`.

## How to run

On a reference Mac (as `references` in `scripts/benchmark.mjs` lists them), on mains power, Low Power Mode off, thermal
state nominal, nothing else running:

```sh
npm ci && npm run build
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/303-redraft-4688 --testTimeout=600000 --no-file-parallelism --disable-console-intercept --reporter=verbose
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/303-redraft-4688/tsconfig.json
```

One test, about 10 to 20 s after the build. No network, model, sign-in, cargo or deep-hook binary. `lane.json` runs the
folder alone and marks the file timed. Keep the console output: each run's added ms, its medians, its `idle` and loads
are the proof. With `--root`, Vitest writes `node_modules/.vite/` in this folder; delete it after a run.

## Readings where the issue leaves a choice

- **"Turning a message into a task adds"**: the difference, within one hub and one session, between a prompt that opens a
  task and one that opens none, alternated so both see the same machine and the same growing record. The question prompt
  is the baseline because it goes through the same hook, transcript join and `user.ask` append, and differs only in
  opening its task.
- **"Compared with the merge base"**: as the perf lane reads it (`benchmarks/budgets.json`'s `hub-prompt` task, whose
  `initialReason` leaves this number to #303's suite). This test judges the issue's own number on the checkout it runs in;
  it builds no merge-base tree.
- **The per-run figure**: the difference of medians over 200 pairs, not of means, so one slow hook (a checkpoint of the
  record) moves it little; a negative difference is taken as 0, since `judgeLimit` refuses negative runs.
- **"The prompt hook"**: the hub's answer to deep-hook's `UserPromptSubmit` request, from its write to the `exit` line,
  as `benchmarks/hub.mjs` times it; deep-hook's own process start is the same for both prompts and is left out.
- **The session's folder** is outside any repo, as `benchmarks/hub.mjs` has it; the workspace its first task lands in is
  made during warm-up.
- **The lock** runs off the hook's path and, with no drafted definition handed, locks nothing; it is not part of the
  hook's time.

Type-checked with `tsc --noEmit -p tsconfig.json` (exit 0). The test was not run: this job builds and runs nothing.
