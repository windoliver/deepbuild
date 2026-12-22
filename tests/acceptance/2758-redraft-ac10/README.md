# #2758, criterion 10, redrafted blind: a person who walks naturally

The redraft of `tests/acceptance/2758/ac10-taste.test.ts` for `#2758.268cc622`, written blind at commit `c777b3f03c`
(base `658b8cd641` plus the first draft), which has no `leaves_out`. The owner looked at the first draft's pictures and
said "The walk looks unnatural". The fault was the fixture's: its walker is bent tubes with both arms stretched out
sideways and its legs apart, so no renderer can draw it as a person walking. The person and the walk here are those of
#526's redraft, `tests/acceptance/526-redraft-ac15/`, already on main, imported and unchanged. Nothing in
`tests/acceptance/2758/` changes, and its criteria 1 to 9 stand.

## What was read

- Issue #2758's body and `AGENTS.md`.
- `docs/canvas-primitives.md`: Camera `camera@1`; Object; Object: hidden view; Light: casters; Material: mirror;
  Material: water.
- `tests/acceptance/2758/`, `526-redraft-ac15/`, `526/gpu/helpers.ts` and `1988/glb.ts`.
- At the base, how the water's shader mixes the reflection and the bed (`crates/deep-scene3d-render/src/water.wgsl`).

## The tests

| Test | What fails it |
|---|---|
| The pose and the framing in numbers, in f64, from the clip's own pose and the fixture's own geometry, with nothing drawn | a thigh's lean, a knee, an ankle or a foot's pitch more than 7 degrees off the measured mean at that point of a stride, `check.ts`'s limit; an arm's swing, its reach out to the side or its elbow more than 6 degrees off the captured swing, `ac15-taste.test.ts`'s limit there; an arm that swings with the leg on its own side; a planted shoe whose lowest point is 1 cm or more above or inside what it stands on, or that reaches past its edge; one point of the head, trunk, arms or forward leg whose shadow misses the ground ahead or either picture; one point of the head, trunk or rear arm whose mirrored image misses the open water or either picture; one point of the person outside the second picture, or in the twentieth of it above the head |
| The pictures and the taste call | a renderer that refuses the document; no record, or one of other pictures (INCONCLUSIVE); `looks_wrong` |

A shadow is a body point carried along the sun's direction onto y = 0. A mirrored image is the point of the water where
a straight line from the camera to the body point's mirror image crosses it, and it counts only where no stone and no
bank stands between the water and the camera, or between the water and the body point.

**The planted twins**, both in the first test:

- `first-draft-walker`: the first draft's figure, read from its own document and turned to walk along +Z. The pose
  check runs on it at each hundredth of a stride. At every one it names both arms, 73.3 degrees out to their sides, an
  arm that swings with the leg on its own side, and a thigh's lean. It fits best at 40%, where 10 faults are left.
- The person's own camera turned to look level ahead: the framing check names the shape in the pond.

## The scene

- **The moment** is frame 69 at 30 fps, 2.3 s, when the clip's right heel strikes: both feet are planted, the right one
  rolling over its heel and the left one over its ball.
- **What it stands on.** A paved court holds a pond of 7 by 4 tiles of 0.7 m, its water 6 cm under the paving. Round
  stones 0.36 m across stand in it, one under each of the clip's footfalls. The right shoe has reached the paving at
  the pond's edge and the left one is on the last stone, so the water between them lies straight below the head. Every
  top is at y = 0, the clip's own floor. The paving reaches 150 m.
- **The light** is `stage.ts`'s, which the person was judged under. The sun's bearing is mirrored from in front of the
  person to behind them, so the shadow falls ahead: `rot: [-45, -144, 0]` for `[-45, -36, 0]`, with its shadow maps
  kept to the nearest 12 m so the shadow's edge is sharp. The sky's colors are four times the stage's and its
  `environment` intensity a quarter, so the person, the paving and the shadow are lit as on the stage while the water
  has a sky to show: water mirrors 2% of what is straight above it, and a person's shape in it is where that sky is
  missing.
- **The water** is still and dark: an absorption depth of 3 cm hides the bed and the shadow on it.
- **The cameras.** `cam` sits midway between the eyes: `[0, 1.6572, 0.0508]` in the rest pose (`EYEBALL` and
  `HEAD_BACK` in `body.ts`), carried by the head joint's matrix. It looks down past the front foot and has
  `leaves_out: ['walker']`, the one `mesh.asset@1` item that is the whole person. `onlooker` stands 5.5 m to the
  person's right and leaves nothing out. Each picture is 1080 x 1080.

## Assumed surfaces

- `leaves_out` in a `camera@1` item's `params`, a list of item IDs, as the first draft assumes.
- `deep-gpu run` with one `view3d` call a picture (`doc`, `look`, `size`, `fps`, `from: 69`, `frames: 1`, `assets`,
  `class: 'export'`), as #526's suites and the first draft call it.

## At the base

`BASE-FAILURE.txt` holds the run. The first test passes there: it draws nothing, and what it checks is this fixture.
The second reads INCONCLUSIVE, as it does on any program until a call is recorded. Once one is recorded on the right
pictures, the base's have other hashes and still read INCONCLUSIVE. What its pictures get wrong:

- `person-own-eyes.png` is drawn from inside the head. The base ignores `leaves_out`, so the chin, the sweater and the
  left arm fill the lower half and hide the shape in the pond.
- In `person-onlooker.png` the reflections in the pond sit too high, and the stones' float above the stones. The base
  draws them out of place whenever a camera's `target` lies off the water's plane. The scene is not tuned to that: the
  first test works out where they belong.

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2758-redraft-ac10 \
  --testTimeout=1200000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/2758-redraft-ac10/tsconfig.json
```

It builds `deep-gpu` through `scripts/lease` and needs macOS's Metal device; elsewhere the pictures read INCONCLUSIVE.
It writes `person-own-eyes.png` and `person-onlooker.png` under `docs/evidence/2758/` and prints their SHA-256. The
call goes in `TASTE.json` here, the one file anyone adds: `{issue: 2758, criterion: "#2758.268cc622", verdict:
looks_right | looks_wrong, who, when, screenshots: {<name>: <sha256>}}`, with the `maker` field `scripts/taste.mjs`
asks for.
