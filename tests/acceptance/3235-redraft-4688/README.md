# #3235's budget criterion, blind redraft for #4609

Written blind for one criterion of issue #3235, `#3235.8aac6e47`: "Budgets, on the reference Mac in the local
preflight, compared with the merge base: the audit of a 200-file skill stays within its margin". The job that wrote it
saw the issue body, issue #4609's body (the timing rule a judge follows now), the design and the export of `main` at
`8bb1ff2e8`. The issue's own test folders were removed from that export and were not read. The implementing agent
doesn't edit these files; a dispute goes to a blind redraft.

## What was read

- `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` (How we know version 0 works: Criteria to tests, Wrong
  programs, Dogfooding; Failing on an assertion), `docs/parallel-proof.md` (sections 3 and 12a)
- `scripts/benchmark.mjs`: `judgeLimit`, `fingerprint`, `idleMark`, `idleSince`, the reference Macs
- `scripts/loads-lint.mjs`, `scripts/idle-unread.json`, `scripts/throttle.mjs` (its usage line)
- `packages/hub/src/agents.ts` (the skill audit and `agents.propose`), `packages/hub/src/server.ts` (the ready line and
  the app's hello), `adapters/claude-code.facts.json` (its prompt-skipping words, so the fixture holds none)
- `benchmarks/tasks/0191-skill-audit-200.json` and `benchmarks/skill-audit.mjs`: the budget task that names this
  criterion, its margin of 0.5 against the merge base, and how it drives the hub as the app
- Other suites' conventions, none imported: `tests/acceptance/4291-redraft2-merge-base/` (idle per run, the judge's
  verdicts), `tests/acceptance/1015-redraft-4644a/helpers.ts` (the merge base, `HEAD^1` on main),
  `tests/acceptance/304-redraft-2956/budgets.test.ts` and `tests/acceptance/3229/budgets.test.ts` (the merge base's tree
  from `git archive`, this checkout's installs cloned in, its workspaces built), `tests/acceptance/2121/helpers.ts`,
  `tests/acceptance/262-redraft-1830/budgets.test.ts`, `tests/acceptance/3551/helpers.mjs` (the load pinned with
  `syncBuiltinESMExports`), `tests/acceptance/1832/README.md` (the line form of a twin)

## How to run

On a reference Mac, Node 24 first on `PATH`, `origin/main` fetched so the merge base resolves, this checkout built:

```sh
npm ci
npm run build --workspaces
npx vitest run tests/acceptance/3235-redraft-4688/ --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/3235-redraft-4688/tsconfig.json
```

It runs alone (`lane.json`, timed). Expected wall time on a reference Mac: 5 to 10 minutes, most of it the merge base's
workspace build; the test's own bound is 19 minutes.

## The criterion and its expected value

| Tag | Test in `budget.test.ts` | Expected |
| --- | --- | --- |
| `#3235.8aac6e47` | `… the audit of a 200-file skill, agents.propose on this checkout's hub over the merge base's, stays within its 50% margin` | each of five runs' time on this checkout over the merge base's is at most 1.5, judged by `judgeLimit` |

## How it measures

- **The skill.** A git repository made per run holds `skills/shiplog`: a `SKILL.md`, 139 pages of 30 prose lines and
  a fenced `sh` block of ten lines (git status, add, commit, push, npm test, `claude -p`, `codex exec`), and 60 scripts
  of 40 lines, mode 755. 200 files in all. None holds a line either side's audit stops, so both sides do the same work
  and the plans are alike.
- **The two sides.** This checkout's `packages/cli/dist/main.js` (BLOCKED when it isn't built) and the merge base's,
  from `git archive` of the merge base into a temp folder, with this checkout's `node_modules` (root and per package)
  cloned in and `npm run build --workspaces` run there. A hub doesn't start without a built `deep-hook`
  (`packages/hub/src/paths.ts`, `deepHook`), and the exported tree has no `target/`, so this checkout's
  `target/{release,debug}/deep-hook` is cloned into it (BLOCKED when none is built); the audit doesn't run it. The merge base is `git merge-base HEAD origin/main`, or
  `HEAD^1` when HEAD is on `origin/main`, as `tests/acceptance/1015-redraft-4644a/helpers.ts` reads it. Each side runs
  `deep hub run` in a home of its own, and the test connects to each as the app, with the token the hub wrote.
- **The audit.** One call is `agents.propose` with `{ via: 'app', agents: ['claude-code'], skill: { repo, commit, path } }`,
  timed from the request to the reply, whose plan must name all 200 files (BLOCKED otherwise). That is where the hub
  reads, pins and audits a skill before it installs, and it is what `benchmarks/skill-audit.mjs` times for this
  criterion.
- **Runs.** One warm-up round, then five runs. A run is two calls on each side, the order swapped each run, and its
  reading is this checkout's two calls over the merge base's two. Each call reads 200 files through git, so a run lasts
  well over a second and never near the 100 ms floor.
- **Idle and load.** `idleMark()` before each run and `idleSince(mark)` after it give that run's idle cores. The test
  file plants the one-minute load before it imports `scripts/benchmark.mjs`: `os.loadavg` answers twice the core count
  plus one, and `syncBuiltinESMExports()` carries it into the module's own import, while `os.cpus()` stays real. Each
  run's `loads` are read from that, so a judge that decides by the load reads every run loaded, and one that decides by
  `idle` doesn't.
- **The verdict.** `judgeLimit({ limit: 1.5, runs, fingerprint, loads, idle })`. FAIL fails the test. PASS passes.
  Anything else is a skip whose message starts `INCONCLUSIVE`, except on a fit reference Mac with every run's `idle` at
  1000 or more, where it fails the test at its `expect`: the judge read the load.
- **Fit.** Whether the machine is a fit reference Mac is the judge's own reading: a probe call,
  `judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint, loads: five { start: 0, end: 0 }, idle: five 1000 })`,
  reads PASS only when the fingerprint is a reference Mac on mains, Low Power Mode off, thermal state nominal, with a
  macOS build. Its `loads` and `idle` are fixed so that it asks about the machine alone. It runs once before anything is
  built, so a machine off the reference Macs skips at once, and again on the fingerprint read after the runs.

## Wrong program

`twins/decides-by-load/lines.json`, named for `#3235.8aac6e47` in `twins.json`, edits `scripts/benchmark.mjs`'s
`judgeLimit` so it reads a run loaded when its one-minute load at its start or end is at or above `cpus().length`, and
ignores `idle`. Under it the probe still reads PASS (its loads are 0), and the verdict on the planted loads reads
INCONCLUSIVE, so on a fit reference Mac with every run leaving a core idle the test fails at
`expect(verdict.status, …).toBe('PASS')`.

## Readings where the issue leaves a choice

- **"Its margin".** The issue names no number. The budget task that names this criterion,
  `benchmarks/tasks/0191-skill-audit-200.json`, gives a margin of 0.5 against the merge base, so the limit is 1.5 times
  the merge base's time. It is written here as a constant, not read from the task, so a later edit of the task can't
  widen it.
- **"The audit".** Read as the hub's `agents.propose` for the skill, which reads, pins and audits it; the audit has no
  surface of its own. The hub's start and the repository's making aren't in the timed runs.
- **The merge base on main.** On `main` itself both sides are near the same code, so the ratio reads about 1.0; that
  run shows the suite builds, drives and judges, not that #3235 holds.
- **No throttle.** The suite runs alone and timed, so the merge base's build runs directly, as
  `tests/acceptance/304-redraft-2956` does.

## Not tested

Nothing in the criterion is left out. The window's own record (`budget-window.mjs`) isn't read: this suite measures the
same budget itself.
