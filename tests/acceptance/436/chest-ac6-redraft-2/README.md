# Blind acceptance tests for #436, AC6: a rigged character keeps its skin and its walk (redraft 2)

Written blind by a job that saw only issue #436, the design and the base commit `874ba19346` (main with #141's import
lane merged), with the coordinator's brief. No implementation of #436 was read. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #436: its Scope, Fields and criteria, AC6 and AC10 above all.
- `docs/canvas-primitives.md`: Export: glTF (`skin`, `clips`, `outputs`; "a clip whose item has no bone constraint
  passes through as delivered"), Engine export profile, and its OMI physics section.
- The brief: the profile rows, `gltf.clips.<name>: {from_asset, loop}`, `gltf.skin: {from}`, a fixture's `profile`, and
  what a headless import answers (`skins`, `clips` with `name`, `loop` and `worlds`).
- At the base, for surfaces only: `scripts/import-lane.mjs`, `scripts/import-oracle/runner.gd`,
  `scripts/parity-suite.json` and `tests/acceptance/141/` (the line protocol); `tests/acceptance/434/export/helpers.ts` and
  `434/geometry/` (a `deep show` call, then `export`); `crates/deep-show/src/export/gltf.rs` and `gltf/plan.rs` (the
  fields the base refuses, how it names an asset's nodes); the private runner's `README.md`, `serve.mjs`, `tools.mjs`
  and `blender/blender-import.py`.

Imported read only: `1938/helpers.ts` (the `deep-show` build and `run`), `1988/glb.ts` (the .glb reader),
`526/gpu/walker.ts` (the generated walker), `458/suite/helpers.ts` (`blocked`, `obj`, `arr`).

## The criterion

`#436.83ac3ec4`: "A rigged generated character exports with its skin and clips untouched: a headless import finds the
walk's last frame equal to its first within 0.5°, and makes a skeleton with a looping walk"

The character is #526's generated walker with 560 vertices: 14 joints, one skin, a 1 s `walk` of 9 LINEAR keys on every
joint's rotation and the hips' translation, its last key equal to its first. The document holds it as one
`mesh.asset@1` item at the origin, and one export writes a file for each of the two free profiles with a headless
importer for characters, `godot` and `blender`.

| Test in `ac6-walker.test.ts` | What fails it |
|---|---|
| The skin and the walk are untouched, in both files: the skin's joints in order, each with its parent joint; the inverse bind matrices; each vertex's `JOINTS_0` and `WEIGHTS_0`; and each channel's joint, path, interpolation, key times and values. Each number equals the asset's exactly | a skin or a clip left out, resampled, reordered, renormalized or bound to another joint |
| Both files import headless, each through its own importer: one skeleton whose joints are the walker's 14; one clip, the walk; each joint turns more than 0.5° within the clip and its last frame is within 0.5° of its first; and the free headless importer holds the walk as a loop | a loop written without its closing key (the last frame is then up to 21° off), a clip that never moves, no skeleton, a walk that imports as a clip that plays once |

The criterion names no planted twin, so `twins.json` lists none. The base run got no test grant, so neither test has run
yet: `BASE-FAILURE.txt` says what was read and what was checked in its place.

### The loop flag

`loop` is what the importer itself holds after the import, so only the free headless importer's is asserted. Blender's
glTF importer never sets an action's cyclic flag, so the private runner answers `false` for any file, right or wrong;
its import decides the skeleton and the frames alone.

### With an importer or the private runner missing

AC10 names the private runner for AC6 and says the criterion is BLOCKED without it, while the free headless importer's
criteria still decide. Blender runs only through the private runner, so the second test needs it. The free importer's
file is judged first, then Blender's; a reply whose verdict is `BLOCKED` ends the test with an error starting
`BLOCKED:` that gives the lane's reason, never a pass. The first test needs no importer. AC10's one unblock ask is
AC10's own test's to judge.

## Surfaces invented here

1. A joint is matched by the part of its node's name after the last `#`, since the base names an asset's nodes
   `<item>#<node>`; a name with no `#` matches whole. The file's animation is the walk when its name starts with `walk`,
   so a profile's loop suffix is allowed, before the import and after it.
2. A joint's parent is the joint above it in the skin, or none: a node above the skeleton is no difference.
3. The lane reads JSON glTF, so each exported .glb goes in as its own JSON with its binary chunk as the buffer's data
   URI, nothing else changed.
4. The import's options are the profile's. The lane also asks for a sidecar beside the file: `godot`'s is the shipped
   `parity/io/import-settings.import.json`, and `blender`'s is `{}`, which adds no option.
5. The fixtures `parity/io/walker-godot.scene` and `parity/io/walker-blender.scene` exist only in the test's own suite
   file, which carries the shipped `lanes.import` as it stands, so the importer and the private runner are the ones
   installed under your own HOME (or `$DEEP_PRIVATE_RUNNER`). They ask for `counts` and `hierarchy`; the lane's verdict
   must be `PASS`.
6. The reply's `oracle.importer` names Blender for the `blender` profile and not for `godot`, so a lane that ignores
   `profile` can't pass the second import with the first importer.
7. A joint's turn between two frames is the rotation angle between its two world matrices, each axis at unit length.

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=<this tree's own> \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/436/chest-ac6-redraft-2 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/436/chest-ac6-redraft-2/tsconfig.json
```

The file builds `deep-show` through `1938/helpers.ts` into `$CARGO_TARGET_DIR` or `target/`, where the lane reads our
side. Each test writes into its own temporary folder and deletes it. No GPU window, no network, no account.
