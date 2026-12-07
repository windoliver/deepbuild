# 0035: The physics build calls no platform math

Status: accepted (#2434).

## The decision

`deep-physics` computes every trigonometric, exponential, logarithm and power function with the pinned libm, on the Mac, on Linux x86_64 and in wasm32. Each call is sent there where it is made, and one reading holds the whole binary to it.

- **The decomposition that gives a body its principal moments and frame is a carried patch on glamx.** `vendor/glamx/src/eigen3.rs`, `SymmetricEigen3::eigenvalues`. Its `acos` and its two `cos` go through simba, which `enhanced-determinism` sends to the pinned libm. The issue left a second way, the backend computing the moments and frame itself with the canvas's pinned operations; it is not taken.
- **The same carried patch form covers the other calls the binary links.** parry: the angle between two vectors (`vendor/parry2d/src/math/vector_ext.rs` and `vendor/parry3d/src/math/vector_ext.rs`) and the tree's refinement cost (`vendor/parry2d/src/partitioning/bvh/bvh_optimize.rs` and `vendor/parry3d/src/partitioning/bvh/bvh_optimize.rs`). rapier, in both dimensions: an angular limit's centre, a motor's target, a soft body's damping, tear smoothing, cell size and plastic flow, and in 3D its dihedral angles, in 2D its matched rotation. icu_segmenter: its network's `exp` and `tanh`, which the binary links through the scene's marks, go through core_maths. A hunk is carried only where the built binary reached the system's function.
- **The backend's own calls use `deep_canvas::ops`.** `crates/deep-physics-rapier/src/bound.rs`, `quat`, turns an item's degrees into a quaternion with `ops::rad`, `ops::sin` and `ops::cos`. `vehicle.rs` takes a tyre's two pushes together with `ops::hypot`, and #2098's planted wind noise takes `ops::sin`.
- **The reading is of the built binary.** `scripts/physics-build.mjs` reads the undefined symbols of `target/debug/deep-physics` and fails each function of those four families by name. Any other function of the math library needs a row in `scripts/physics-imports.json` that says why, and a row for a function the binary doesn't import fails as stale. The script never builds: with no binary it reads `BLOCKED`.
- **A carried tree is part of what a bake is keyed by.** `crates/deep-physics-rapier/build.rs` takes an FNV-1a digest of each carried crate under a world's backend, its manifest and its `src/`, and `Build.carried` holds them beside the pins, in the bake key and in the runtime digest. `runtime` still answers the six pins as cargo resolves them, which #2010 holds.
- **One row listed the carry.** The GPUI fork's carried-patch table had one #2434 row for the eighteen files, since every hunk was the same change for the same reason; the fork went with #4382.

## Why

- **`enhanced-determinism` reaches only calls made through simba.** glamx, parry and rapier are `no_std` crates that take `std` as a feature, and their simba imports sit under `cfg(not(feature = "std"))`. `serde-serialize`, which checkpoints need, turns `std` on. Then an `f32`'s own method is found before the trait's and calls the system's library: Apple's on a Mac, glibc's on Linux, Rust's own in wasm32. icu_segmenter reads core_maths the same way.
- **A patch at the call leaves Rapier computing its own mass properties.** parry runs the decomposition whenever it sums shapes, moves a shape by its offset or takes one shape out, inside `MassProperties`. A backend that computed the moments and frame itself would have to take that summing over for every body, and would still link parry's call.
- **Defining the C functions in the binary would hide a wrong call.** It would send every call to the pinned libm at once, with no carried crate. But then a backend that calls `f32::sin` by method imports nothing, and the reading the issue asks for could not catch it.
- **The digest moves by the carried source, not by a version.** A crate taken by path keeps its release's version, so the pins alone would key an old bake to the new build.
- **The trees are the releases' manifests and `src/` only.** cargo takes a crate by path without its tests, examples and benches. The six add about 14 MB.

## What retires it

A release of each crate that makes these calls by path, through simba or core_maths, whatever `std` says. glamx 0.3.1 is the newest glamx, and icu_segmenter 2.4.0 makes the same calls as 2.3.0. When a release retires a crate's hunks, its folder and its line in `.cargo/config.toml` go, and the reading says whether anything is left.
