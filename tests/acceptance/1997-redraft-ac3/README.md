# #1997 AC3, blind redraft: the edge-case table's results hash the same on arm64, x86_64 and wasm32

Written blind from issue #1997 (title and body), its design sections (Rules every primitive follows; Numbers version 0
has to hold), its oracle file (`doneright/oracles/issues/1997.md`: no upstream test for this criterion), `AGENTS.md` and
base commit `762da65bf7690ca812552d3afe1219e0762e31c4`. No other worktree, branch, PR or diff was read. Never edit a file
here; a dispute goes to this job's blind redraft.

## The criterion

> The table's results hash the same on arm64, x86_64 and wasm32. A planted decode through the platform's power in a
> scene source is refused by the canvas lint, naming the file and line, and the lint's findings for these crates are
> zero or each is listed in `scripts/known-failures.json` with an issue

ID `#1997.8a4b28f2`. This redraft covers only the first sentence. The planted-lint part and the lint-findings part are
not redrafted here: no test in this folder proves them, and they stay open.

## Files

| File | What it is |
|---|---|
| `three-architectures.test.mjs` | The one test: `#1997.8a4b28f2 the edge-case table's results hash the same on arm64, x86_64 and wasm32` |
| `lib.mjs` | Builds the table for each target under the throttle, runs it, hashes its results, names the first differing row |
| `table/` | The table: a small Rust crate outside the workspace (empty `[workspace]`), a binary and a `cdylib` of one source |
| `twins.json`, `twins/sky-platform-power/lines.json` | The planted wrong program |
| `lane.json` | Runs alone, slow |
| `BASE-FAILURE.txt` | The test's run on the base |

Run from the checkout root, Node 24, rustup's cargo on `PATH` with the `aarch64-apple-darwin`, `x86_64-apple-darwin` and
`wasm32-unknown-unknown` targets of the pinned toolchain, on an Apple silicon Mac with Rosetta 2:

```
node --test tests/acceptance/1997-redraft-ac3/three-architectures.test.mjs
```

Each build runs as `node scripts/throttle.mjs build --wait 60 -- cargo build --release ...` into
`target/acceptance-1997-redraft-ac3`, with `CARGO_INCREMENTAL=0`, `CARGO_PROFILE_DEV_DEBUG=0` and the caller's
`*RUSTFLAGS` cleared, so the checkout's `.cargo/config.toml` alone sets the flags. A build that gets no grant fails the
test as `INCONCLUSIVE`; one that fails to build or run fails it as `BLOCKED`. Neither is a pass.

## The surface

The table calls the crates' own public functions, the smallest real surface that reaches each definition:

| Definition | Reached through | Rows |
|---|---|---|
| `deep-canvas.color.decode`, `.encode` | `deep_canvas::color::{srgb_decode, srgb_encode}` | 256 codes, 0.04045, encode(decode(c)) and × 255 |
| `deep-canvas-marks.finish.decode`, `.encode` | `deep_canvas_marks::finish::{srgb_decode, srgb_encode}` | the same |
| `deep-canvas-scene3d.light.base_color` | `deep_canvas_scene3d::light::material`, a `material@1` whose `base_color` is a look role set to (c, c, c) | 256 codes |
| `deep-canvas-scene3d.sky.top` | `deep_canvas_scene3d::sky::parse`, `top: "#cccccc"` | 256 codes |
| `deep-canvas-scene3d.geom.unit` | `deep_canvas_scene3d::geom::unit` | zero, (3, 4, 0), (1e-300, 0, 0), straight down, (1, 2, 3) |
| `deep-canvas.camera.screen_basis` | `deep_canvas::camera::screen_basis`, which holds the camera's private normalize | the same five |
| `deep-canvas-motion.quat.normalized` | `deep_canvas_motion::quat::normalized` | zero, (1, 2, 3, 4), (1e-300, 0, 0, 0) |
| `deep-canvas-motion.quat.slerp` | `deep_canvas_motion::quat::slerp` | q to −q at 0, 0.25, 0.5, 1; identity to 179° about +Y at 0 to 1 by 0.25, with its length |

Definitions the issue names that are not reached: `deep-codecs` `maps.rs` (`to_linear`, `from_linear`),
`deep-gpu-layer` `golden.rs` and `view3d/parse.rs`, and `deep-scene3d-render` `shadow.rs`'s normalize. Each is private
at the base and only reachable through crates that link wgpu, Metal or Basis Universal's C++, which do not build as a
plain wasm32 module with no imports. The criterion says the table's results hash the same, not that every definition is
in it; criterion 2 decides what the table must hold. If the change gives those functions a public entry, or folds them
into the core's, the table here does not see it: that is a dispute for this job's redraft, not an edit.

## Readings chosen

- **What the hash covers.** The table's results only: one line a row, `definition<TAB>row<TAB>values`, each value an
  f64 written as the 16 hex digits of its bits, so equal hashes mean bit-equal results. Not the head line (which names
  the architecture), timings or paths. The hash is SHA-256 over the rows joined by newlines.
- **NaN.** A NaN's sign and payload are the hardware's: `0.0 / 0.0` reads `7ff8000000000000` on arm64 and
  `fff8000000000000` on x86_64 at this base (measured here with a two-line program). So a NaN is written `nan`, and
  ±infinity `+inf` and `-inf`, never as bits. The hash then says whether each row is non-finite on every machine, not
  which NaN the processor made. A row of the program is not meant to be non-finite; criterion 2's tests judge that.
- **Three architectures on one Mac.** arm64 is the native `aarch64-apple-darwin` build; x86_64 is the
  `x86_64-apple-darwin` build run under Rosetta 2 (`arch -x86_64`), the other architecture for CPU math as the design
  allows an emulated x86_64 run to be; wasm32 is the `wasm32-unknown-unknown` module run in Node's WebAssembly engine
  with no imports, as `scripts/physics-wasm32.mjs` runs its module. Each run's head line names the architecture it ran
  on, and the test checks it.
- **Guards against an empty pass.** The test fails as `BLOCKED` when a run prints fewer rows than it says, when any
  definition above has no row, or when the surface refused a row (a refused row hashes the same everywhere and would
  prove nothing).

## The planted wrong program

`sky-platform-power` replaces the sky's `srgb_decode`, which calls the core's pinned decode at the base, with a decode
through the platform's `powf`. Rust's `f64::powf` is the target's own `pow`: Apple's libm on arm64 and x86_64, and on
wasm32 the compiler's bundled one, a libm port, which matches the core's pinned power there. A two-line program at
this base gave different `((v + 0.055) / 1.055).powf(2.4)` bits on arm64 and wasm32 for 34 of the 256 codes (the
first at code 17), and the same bits on arm64 and x86_64. Run with the twin laid, the test fails on
`deep-canvas-scene3d.sky.top code 17` (arm64 `3f76f5addb50c915`, wasm32 `3f76f5addb50c914`); see `BASE-FAILURE.txt`.
What it does not catch: a platform power whose bits agree on all three targets for these inputs.

## Dependencies the probe crate needs

`table/Cargo.toml`, outside the workspace, needs these entries under its manifest path in `scripts/repo-rules.json`'s
`deps` section (the work adds them):

| Dependency | Spec | Why |
|---|---|---|
| `deep-canvas` | `* path=../../../../crates/deep-canvas` | the core's color, camera and ops, from the checkout's own copy |
| `deep-canvas-marks` | `* path=../../../../crates/deep-canvas-marks` | `finish::{srgb_decode, srgb_encode}` |
| `deep-canvas-motion` | `* path=../../../../crates/deep-canvas-motion` | `quat::{normalized, slerp}` |
| `deep-canvas-scene3d` | `* path=../../../../crates/deep-canvas-scene3d` | `light::material`, `sky::parse`, `geom::unit`, `look::Look3` |
| `serde_json` | `^1` | the surfaces take `serde_json::Value`; already in the tree |

`lib.mjs` lays a copy of `table/` at `target/acceptance-1997-redraft-ac3/table`, its paths rewritten to reach the
crates from there, with the checkout's `Cargo.lock` as its first lockfile, and builds the copy, so nothing here is
rewritten by a build.
