# Blind redraft for #1942's budget criterion, under #4609's timing rule (#4688)

Written blind from issue #1942's body, issue #4609's body (the rule a timing judge follows now), the criterion below
and the design, at base `8bb1ff2e8`. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes
to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #1942: its Scope, acceptance criteria and Proof. Issue #4609: its Scope and criteria.
- `docs/technical-design.md` (How we know version 0 works, the Load rule) and `docs/parallel-proof.md` (12a).
  `AGENTS.md`.
- For surfaces only, never for expected values: `packages/hub/src/hosts.ts` (`Hosts.facts`, `Hosts.run`,
  `Hosts.close`, the options its constructor takes), `benchmarks/hosts.mjs` and `benchmarks/tasks/0138-host-link.json`
  (the host link's workload and how it reaches the Lima VM), `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`,
  `idleSince`, `fingerprint`), `scripts/wait-ratchet.mjs`, `tests/acceptance/1832/README.md` (the line form), and the
  suites `4468`, `1944` and `4609` for conventions.

## Criterion to tests

| Tag | Criterion | File | Test |
|---|---|---|---|
| `#1942.b3fd8575` | Budgets, on the reference Mac in the local preflight, compared with the merge base: a host's facts refresh in under 5 s over SSH, and a remote run streams its output with under 500 ms lag | `budgets.test.mjs` | a host's facts refresh over SSH in under 5 s |
| `#1942.b3fd8575` | same | `budgets.test.mjs` | a remote run streams its output with under 500 ms lag |

Expected values, from the issue: each facts refresh over SSH within 5000 ms, and each line of a remote run's output
reaching this Mac within 500 ms of the host writing it.

## How it works

- **Surface.** `Hosts` from `packages/hub/dist/hosts.js`, the hub's host link as `npm run build` builds it, the same
  surface `benchmarks/hosts.mjs` times. A temp home's `~/.ssh/config` names the Lima VM `deep-ubuntu` as host `bench`,
  from `~/.lima/deep-ubuntu/ssh.config`. No Rust binary is timed or built: the host link is Node and `ssh`.
- **Facts.** One run is four `hosts.facts('bench', true)` refreshes in a row, each its own SSH connection; the run's
  reading is its slowest refresh. Each refresh must hold the kernel release `uname -r` gives on the VM, and a reading
  time no earlier than the call, so a kept reading can't stand in for one read over SSH.
- **Lag.** One run is one remote run through `hosts.run`: it writes nothing for a second, then 20 lines 100 ms apart,
  each stamped with the host's clock in nanoseconds. Each line's lag is when its chunk arrived here less when the host
  wrote it, on this Mac's clock through an offset read just before the run: nine `date +%s%N` round trips on one SSH
  connection, the shortest one's midpoint. The run must end 0 with its 20 lines in order, each once; its reading is
  its largest lag.
- **Over 100 ms.** A facts run is four SSH connections and their scripts; a lag run is over 3 s (a second's quiet and
  2 s of lines, plus its start and end over SSH). So each run's `idle` is read.
- **Judging.** Each budget is one warm-up run, then five, each with `idleMark()` before and `idleSince(mark)` after
  and the one-minute load at its start and end, passed to `judgeLimit` from `scripts/benchmark.mjs` as `runs`,
  `idle` and `loads` with `fingerprint()`. PASS passes; FAIL or BLOCKED fails. INCONCLUSIVE fails at the assertion on
  the verdict when this machine is a fit reference Mac (asked of `judgeLimit` itself, with five zero runs, loads of 0
  and two cores idle each) and every run left at least one core idle; any other INCONCLUSIVE is a skip whose message
  starts `INCONCLUSIVE`.
- **Load pinned.** `pin.mjs` sets `os.loadavg` to twice this machine's core count and calls `syncBuiltinESMExports()`
  before `scripts/benchmark.mjs` is imported; the loads passed to the judge come from it. `os.cpus()` stays real, so a
  judge that decides by the load reads INCONCLUSIVE, and one that decides by `idle` doesn't.

## Wrong program

`twins/decides-by-load/lines.json` (line form) edits `judgeLimit` in `scripts/benchmark.mjs` to call a run loaded when
its load at start or end is at or above `cpus().length`, and to ignore `idle`. On a fit reference Mac both tests then
read INCONCLUSIVE with every run's `idle` at one core or more, and fail at `assert.equal(verdict.status, 'PASS', …)`.

## Run it

```sh
npm ci
npm run build --workspaces
node --test --test-concurrency=1 tests/acceptance/1942-redraft-4688/
```

On a reference Mac with its Lima VM `deep-ubuntu` running, with `flock` and a systemd user manager with lingering on
for your user there (as `benchmarks/hosts.mjs` needs). A `packages/hub/dist/hosts.js` missing or older than its source,
or a VM that can't be reached, fails each test with a message starting `BLOCKED:`. The folder takes about a minute.
On the VM each remote run works under its own random token: `~/.deepbuild/runs/<token>/` and the user unit
`deep-<token>`, which `Hosts.run` removes once it read the run's end. Nothing else is written there.

## Readings where the issue leaves a choice

- **"Compared with the merge base."** The issue gives two absolute limits, and that is what these tests judge. The
  comparison with the merge base is the budget window's (parallel proof 12a), by the `host-link` task in
  `benchmarks/tasks/`, which this folder doesn't change. These tests do not time the merge base: that clause is not
  tested here.
- **"In the local preflight."** Read by 12a's reading rule: the window's record meets it; this folder is the timed test
  that judges the two limits on a reference Mac.
- **"Streams with under 500 ms lag."** Judged on lines written after a quiet second, so the run's follower is attached
  and what is timed is streaming, not the start; the start's own time is the facts and run start over SSH, not lag.
- **A run's reading.** The slowest refresh of a facts run and the largest lag of a lag run, so the judge's five
  readings are each run's worst case, never an average.
