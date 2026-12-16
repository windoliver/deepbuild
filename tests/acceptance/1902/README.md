# Acceptance tests for #1902

Written blind from the issue, the canvas core's design section and the base commit `8e14a71eb6`.

## How each test runs

- `renderers-tree.test.mjs` (node): runs `cargo tree -p deep-marks-render` and `cargo tree -p deep-text-render` from the repository root and fails on any line naming `deep-replica` or `deep-app`. It needs `cargo` on PATH; it builds nothing.

  ```
  PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 30 -- node --test tests/acceptance/1902/renderers-tree.test.mjs
  ```

- `manifests.rs` (Rust), registered in `crates/deep-show/Cargo.toml` as `acceptance_1902_manifests`. `deep-show` is the one crate that links every module crate of the full build set, so its test can call each crate's own module constructors. It reads each crate's links with `cargo metadata --no-deps --offline` and each module's manifest from the `Module` its constructor returns.

  ```
  PATH=/opt/homebrew/opt/rustup/bin:$PATH scripts/lease cargo test -p deep-show --test acceptance_1902_manifests --no-run
  PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 30 -- cargo test -p deep-show --test acceptance_1902_manifests
  ```

## Criterion → test

| Criterion | Test |
|---|---|
| 1. `cargo tree -p deep-marks-render` and `-p deep-text-render` list neither `deep-replica` nor `deep-app` | `renderers-tree.test.mjs`: `cargo tree -p deep-marks-render lists neither deep-replica nor deep-app`, `cargo tree -p deep-text-render lists neither deep-replica nor deep-app` |
| 2. A test compares each module crate's dependencies on other module crates with its manifest and fails on the merge base, naming motion and input | `manifests.rs`: `every_module_manifest_names_a_module_of_each_module_crate_its_crate_links` |
| 3. No golden, digest or public item changes: `scripts/api-surface.mjs` reports none | No test here: a run of the existing check, `node scripts/api-surface.mjs` (cargo-semver-checks on the canvas module crates against HEAD), which must print no `FAIL api:` line. A test of it would pass on the base by construction, and its run is a heavy build. |
| 4. The canvas kit and the touched crates' tests pass | No test here: runs of the existing canvas kit (`deep-show`'s kit) and of the tests of each crate the change touches (at least `deep-marks-render`, `deep-text-render`, `deep-replica`, `deep-scene3d-render`, and each module crate whose manifest or links change). |

## Readings

- **Module crate.** A crate whose own constructor returns a canvas module that the full build set seals (the design: a canvas module is a Rust crate with one manifest and one register call; `deep-show`'s full set lists them). At the base that is `deep-canvas-marks` (text, look, marks2d, data), `deep-canvas-graph`, `-record`, `-sheet`, `-motion`, `-cells`, `-scene3d` (scene3d, building), `-effects`, `-vector`, `-loop`, `-media`, `-input`, `-export`, `-physics`, `-popup`, `-sandbox`, `deep-logic` and `deep-net`. Seam backends (`deep-canvas-seams`) and test modules (`deep-canvas-test-modules`) are not shipped canvas modules and are left out.
- **What a crate links.** Its normal Cargo dependencies, as `cargo metadata` reports them, any target and optional or not. Dev and build dependencies are not links.
- **"Lists what its crate links".** For each module crate C and each other module crate D that C links, every module C builds has, among the modules its manifest names, a module D builds. "Names" follows `depends_on` through the other manifests, required and optional alike: a module that requires scene3d, which requires motion, names motion, since no build holds it without motion. Naming any one of D's modules is enough; the test cannot tell which of D's modules the linked code belongs to. Text and look are in every build set, but they count only when a manifest names them, or the motion crate's link to the marks crate would pass as it stands.
- **"Or the link goes".** A link that goes leaves nothing to compare, so the test passes either way the issue allows. A manifest naming a module whose crate it doesn't link is not a disagreement: modules read each other through the registry without linking.
- **What the base names.** Motion (links the marks crate, empty manifest) and input (links the motion crate, empty manifest), as the issue says. By the same rule the base also names scene3d and building (the scene3d crate links the marks crate, and their manifests reach only motion, whose manifest is empty) and logic (`deep-logic` links `deep-canvas-physics` and `deep-canvas-marks`, and its manifest names only sandbox). Scene3d and building pass once motion's manifest names a marks module; logic needs its own manifest change or its links to go. The issue's scope sentence covers every module manifest, so these are inside it.

## Planted twins

Each is planted in a worktree at the base, run once, and reverted (with `Cargo.lock`, which `cargo tree` rewrites).

- Criterion 1: `deep-marks-render` drops its `deep-replica` line and `deep-text-render` takes `deep-app = { path = "../deep-app" }` in its place. The test must fail naming `deep-app` for `deep-text-render`.
- Criterion 2: input's manifest names motion (optional) and motion's stays empty. The test must still fail naming motion, and no longer input.

## Not run

Neither test, nor either twin, has run: in the 30-minute window the build of `acceptance_1902_manifests` and the test run of `renderers-tree.test.mjs` each waited for a throttle grant and got none, and both waits were stopped by PID. There is no `BASE-FAILURE.txt` or `TWINS-RUN.txt` yet. Expected on the base: both `renderers-tree` tests fail (each tree lists `deep-replica`, and `deep-text-render`'s lists `deep-app` under it), and `manifests.rs` fails naming motion, input, scene3d, building and logic.
