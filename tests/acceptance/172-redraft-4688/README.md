# #172's timing criteria, redrafted blind under #4609's rule (#4688)

Blind acceptance tests for two criteria of #172 (the web player core), written so that every timed limit is judged by
`judgeLimit` in `scripts/benchmark.mjs` as #4609 left it: a run counts as loaded by `idle`, the cores the machine left
idle over that run, never by the one-minute load.

| ID | Criterion (short) | File | Tests |
|---|---|---|---|
| `#172.1e1f958d` | the player under 12 MB compressed without fonts and assets; the lab's first frame under 3 s in Chrome; the lab stepped and drawn at 60 fps at 1080p | `budgets.test.mjs` | 2 |
| `#172.811cf803` | a piece with a 2,048 px PNG and 64 thumbnails reaches `ready` with each image decoded once within the 3 s budget; a bundle whose level doesn't match its hash doesn't start, naming it | `images.test.mjs` | 1 |

Each test's name starts with its ID. Every test is a top-level `node:test` test with no subtests.

## What was read

- The issue #172 and #4609's body, as saved for this job, and the criteria file.
- `AGENTS.md`, `GLOSSARY.md`; `docs/technical-design.md`, How we know version 0 works (Dogfooding, Wrong programs,
  Failing on an assertion, Criteria to tests); `docs/parallel-proof.md` section 12a.
- `scripts/benchmark.mjs`: `judgeLimit`, `fingerprint`, `references`, `idleMark()`, `idleSince(mark)`, `measureOnce`.
  `scripts/loads-lint.mjs` (a call gives `loads` and `idle`), `scripts/lanes.mjs` (lane files, `timed`).
- `tests/acceptance/1832/README.md` (the line form of a twin) and the `twins.json` of other suites.
- For surfaces only: `crates/deep-player/README.md`, `crates/deep-player/web/element.js` (the element's `ready`,
  `currentTime`, `probe()` with `frames`, `first_frame_ms` and `decoded`, its notices, its WebGPU gate),
  `crates/deep-player/src/page.rs` (`decoded()`, `levels()`), `crates/deep-show/src/export/web.rs` (the bundle, its
  index page, manifest and import map, the receipt and its file marks, the levels it carries), `benchmarks/web.mjs` and
  `benchmarks/tasks/0149-web-export.json` (the perf lane's player size), `benchmarks/physics-labs.mjs` (a world's
  shape), and, for conventions, the helpers of `tests/acceptance/169`, `533`, `1040`, `1042`, `1486`, `1490` and
  `docs/evidence/172/shoot.test.mjs`. Nothing is imported from another suite; what this folder needs is written here.

## Run them

Node 22 or later, Rust's pinned toolchain, Google Chrome at `/Applications/Google Chrome.app` (or `CHROME_BIN`), on a
reference Mac for a result. From the checkout's root, alone on the machine, one file at a time:

```sh
node --test --test-concurrency=1 tests/acceptance/172-redraft-4688/budgets.test.mjs
node --test --test-concurrency=1 tests/acceptance/172-redraft-4688/images.test.mjs
```

Each file builds `deep-show` with `cargo build --locked --bin deep-show --no-default-features --features full` (and
`budgets.test.mjs` also `deep-logic`, whose `check` gives the layout the lab's program is written against), copies the
binaries out of `target/`, exports its piece with `deep-show run`, serves the bundle from a `node:http` child process on
127.0.0.1 and plays it in headless Chrome with WebGPU on, driven over the DevTools protocol. Chrome runs in its own
process group and the server as a child; both are stopped by their PID. Temporary folders are removed.

## The judge, the load and the idle cores

- **The judge.** Every timed limit is `judgeLimit({ limit, runs, fingerprint, loads, idle })`, imported from
  `scripts/benchmark.mjs`: five runs after one warm-up run that isn't judged; `fingerprint` is `fingerprint()` read
  after the runs; `loads` one `{ start, end }` per run; `idle` one `idleSince(idleMark())` reading per run, taken in the
  test's process around the whole run.
- **The load is planted.** `helpers.mjs`, first thing, replaces `os.loadavg` with a stand-in that answers
  `4 × cores + 8` for all three averages and calls `module.syncBuiltinESMExports()`, so this process and
  `scripts/benchmark.mjs` (imported after it) read that load. `os.cpus()` is left alone: the cores' ticks, and so
  `idle`, stay real. Each run's `loads` is that planted load at its start and end. The machine's own load is still read
  (through the original function) and printed beside it, deciding nothing.
- **Outcomes.** PASS passes. FAIL fails at `assert.fail` with a message starting `FAIL`. BLOCKED throws (no Chrome, no
  DevTools port, a build that fails, a page sent to the fallback page because Chrome offers no WebGPU adapter, a judge
  that reads BLOCKED). Off a fit reference Mac (not one of `references` by model, chip and memory, not on mains, Low
  Power Mode on, thermal state not nominal, no macOS build) or with any run's `idle` under 1000 or unread, the test is
  skipped with a reason starting `INCONCLUSIVE`, after its untimed checks have run. On a fit reference Mac with every
  run's `idle` at 1000 or more, a judge that reads INCONCLUSIVE fails the test at `assert.fail`.
- **The proof.** Each run prints its reading, its wall time, its `idle`, the loads given to the judge and the machine's
  own load; then the judge's verdict and the fingerprint.

## Expected values (from the issue)

- The player, compressed with Brotli at quality 11 (Node's `zlib`, size hint the input's length): the bundle's player
  WebAssembly (the file the manifest's `player.wasm` names, inflated if the bundle stores it as gzip, checked against
  that SHA-256) plus its page glue (the file the index page's import map gives `deep-player-glue`), each compressed
  alone, summed: under 12,000,000 bytes. Fonts, the document, its assets, the element script and the logic program are
  left out ("without fonts and assets").
- The lab's first frame: `probe().first_frame_ms` under 3,000 ms, five runs, judged.
- The lab at 60 fps at 1080p: at most 1000 / 60 = 16.667 ms a frame, five runs, judged.
- The piece of pictures: `ready` within 3,000 ms, five runs, judged; on every load `probe().decoded` equals one count of
  1 for each of the piece's 65 pictures, keyed by the level the bundle carries for it (or by its source where it carries
  none), and nothing else. Its bundle with one level's bytes changed never becomes ready, and a notice names that
  level's file.

## Readings where the issue leaves a choice

- **The lab.** The issue's lab: a world, a logic item that keeps score and a readout. Here a 3D scene of 1920 × 1080
  (1080p), 10 s at 60 frames a second: the world `field` (Rapier 0.36.1, 60 Hz, 4 substeps) with a floor, a goal and a
  ball, kicked by the press `kick` on its recorded track at steps 30, 150, 270, 390 and 510 (600 steps); the logic item
  `scorer` counting the kicks into its f64 `score`, its program written as bytes here against the layout `deep-logic
  check` reports; the readout `speed`, an overlay text the world's output `pace` fills with the ball's speed (a driver that
  reads a logic output beside a world is refused at the base: the worlds are read before the logic is baked); and a
  camera that pans over the 10 s, so
  every step changes the frame.
- **One run of the first frame.** A fresh tab at 1920 × 1080 opened on the bundle's `index.html`, served over HTTP on
  loopback, until the player is ready; the reading is `probe().first_frame_ms`, the page's own clock from navigation
  start to the first frame the player drew. `idle` covers the tab's opening to its closing, which includes compiling a
  player of several MB, so no run is near the 100 ms floor; one that is reads null `idle` and skips INCONCLUSIVE.
- **One run of 60 fps at 1080p.** One pass of the lab's 600 steps in one ready tab at 1920 × 1080: from step 0, the
  test sets `currentTime` to each step's time in turn (seeking equals playing, so each set steps the world and the logic
  once and draws the frame) and waits for the next animation frame before the next step. The reading is the pass's time
  over its 600 steps, in ms a frame, against 16.667 ms. Chrome runs with `--disable-gpu-vsync` and
  `--disable-frame-rate-limit`, so the animation frame waits for the work, not the display. The pass must end at step
  600 having drawn 600 frames and not stopped. A pass lasts about 600 frames' time, seconds, far past 100 ms.
- **One run of the pictures.** A fresh tab at 1280 × 720 until ready; the reading is the time of the element's `ready`
  event on the page's clock from navigation start (a capture listener added before the page loads), since the
  criterion bounds `ready`. The piece: a 2D figure of 1280 × 720 with one 2,048 × 2,048 PNG drawn at 512 × 512 and 64
  distinct 256 × 256 PNGs drawn at 64 × 64, all in its first frame. "Decoded once" is read from `probe().decoded`.
- **A level that doesn't match its hash.** The first file the receipt marks `level`, one byte flipped in a copy of the
  bundle; "naming it" is a notice holding that file's path, which is its hash name.
- **"At the merged commit against its merge base", "in the scheduled budget window".** These tests judge the limits at
  the commit they run on; the scheduled budget window runs them at the merged commit. The comparison with the merge
  base is the perf lane's task `web-export` (`benchmarks/tasks/0149-web-export.json`), which these tests don't replace.
  Until a window has run them, the criterion stays open (`Part of #172`): a skip is never a pass.

## The twin

`twins/judge-reads-load/lines.json`, named for both IDs in `twins.json`, replaces the three lines of `judgeLimit` that
read `idle` (`if (!Array.isArray(idle) || …`, its `off.push(\`the cores weren't read …\`)` and the `else off.push(...idle.flatMap(…))`)
with a judge that reads INCONCLUSIVE when a run's one-minute load, at its start or end, is at or above `cpus().length`,
and never reads `idle`. Its `find` lines match once, at the base's lines 445 to 447; the twinned file parses. Under it,
the planted load makes every judged reading INCONCLUSIVE, so on a fit reference Mac with every run's `idle` at one core
or more each tagged test fails at its `assert.fail`. Off such a machine each test skips INCONCLUSIVE, so the before lane
needs a fit reference Mac.

## Lane

`lane.json` runs the folder alone (`timing: …`) and lists both files as timed. The implementing change adds what the
repository's lists need (`scripts/lanes.mjs` `redrafted` for the suites these replace, wait and comment ceilings for new
files) if its lints ask for it.

## Not determined here

Nothing was built or run. Read from the code, not proven: that the `full` feature set builds the export these need,
that `channels` with `interp: 'linear'` on a camera's position and an overlay readout a world's output names are accepted as
written, that a press entry of value 1 is a kick, that headless Chrome's animation frames aren't held to 60 Hz under the
two flags above (if they are, the frame readings sit at 16.7 ms and the judge reads INCONCLUSIVE, which fails the test
on a fit reference Mac), and that the export carries a level for each picture drawn below its size.
