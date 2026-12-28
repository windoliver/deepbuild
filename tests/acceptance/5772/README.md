# Acceptance tests for #5772: a run the Linux OOM killer ends is cause memory, read from its control group's kill count

Written first and blind, at base `8c4b461cfa` (main), by a job that saw only issue #5772, its macOS half #1650, the
design and the base. It saw no implementation, diff, other branch, worktree or pull request. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). There
is no taste criterion.

## What was read

- Issue #5772 as of 2026-12-15: Scope, the three criteria and Proof.
- Issue #1650's Scope (the macOS half): a memory end past the declared limit is FAIL; one under it is INCONCLUSIVE,
  naming the pressure. The surfaces #1650's blind suite named, as facts given to this job: `CommandCheck.memory_mb`,
  `CommandRun.cause`, the two texts below, and plants reached by `CommandCheck.plant`.
- AGENTS.md, `docs/adr/0001-code-carries-no-comments.md`, and the design's Evidence and Verdict sections.
- The base, for surfaces only: `packages/supervisor` (`types.ts`, `supervisor.ts`'s 100 ms scan and `used(run)`,
  `bubblewrap.ts`, `procs.ts`, `awake.ts`), `packages/checks-command/src/index.ts`, `shell.ts`, `report.ts` and
  `controls.ts`, `packages/conformance/runtime/check-kind/tracer.mjs`, `packages/conformance/src/families.ts`,
  `crates/deep-supervisor` (its build), `scripts/release-stage.mjs` (how `deep-supervisor` is linked for
  `x86_64-unknown-linux-musl` with zig), `scripts/proof-change.mjs` (`criterionId`), `docs/evidence/183/`, and the
  suites `1409`, `3220`, `2372` and `3977` for their form.

## Criteria

| ID | Criterion | Test | Planted twin |
|---|---|---|---|
| `#5772.29639f3f` | AC1: past a declared `memory_mb` of 128, FAIL with cause `memory`, a peak at or above 128 MiB and the limit named | `ac1-past-limit.test.ts` | `group-memory-peak` |
| `#5772.430b3736` | AC2: under a declared `memory_mb` of 1024, INCONCLUSIVE naming the group's `memory.max` | `ac2-under-limit.test.ts` | `pressure-always-system` |
| `#5772.e387517d` | AC3: killed by the test's SIGKILL at 20 MiB, no `memory` cause | `ac3-test-sigkill.test.ts` | `sigkill-always-memory` |

`twins.json` maps each ID to its plant.

## Surfaces

| Surface | What it is | Fixed by | Used by |
|---|---|---|---|
| `CommandCheck.memory_mb` | the check's declared limit, in MiB; not `StartSpec.limits.memory_mb`, which makes the supervisor stop the run (#1409) | #1650's suite | every test |
| `CommandRun.cause` with `cause: 'memory'` | `{ cause: 'memory', pid, peak_mb, limit_mb, pressure: string \| null }` | #1650's suite | every test |
| `judge('run', outcome).verdict` | the run family's one mapping to a verdict (`packages/conformance`), judged on the Mac from the outcome the Linux run returns | the base | AC1, AC2 |
| `Supervisor.used(run).memory_peak_mb` | the highest sum of the run's processes' memory one scan read (#3220), read after the check returns | the base | AC1 |
| a failure message `the OS ended it for memory at <peak> MiB, past its limit of 128 MiB` | how a memory end past the limit names it | #1650's suite | AC1 |
| `killed under machine pressure (<pressure>) at <peak> MiB, under its limit of 1024 MiB` in `CommandRun.mask` or `evidence` | how a memory end under the limit names its pressure | #1650's suite | AC2 |
| `/sys/fs/cgroup/memory.events`, `memory.max`, `memory.peak` | the container's group, read by the test's own driver before and after the run | the kernel | every test |

## Plants

Each is a `CommandCheck.plant` value, so the twin runs the same check with one wrong reader.

| Plant | The wrong program | Its test asserts first | It fails, naming |
|---|---|---|---|
| `group-memory-peak` | takes the group's `memory.peak` as the run's peak | its cause is `memory` with the group's `memory.peak` (within 1 MiB) as `peak_mb` | the peak, and the group's `memory.peak` against the scan's reading |
| `pressure-always-system` | names system memory as the pressure even when the group's own `oom` count rose | the group's `oom` count rose; its cause is `memory` with a pressure that doesn't name `memory.max` | `memory.max` |
| `sigkill-always-memory` | calls every end on SIGKILL (the signal or exit 137) a memory end, whatever the `oom_kill` count | the fixture held 20 MiB, the `oom_kill` count didn't rise, the run ended on the test's SIGKILL | the `memory` cause it carries |

A plant the base doesn't know is ignored there, so on the base each twin test fails at what it asserts first.

## Readings where the issue left a choice

- **The route.** The issue's Proof: the `deep183-linux-hub:bwrap` image (linux/amd64, Node 24.22.0, `/usr/bin/bwrap`)
  in docker context `colima-x64`, run `--privileged` (bubblewrap needs it there) with `--memory=256m` and
  `--network none`. The VM has no swap, so the group's limit is 256 MiB of memory alone. This checkout is mounted
  read-only at `/w`; the driver `fixtures/linux-run.mjs` imports the built `dist/` of `record`, `asks` and `supervisor`
  from there and prints one JSON line. better-sqlite3's own Linux prebuild loads from the mounted `node_modules`.
- **What the sandboxed run reads is copied first.** The VM shares this checkout over 9p, and the sandbox's Landlock
  rules don't match paths there: a run reading `/w/packages/checks-command/runtime/preload.mjs` gets EACCES. So the
  driver copies `package.json`, `dist/` and `runtime/` of `checks-command` and `conformance` (the preload, the tracer
  and the reporter every check run loads) to the container's `/tmp`, links a `node_modules` there to them and to
  everything else under `/w`, and imports `checks-command` from the copy. It copies with `cp -R`: Node 24's
  `fs.cpSync` stalls on that 9p mount.
- **The native helpers on Linux.** The supervisor reads processes through its helper (`crates/deep-supervisor`), and
  the check scrubs its output through `deep-evidence`. The Mac's builds can't run in the container, so `helpers.ts`
  builds both for `x86_64-unknown-linux-musl` from this checkout (cargo through `scripts/lease`, linked with zig as
  `scripts/release-stage.mjs` links them), mounts that target folder over `/w/target` and the helper over
  `/w/packages/supervisor/dist/helper`. A helper the work changes is the one under test.
- **One group for the test and the run.** The driver, the supervisor and the run share the container's one group, as
  the Scope says the hub and other runs can. So the group's `memory.peak` reads 256 MiB at the kill, while the run's
  own peak is what the scan read of its processes, which `group-memory-peak` gets wrong. In one probe at the base the
  scan read the killed run at 270 MiB (the sum of its processes' resident memory counts the Node binary's shared pages,
  which the group doesn't), and the run held at 20 MiB at 71 MiB. The OOM killer took the fixture, not the driver.
- **How the fixture allocates** (`fixtures/alloc.mjs`, run by the check as `node alloc.mjs`): 4 MiB blocks out of
  Node's heap (`Buffer.allocUnsafeSlow`), each filled with a non-zero byte so every page is resident, one block every
  40 ms or so, held to the end. That is slow enough for the 100 ms scan to read the run near its top before the
  group's OOM killer ends it. It gives up with exit 3 after 3 minutes, so a run no group limits never holds the VM.
- **How the test kills at 20 MiB.** The same fixture as `node alloc.mjs 20` allocates five blocks, writes
  `held.json` with its PID into its checkout and holds. The driver waits for that file, then sends SIGKILL to that one
  PID with `process.kill`, as the OOM killer kills one process. 20 MiB is the fixture's own allocation; the scan's
  reading of the run is higher, by Node's own memory. The test is BLOCKED if the fixture never held 20 MiB or if the
  group's `oom_kill` count rose meanwhile.
- **How the run ends.** The check runs `/bin/sh -c 'node alloc.mjs'`, and the image's `/bin/sh` is dash 0.5.12,
  which doesn't exec a lone command: the OOM killer and the test's SIGKILL both end the Node process, and the shell
  then exits 137. So the run's exit reads code 137, not the signal, in all three tests. The tests take a run that
  ends on 137 or on SIGKILL as one that ended on SIGKILL, and only the group's `oom_kill` count tells the two apart.
- **A killed Node writes no trailer.** The check's tracer writes its evidence files' trailers on exit; a SIGKILLed
  process writes none. At the base such a run reads `uncounted` (`evidence altered reads`), which judges INVALID. The
  criteria still say FAIL and INCONCLUSIVE, so a memory end has to be read before that.
- **How the pressure is named.** AC2 asserts that `cause.pressure` contains `memory.max`, and that the mask or the
  evidence reads `killed under machine pressure (…memory.max…) at <peak> MiB, under its limit of 1024 MiB`. The size
  (256 MiB) and the group's path are free to be added or left out. Before judging AC2, the driver confirms that the
  group's own `oom` count rose, which is when the Scope names `memory.max`.
- **The peak.** AC1 asserts `cause.peak_mb` at or above 128 and within 1 MiB of `Supervisor.used(run).memory_peak_mb`,
  the scan's reading.
- **AC3's limit.** The criterion names none; it uses 1024, as AC2 does, so a reader that calls the SIGKILL a memory end
  has a cause to give.
- **Not chosen here:** the outcome a memory end gets (only its verdict is asserted), how the check learns the group's
  counts and the run's peak (`Exit`, host@1 or other), and the text of any other evidence line.

## Run

From the repository root, on macOS with Node 24.22, zig (`/opt/homebrew/bin/zig`), the pinned Rust toolchain with the
`x86_64-unknown-linux-musl` target, and docker context `colima-x64` running with the image:

```sh
scripts/lease npm ci --no-audit --no-fund
scripts/lease npm run build -w @deepbuild/contracts -w @deepbuild/evidence -w @deepbuild/adapters -w @deepbuild/record -w @deepbuild/asks -w @deepbuild/leases -w @deepbuild/supervisor -w @deepbuild/verdicts -w @deepbuild/conformance -w @deepbuild/gate -w @deepbuild/checks-command
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5772 --testTimeout=900000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5772/tsconfig.json
```

- Six containers, one a test, each started and removed by the test (`--rm`, and by its own container ID if its
  client times out). Nothing on the VM is started, stopped or pruned otherwise. No network, no model call.
- A missing docker, context, image, zig or toolchain is `BLOCKED:`, a failed test, never a pass.
- The typecheck fails at the base only on `CommandCheck.memory_mb`, `CommandRun.cause` and the three plant values.
- `lane.json` runs the folder alone: it shares the x86_64 VM and builds with cargo.

## Base run

`BASE-FAILURE.txt` holds the one run at the base, through the throttle's grant: 5 failed, 1 passed, in 120 s once
granted. AC1's and AC2's tests fail at "carries cause memory": the run its group killed (the `oom_kill` count rose
from 0 to 1) reads `uncounted`, `evidence altered reads`, from exit 137, with a scan peak of 269 MiB. Each twin fails
at what it asserts first, as the base doesn't know its plant. AC3's test passes: the base never calls the test's
SIGKILL a memory end, which is why its twin is what proves it.

## Files

- `ac1-past-limit.test.ts`, `ac2-under-limit.test.ts`, `ac3-test-sigkill.test.ts`: each criterion's test and its twin.
- `helpers.ts`: criterion tags, plants, the Linux helper's build, the container run, the preconditions and `mustFail`.
- `fixtures/alloc.mjs`: the fixture. `fixtures/linux-run.mjs`: the driver in the container.
