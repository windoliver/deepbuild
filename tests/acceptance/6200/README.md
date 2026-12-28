# Acceptance tests for #6200: the main watch's checkout keeps every superseded build

I drafted these tests blind from these sources:

- issue #6200, as given verbatim to this job: its measurements, the change and its four criteria
- `docs/technical-design.md`: Dogfooding, How we know version 0 works
- `docs/parallel-proof.md`: section 6 (the throttle table) and section 12b, Main is watched
- AGENTS.md
- the base commit `3c7d3b1d`, which has no implementation

At the base I also read `scripts/main-watch.mjs`, `scripts/lanes.mjs` (`runLanes`), `scripts/throttle.mjs`,
`scripts/lease`, `scripts/comment-ratchet.mjs`, `scripts/wait-ratchet.mjs`, and `tests/acceptance/1333/` (README,
helpers, watch and schedule tests, twins) for how a real tick is driven in a sandbox. The helpers here are written for
this suite, never imported from another one. Per AGENTS.md the implementing agent doesn't edit these tests; a dispute
goes to a blind redraft by this job.

## How to run

```sh
node --test 'tests/acceptance/6200/*.test.mjs'
```

There are 4 tests in 2 files, offline. They need git, a `du` that reads apparent sizes (GNU `--apparent-size` or BSD
`-A`), `/proc` or `lsof`, a file system with sparse files (ext4, APFS and the like), and Node 22 or later, and no
`npm ci`. The first draft took about 10 s on the Mac, both files in parallel; this redraft hasn't been run here
(BASE-FAILURE.txt). The fixture's files are sparse, so a scene writes next to nothing to disk.

The first draft filled `target/` with APFS clones (`cp -c`), which failed at setup on the Linux host the main watch runs
on (ext4 has no clones). This redraft is the same suite with that one surface changed (The surface, below).

They run real components: the real job (`node scripts/main-watch.mjs tick`, run as the scheduler runs it, in a clone of
the watched repository), this checkout's real `lanes.mjs` (`runLanes`, the throttle and lease wrapping, the evidence
records), the real `throttle.mjs` and `scripts/lease`, and real git.

Stand-ins, first on `PATH`, at boundaries the repo doesn't own: **`deep`** records `deep lease -- …` and runs the
command (any other call exits 1); **`gh`, `claude`, `codex`, `cargo`, `rustc` and `npm`** record their call and exit 1.
No fixture lane runs any of them; `cargo` is there so no real cargo can start, and the sandbox checks that
`command -v cargo` resolves to the stand-in before anything runs. **`du`** runs the system's own `du` with its
apparent-size flag added, so it measures the real folder by its files' sizes, not by their blocks on disk (The surface).

**Every file points `HOME`, `TMPDIR` and `XDG_*` at a temporary folder**, so the throttle table, the lane records, the
job's state and the checkout it keeps, with its `target/`, all live in the sandbox, never under the real
`~/.deepbuild`. The sandbox unsets `CARGO_*` (so `CARGO_INCREMENTAL` and `CARGO_TARGET_DIR` among them), `RUSTC*`,
`DEEP_*`, `CLAUDE*`, `ANTHROPIC_*`, `OPENAI_*`, `CODEX_*`, `GH_*`, `GITHUB_*`, `NODE_OPTIONS` and `NODE_TEST_CONTEXT`.
Each process a test starts gets its own process group, which the suite stops by its PID. Nothing is killed by name or
port.

## The fixture

`watched()` builds a bare `origin.git`, a clone `work` the tests land in, and a clone `mac` the job runs in. Main's
first commit holds `scripts/lanes.mjs`, `scripts/note-lane.mjs`, an empty `scripts/known-failures.json`, a README and a
`.gitignore` naming `target/`, as this repository's own does, so the job's `git clean` leaves build output alone.

The fixture's `scripts/lanes.mjs` re-exports this checkout's `lanes.mjs` whole and replaces only `checks`: `unit`,
`lint` and `typecheck` each run `node scripts/note-lane.mjs <lane>` (the job never runs `typecheck`). That command
appends one line to `$T6200_NOTES`: its lane, its folder (the checkout the job keeps), `CARGO_INCREMENTAL` as the command
got it (or unset), and every file under `<its folder>/target/` as it starts. So the notes show what each lane's
command really saw when it started, through `runLanes`, the throttle and the lease.

## The scenes

Each file plays one scene on a fresh sandbox, read by its two tests:

1. A first tick on a repository never run, which is due. Its lanes' notes name the checkout the job keeps.
2. The test fills that checkout's `target/` (below), and, in `clear.test.mjs`, starts a process of its own that opens
   one file under it and holds it open until the scene is over.
3. Five landings (plain commits on origin's main), so the next tick is due.
4. A second tick. Its lanes' notes, its output and `target/` after it are read.

| File | `target/` before the second tick | Tests |
|---|---|---|
| `clear.test.mjs` | 404 pieces of 256 MiB plus 4 small files, and one held open: 108.4 GB (101 GiB) | `#6200.03143836`, `#6200.63c523e9` |
| `keep.test.mjs` | 360 pieces of 256 MiB plus 5 small files: 96.6 GB (90 GiB) | `#6200.07329ab0`, `#6200.361c95ae` |

The files sit where cargo puts them: `debug/deps/lib<crate>-<hash>.rlib`, `debug/incremental/<crate>-<hash>/s-…/`,
`release/`, `acceptance-1/`, `.rustc_info.json`, `CACHEDIR.TAG`. The held file is
`debug/deps/libheld-0123456789abcdef.rmeta`; the test checks that it really is open, by `/proc/<holder>/fd` where there is one, else by `lsof -p <holder>`.

## The surface (my choice where the issue leaves it open)

- **Reaching 100 GB without 100 GB: sparse files, measured by apparent size.** The issue names no way to reach the
  threshold, and the job is a script that measures a folder; the issue's own measurement is `du`'s. No test may write
  100 GB on a shared host, and the host the job runs on (Linux, ext4) has no clones, so the only folder that is over
  100 GB there without the disk is one of sparse files: each piece is a 256 MiB file truncated to size, holding no
  blocks. Their apparent size is real (`stat`, `ls`, `du --apparent-size`), their allocated blocks are near zero.
  So the sandbox's `du` is a stand-in that runs the system's `du` with its apparent-size flag (GNU
  `--apparent-size`, BSD `-A`, whichever the system's `du` takes), and a job that measures with `du` or by adding up
  its files' `stat` sizes reads the folder's true file sizes, as it would on the host where the folder's blocks are
  real. A job that counts allocated blocks itself (`st_blocks`) reads near zero and fails: that's the cost of this
  surface, stated here. Each scene checks its own folder both ways before the tick (through the sandbox's `du` and by
  summing `stat` sizes): over 100 GB both ways (and over 100 GiB) in `clear`, at or under 100 GB both ways (and over
  90 GB, so a threshold well below 100 GB is caught) in `keep`. The folder is in GB 10^9 or GiB 2^30 on the same side
  of the line.
- **"Starts its lanes with the old build output gone".** Read from what each lane's command saw as it started: none of
  the files the test put under `target/` (but the held one) is there for the unit or the lint lane, nor after the tick.
  A job that clears after its lanes, or in a later tick, fails.
- **"Says what it cleared".** A line of the tick's standard output names `target` and the size it found, as a number of
  100 or more followed by `GB`, `GiB` or `G` (for example `CLEARED main-watch: the checkout's target/ held 108.4 GB,
  over 100 GB: …`). The issue's own account of the folder is its size in GB, so that's the wording asked for. The rest
  of the line is free.
- **"A file a process has open".** A process of the test's own opens the file read-only and keeps running through the
  tick. The tick must leave that file at its path with its content, and both lanes must see it there. Its test also
  requires that the tick cleared the rest before its lanes: the criterion is about "that tick", the one that clears. How
  the job finds open files (`lsof`, `fuser`, …) is its own.
- **"Leaves its build output in place".** Every file the test put under `target/` is there when each lane starts and
  after the tick.
- **`CARGO_INCREMENTAL=0`.** With the variable unset in the tick's environment, every lane command of both due ticks (the
  first and the second) got `CARGO_INCREMENTAL` set to `0`. The issue says the lanes run with it; this reads that as
  every command of the unit and lint lanes, not only those named `cargo`, since a lane's script or test may start cargo
  itself.
- **Not tested:** the 6-hour schedule; a tick that isn't due (it runs no lane, so it clears nothing either way); open
  directories or files held by a process that has since exited; the real repository's lanes or a real cargo build.

## Criteria to tests

| Criterion | Test (file) | What it requires |
|---|---|---|
| `#6200.03143836` A due tick that finds its checkout's `target/` over 100 GB starts its lanes with the old build output gone, and says what it cleared | `clear.test.mjs` | The due tick ran unit and lint once each; neither lane started with any old file under `target/` (but the held one), none is left after; a line names `target` and a size of 100 GB or more |
| `#6200.63c523e9` That tick leaves a file under `target/` that a running process has open | `clear.test.mjs` | That tick cleared the rest before its lanes; the holder still ran; both lanes started with the held file; after the tick it is there with its content |
| `#6200.07329ab0` A due tick that finds `target/` at or under 100 GB leaves its build output in place | `keep.test.mjs` | At 96.6 GB the due tick ran unit and lint once each; every file under `target/` was there as each started, and is after |
| `#6200.361c95ae` The lanes' commands run with `CARGO_INCREMENTAL=0`, whatever the tick's own environment leaves unset | `keep.test.mjs` | The tick's environment has no `CARGO_INCREMENTAL`; each of the four lane commands of the two due ticks got `0` |

## Twins

The base never clears, so `#6200.07329ab0` passes there, and `clear.test.mjs`'s tests fail there only because nothing
is cleared. `twins.json` names the planted wrong programs, under the tag of the test each breaks. Each is kept in the
line form (`tests/acceptance/1832/README.md`, The line form): one `twins/<name>/lines.json` holding its wrong lines
for `scripts/main-watch.mjs`, written against that file at the implementing branch's head `82ede144e9`, which passes
all 4 tests. Each `find` matches at exactly one place there. The faults are the ones this job first planted as whole
copies of its own throwaway implementation (not kept).

| Tag | Twin | The planted fault (its lines) | Fails with |
|---|---|---|---|
| `#6200.07329ab0` | `clears-always` | It clears `target/` whatever its size (removes `if (used <= TARGET_LIMIT) return;`) | `the unit lane started with 365 of the 365 build files gone from a target/ of 96.6 GB` |
| `#6200.63c523e9` | `clears-open` | It clears every file, open or not (`const open = new Set(lsof…)` becomes `const open = new Set();`) | `the unit lane started without debug/deps/libheld-0123456789abcdef.rmeta, which a running process had open` |
| `#6200.03143836` | `silent` | It clears, and says nothing (removes the line that says `CLEARED main-watch: …`) | `no line of the tick's output names target/ and the size it cleared (100 GB or more)` |
| `#6200.03143836` | `after-lanes` | It clears once its lanes ran (`trimTarget();` moves after `runAt(head, …)`) | `the unit lane started with 408 of the 408 old build files still under target/ (108.4 GB)` |

To run one: copy this checkout's `scripts/` and this suite into a scratch tree, replace each `find` run of lines in
the named file with its `wrong` lines, and run the suite. `BASE-FAILURE.txt`
holds the base's run.

## Files

- `helpers.mjs`: the sandbox and stand-ins, launching and stopping by process group, the watched repository and its
  landings, the fixture lane, filling `target/` with sparse files, the apparent-size `du`, the holder, and the scene.
- `clear.test.mjs`: the over-100 GB scene, `#6200.03143836` and `#6200.63c523e9`.
- `keep.test.mjs`: the under-100 GB scene, `#6200.07329ab0` and `#6200.361c95ae`.
- `twins.json`, `twins/<name>/lines.json`: the planted wrong programs, as lines.
- `BASE-FAILURE.txt`: the run on the base.

No fixture holds a secret or personal data.
