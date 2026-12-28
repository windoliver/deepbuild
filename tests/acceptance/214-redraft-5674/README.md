# Blind redraft of #214's taste criterion for #5674

Criterion `#214.1078bb7e`: "Shown to you: screenshots of the dug terrain with the tunnel in chunk 2, the 20 x 14 cloth
banner and the Gray-Scott surface, taken by the check run from the renderer's own output, with a recording of the
terrain being carved, are attached to the PR and shown to you in the session. Whether they look right is one taste call,
recorded; without it the run stays INCONCLUSIVE, never PASS, and no criterion above reads a picture to judge it".

Drafted at base `6d152863db` by a job that saw no other draft of this criterion.

## What was read

- Issue #5674's body and issue #214's body (not their comments or pull requests).
- The design sections they link: Mesh from logic, Mesh from logic: skins and Logic `logic@1` in
  `docs/canvas-primitives.md`; Mesh from logic and Dogfooding in `docs/technical-design.md`; the camera, sky, light and
  look sections the pictures need; ADR 0094, 0095 and 0096; `AGENTS.md`.
- Source, for the surface only: `crates/deep-gpu-layer` (`view3d_args.rs`, `view3d_reply.rs`, `fed.rs`),
  `crates/deep-canvas-scene3d` (`logic_mesh.rs`, `hit.rs`, `look.rs`, `sets.rs`), `crates/deep-logic` (the `bake` call).
- `tests/acceptance/214-redraft-5376/`, whose Gray-Scott program is drawn here, imported and unchanged.
  `tests/acceptance/544/wat`, #544's assembler, is built and run, read only.

## The surface

`deep-gpu run`'s `view3d` call, which steps the document's logic item from step 0 and draws its frames on the GPU. Each
picture is the PNG the renderer wrote for that frame; the recording is an APNG of such frames, their rows packed again
without a change to a pixel and a frame like the one before it stored as a longer showing of that one. `deep-logic`'s `bake` call steps the same programs for their traps and fuel.

| Picture | Drawn at | Size | What logic writes |
| --- | --- | --- | --- |
| `terrain-tunnel.png` | step 290 | 1280 × 720 | `terrain.ts`: 4 chunks of 32 × 32 × 32 cells, terraces dug in, a tunnel bored through chunk 2 |
| `cloth-banner.png` | step 260 | 1280 × 720 | `banner.ts`: 20 × 14 particles held at 7 points, in wind, skinned on a plate of 20 × 14 |
| `gray-scott-torus.png` | step 1,500 | 1280 × 720 | #5376's 128 × 256 Gray-Scott on a torus, run on past its 600 steps so the pattern shows |
| `terrain-carving.apng` | steps 60 to 348 | 960 × 540, 10 a second | the terrain from lower down, chunk 2 meshed again at every sixth step from 120 as the bore goes one cell deeper |

In the Gray-Scott still the color can step along two straight edges, left and right of the front: #5376's layout gives
each chunk its own last column, so neighbours share a place there but not a color.

## The expected values

- No step of a drawn program traps, and each runs every step up to the last one drawn.
- The recording's picture changes in each frame from 20 to 48 (steps 120 to 288) and in no other: whole before, carved
  after.
- At the tunnel's mouth the still draws `terrain#2`, and the surface there lies more than 1 m behind the terrain's face.
- The object-ID target puts each subject in the middle of its frame, cut off at no side, on at least 35% of its
  pixels, or 30% for the banner.
- The pattern's own colors cover between a fifth and four fifths of the torus.

## The step's fuel

Read from the step records of `deep-logic`'s `bake` call on the base, at ADR 0094 to 0096's units.

| Program | Most fuel a step takes | `budget.fuel` | Steps read |
| --- | --- | --- | --- |
| `digger`, the terrain | 2,272,875, at a step that carves; 26 at one that doesn't | 10,000,000 | 349 |
| `cloth`, the banner | 5,389,219 | 10,000,000 | 261 |
| `reaction`, the Gray-Scott | 6,678,025 | 8,000,000 | 1,501 |

The terrain's `init` meshes all four chunks under the same budget; the records don't give its fuel, and it doesn't trap.

## The taste call

`TASTE.json` in this folder, written by whoever makes the call and by nobody else:

```json
{
  "issue": 214,
  "criterion": "#214.1078bb7e",
  "verdict": "looks_right",
  "who": "<name>",
  "when": "2026-12-13T12:00:00Z",
  "screenshots": {
    "terrain-tunnel.png": "<sha256 of the file's bytes>",
    "cloth-banner.png": "<sha256>",
    "gray-scott-torus.png": "<sha256>",
    "terrain-carving.apng": "<sha256>"
  },
  "note": "<what was seen>"
}
```

`verdict` is `looks_right` or `looks_wrong`. With no file, or with one made on other pictures than the run drew, the test
fails `INCONCLUSIVE`; `looks_wrong` fails; `looks_right` on exactly these pictures passes. The run prints each name and
hash, and keeps the files in the folder `DEEP_TASTE_OUT` names. They never enter the tree.

## The twin

`chunks-keep-their-first-mesh`: `Held::frame` in `logic_mesh.rs` builds a chunk once and never again, so the terrain
stays whole while logic carves it. The test fails on the recording, before it reads a taste call.

## How to run

At the base, `scripts/lease npm ci`, then:

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-gpu --bin deep-logic
DEEP_TASTE_OUT=<folder> node scripts/throttle.mjs test --wait 120 -- npx vitest run --root tests/acceptance/214-redraft-5674 --testTimeout=600000 --hookTimeout=7200000
npx tsc -p tests/acceptance/214-redraft-5674/tsconfig.json --noEmit
```

`RUNS.txt` holds the run on the base and the twin's.
