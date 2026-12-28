# Acceptance tests for #4816: a GPU time is read on a frame the GPU can't fold away

Written first and blind, from issue #4816 (title, the probe's table, scope, the four acceptance criteria and the
proof line), the design sections it links (`docs/canvas-primitives.md#frame-budget`,
`docs/technical-design.md#numbers-version-0-has-to-hold`) and base commit `a7d2b6384`. No implementation existed, and
no other branch, worktree or pull request was read. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue: a frame a GPU time is read on states two numbers from its own pixels, the distinct colors it holds as the
  golden guard counts them, and the share of its pixels a pass of the fixture wrote; a timed frame under 32 colors or
  5% off the most common, or whose passes wrote under a share the fixture declares (drafted at 90% for a full-screen
  pass), reads INCONCLUSIVE naming which, never a PASS and never a coefficient; the coefficient bench refuses to write a
  term measured on such a frame, naming the pass; each budget class's fixture and the bench's scenes pass the guard.
- The design: Frame budget (five runs after warm-up, its verdicts) and Numbers version 0 has to hold (the reference
  Macs, a timing counting only on one of them).
- At the base, for surfaces only: `crates/deep-gpu-layer/src/budget.rs` (the `frame_budget` call, `stub_meter`,
  `stub_environment`, `is_reference`), `crates/deep-gpu/src/frame_budget.rs` (the verdict), `main.rs` (`Planted`,
  `--planted`), `golden.rs` (`blank`: 32 distinct RGBA colors, 5% of pixels off the modal color),
  `benchmarks/canvas.mjs` (`workloads.costs`, `sceneDoc`, `passTimes`, `liveCalls`, `PASS_BYTES`, `--write`,
  `planted()`), `crates/deep-canvas/costs.json`, `scripts/benchmark.mjs` (`fingerprint`, `references`), and for form
  `tests/acceptance/1899/` (its look fixture is copied into `fixtures/look.json`: tone map none at exposure scale 1,
  finish identity, no deband) and `tests/acceptance/4744/` (an orthographic camera at 100 px/m). Nothing is imported
  across folders.

The base already has the `frame_budget` call with its stubs, the golden's blank guard and the bench. No GPU time has
a guard, no reply states a frame's colors or written share, and the bench refuses no term.

## Run them

```sh
npm ci
node node_modules/vitest/vitest.mjs run tests/acceptance/4816 --configLoader runner --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4816/tsconfig.json
```

From the checkout's root on a Mac with Metal. Each file first runs
`sh scripts/lease cargo build --locked --bin deep-gpu --features test-meter` (with `CARGO_INCREMENTAL=0`,
`CARGO_PROFILE_DEV_DEBUG=0`, `CARGO_TARGET_DIR` unset so the binary lands in the checkout's `target/debug`, and
`/opt/homebrew/opt/rustup/bin` on PATH when it exists); a failed build fails each test, and a machine without cargo,
or a lease that gets no build grant in its wait, reads `BLOCKED:`. `ac1` and `ac2` copy the binary to a temporary folder; `ac4` leaves it where `benchmarks/canvas.mjs`
reads it. Off macOS each test fails with `INCONCLUSIVE:`; a `no_device` refusal (no adapter) fails with `BLOCKED:`.
Never a pass. Every test writes into its own temporary folder and deletes it. `lane.json` runs the folder alone: it
draws on the shared GPU and builds into the shared `target/`. `BASE-FAILURE.txt` is the run at the base.

## The surface under test

Every name below that the issue doesn't give is this job's choice; the implementer builds exactly these, or a dispute
goes to a blind redraft.

### The frame_budget call (`deep-gpu run`, real adapter)

The tests call #1899's `frame_budget` on the device (no `--backend noop`, since the guard reads the drawn frame's
pixels) with the stub meter giving every frame 1 ms of GPU and 0 ms of CPU, and the stub environment of a reference Mac
(Mac17,10, M5 Max, 64 GB, mains, nominal), so the time alone would PASS against the showpiece's 10 ms on any machine:

```json
{"call": "frame_budget", "look": look, "writer": "agent:alpha", "doc": path,
 "render": {"seconds": 1, "pixels": [320, 240]}, "warmup": 10,
 "written_share"?: 0.9,
 "stub_meter": {"frames": [{"from": 0, "gpu_ms": 1}]}, "stub_environment": Fingerprint}
```

- **How a fixture declares its written share**: the call's new key `written_share`, a fraction; absent, it is the
  issue's draft, 0.9 for a full-screen pass. `ac2` passes 0.9 explicitly; `ac1` omits it.
- **The reply's two numbers** go in a new top-level key, `guard`, beside `verdict` and `limits`:

```json
"guard": {"colors": n, "off_modal": fraction, "written": fraction, "written_share": fraction,
          "fails": ["colors" | "off_modal" | "written"]}
```

  `colors` is the timed frame's count of distinct RGBA colors, as `golden.rs`'s `blank` counts them; `off_modal` the
  share of its pixels off its most common color; `written` the share of its pixels a draw of the fixture's passes
  wrote, the clear or load of the target not counted; `written_share` the floor it is held to. `fails` names each
  number under its floor (`colors` < 32, `off_modal` < 0.05, `written` < `written_share`), in that order. When `fails`
  is not empty the reply's `verdict` is `INCONCLUSIVE` and the GPU limit's verdict is not `PASS`; when it is empty the
  verdict is the time's, as at the base. Every timed frame of these fixtures draws the same picture, so which timed
  frame the guard reads is the implementer's choice.

### The fixtures (written by `helpers.ts`)

Scene documents of the showpiece class at 320 × 240, an orthographic camera at 100 px/m, and `material@1` items with
`unlit: true`, so under the look each box shows its own base color:

- **One color** (`flatDoc`): one 100 × 100 m grey box over the whole frame. One color, every pixel written.
- **A tenth** (`columnsDoc(0.24)`): forty columns, 8 px wide, each its own color, 24 px tall across the full width:
  0.1 of the frame written; 41 colors with the background, 10% off the most common. Only `written` is under its floor.
- **The whole frame** (`columnsDoc(3)`): the same forty columns, tall enough to cover the frame. Every number over
  its floor.

### The bench (`benchmarks/canvas.mjs costs`)

- **How the bench is given a scene**: two new flags. `--passes-only` times scene3d's two passes alone, as
  `passTimes` does, and nothing else: no cargo build (the release build of `deep-show`), no operator costs, no effect
  passes. `--scene <path>` (with `--passes-only`) makes the scene document at `path` stand in for each of the bench's
  generated scenes (Small, Large and Many), its `size` set to each one's. The tests run the bench with
  `PATH=/usr/bin:/bin:/usr/sbin:/sbin`, so no cargo is on it.
- **The report**, the bench's last JSON line, as today, plus `refused: [{pass, scene, colors, off_modal, written,
  fails}]`, one entry per pass refused on a scene that fails the guard. In `--passes-only` mode `terms` holds only the
  terms this run measured: a refused pass has no entry in `terms`. With `--write`, what the file keeps for a refused
  pass is the implementer's choice; no test writes `crates/deep-canvas/costs.json`.
- The scene that fails is `flatDoc` (one color at every size); the passes timed on it are `scene3d.geometry` and
  `scene3d.output`, both of which are named in `refused` and absent from `terms`. With `--passes-only` alone, the
  shipped scenes (as the implementer leaves or replaces them) refuse nothing and both passes get a measured
  `ns_per_px`.

## Criteria to tests

| ID | Criterion | Tests |
|---|---|---|
| `#4816.45a7a30b` | A fixture whose timed frame is one color reads INCONCLUSIVE, naming the colors it held; a planted judge that reads the time alone answers PASS and fails this test | `ac1-flat-frame.test.ts`: the one-color fixture reads `INCONCLUSIVE`, GPU limit not `PASS`, `guard.colors` 1, `fails` naming `colors`; under `judges_time_alone` the same fixture answers `PASS` and the same check reports it |
| `#4816.1b231bc5` | A fixture that draws into a tenth of its frame reads INCONCLUSIVE, naming the share written; the same fixture over the whole frame reads its result | `ac2-written-share.test.ts`: the tenth reads `INCONCLUSIVE`, `guard.written` 0.1 ± 0.02 against `written_share` 0.9, `fails` exactly `["written"]`; the whole frame reads `PASS` (its 1 ms) with `fails` empty, `written` ≥ 0.9, `colors` ≥ 32, `off_modal` ≥ 0.05; under `counts_clear_as_written` the tenth's check reports it |
| `#4816.d46bb126` | On a reference Mac, one pass of ours timed over a flat frame and over a frame that passes the guard, five runs each; both readings on the issue | None. A reading the implementer takes on a reference Mac and posts on the issue; no test here |
| `#4816.97592023` | The coefficient bench, given a scene that fails the guard, writes no term for the pass and names it; its shipped scenes pass, or the table is on the issue with the scenes that replaced them | `ac4-bench.test.ts`: given the one-color scene, neither of scene3d's passes is in `terms` and each is named in `refused`; with the shipped scenes `refused` is empty and both passes have a measured term; under `writes_unguarded_terms` the first check reports it. The table of what each scene covered is the implementer's post on the issue |

`twins.json` maps each tested ID to its planted names.

## Planted programs (the implementer adds them)

- `deep-gpu run --planted judges_time_alone` (a `Planted` variant in `crates/deep-gpu-layer/src/main.rs`): the
  `frame_budget` verdict ignores the guard and reads the time alone, so the one-color fixture at 1 ms answers `PASS`.
- `deep-gpu run --planted counts_clear_as_written`: the guard's `written` counts every pixel of the target the run
  cleared or loaded as written, so the tenth fixture reads 1.0 written and its time's `PASS`.
- `node benchmarks/canvas.mjs costs … --planted writes_unguarded_terms` (the bench's existing `planted()`): the bench
  writes every pass's measured term whatever the guard reads and refuses none.

## What the implementer adds outside this folder

The `guard` key and `written_share` on `frame_budget`; the two planted names in `Planted`; `--passes-only`, `--scene`,
`refused` and `writes_unguarded_terms` in `benchmarks/canvas.mjs`; this folder in the lanes' `alone` reach as
`lane.json` says (no edit to `scripts/lanes-lists.mjs` from here); and the issue's readings for criterion 3 and, if
any shipped scene is replaced, criterion 4's table.

Not tested, because no test of ours can reach it in its budget: each budget class's fixture
(`benchmarks/canvas/<class>.json`) with its two numbers (scope and proof line, not a criterion), the readings on a
reference Mac, and `--write`.
