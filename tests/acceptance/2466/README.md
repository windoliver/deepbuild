# Acceptance tests for #2466: balloons and soft volumes in the wasm32 runner

Written first, blind, from issue #2466 (its text, Scope and one acceptance criterion), the design and the base commit
`70b48c761b` ("Merge pull request #5008 …"), by a job that never saw an implementation; none existed at the base, and
no other worktree, branch or pull request was read. The implementer doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue and its comment, live with `gh issue view 2466 --repo windoliver/deepbuild --comments`.
- `docs/technical-design.md` (Dogfooding; The physics module; Scenes, physics and the canvas core), `docs/canvas-primitives.md`
  (`soft@1`, Golden), `AGENTS.md` (Proof).
- At the base, for surfaces only: `scripts/physics-wasm32.mjs`; `crates/deep-physics-rapier/src/source.rs` (the wasm32
  refusal, `WASM_LATER`), `runner.rs` and `runner/posed.rs` (the `bake` reply); `tests/acceptance/524/` (README,
  `helpers.ts`, `ac2-balloon.test.ts`, `ac6-soft-cube.test.ts`); `tests/acceptance/2009/helpers.ts` (the native build,
  `blocked`); `tests/acceptance/2012/` and `tests/acceptance/2242/` (how a suite drives the wasm32 runner).

## What the base does

The native `deep-physics` builds a balloon's geodesic ball and a soft volume's source mesh with scene3d. The wasm32
build links no scene3d: `source.rs`'s wasm32 `soft()` refuses every soft body whose shape is `balloon` or `volume`
with `{"ok": false, "code": "physics.unsupported", "path": "soft/<id>/shape", …}`, its `what` naming #2466. So on the
base both tests below fail at the assertion that the wasm32 bake answers `ok: true`, the message showing that refusal.

## The surface under test

- Native: `deep-physics` (`cargo build --locked --bin deep-physics`, #2009's build, once per file), one `bake` call.
- wasm32: `node scripts/physics-wasm32.mjs`, the physics module built for `wasm32-unknown-unknown` and run in this
  Node's WebAssembly engine, the same one `bake` call on its stdin.
- The worlds are #524's own, imported from `../524/helpers.ts`, never copied:
  - the two balloons: `twoBalloons()` (`b12` inflate 1.2 and `b15` inflate 1.5, radius 0.5 m, subdivisions 2), baked 600 steps;
  - the soft cube: `cubeScene()` (the soft volume `jelly` from the built `slab@1` 1 m cube, inflate 1.2, on the ground,
    with the 1 kg ball) on its scene's world `lab`, baked 780 steps with #524's launch input at step 360, so the run
    covers settling, the contact and the dent.

## How a test decides

For each world, one test bakes it natively and in the wasm32 build on this machine, then:

1. each bake answers `ok: true` with `steps + 1` step hashes (u64s as 16 hex), not all the same;
2. the wasm32 bake's step hashes equal the native bake's at every step; a difference names the step and both hashes.

A missing toolchain or a failed build (native, or `cargo rustc … --target wasm32-unknown-unknown` inside the script)
fails with a message starting `BLOCKED:`; a run past the timeout fails `INCONCLUSIVE:`. Neither is ever a pass.

## Run

```sh
npx vitest run tests/acceptance/2466/
```

`CARGO_TARGET_DIR` is honored by both builds (the native build through #2009's helpers, the wasm32 build through the
script). The wasm32 target must be installed (`rustup target add wasm32-unknown-unknown`).
