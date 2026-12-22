# #2758, criterion 10, redrafted blind: a person who walks naturally

The redraft of `tests/acceptance/2758/ac10-taste.test.ts` for `#2758.268cc622`, written blind at commit `c777b3f03c`
(base `658b8cd641` plus the first draft), which has no `leaves_out`. The owner looked at the first draft's pictures and
said "The walk looks unnatural". The fault was the fixture's: its walker is bent tubes with both arms stretched out
sideways and its legs apart, so no renderer can draw it as a person walking. The person and the walk here are those of
#526's redraft, `tests/acceptance/526-redraft-ac15/`, already on main, imported and unchanged. Nothing in
`tests/acceptance/2758/` changes, and its criteria 1 to 9 stand.

This is the second round. In the first, somebody new to the pictures said the shape in the pond, cut off by a stone and
the bank, looked like a frog, and the back hand's shadow, between the legs, like a tail. So the scene and the moment
are others now.

## What was read

- Issue #2758's body and `AGENTS.md`.
- `docs/canvas-primitives.md`: Camera `camera@1`; Object; Object: hidden view; Light: casters; Material: mirror;
  Material: water.
- `tests/acceptance/2758/`, `526-redraft-ac15/`, `526/gpu/helpers.ts` and `1988/glb.ts`.
- At the base, how the water's shader mixes the reflection and the bed (`crates/deep-scene3d-render/src/water.wgsl`).

## The tests

| Test | What fails it |
|---|---|
| The pose and the framing in numbers, in f64, from the clip's own pose and the fixture's own geometry, with nothing drawn | a thigh's lean, a knee, an ankle or a foot's pitch more than 7 degrees off the measured mean at that point of a stride, `check.ts`'s limit; an arm's swing, its reach out to the side or its elbow more than 6 degrees off the captured swing, `ac15-taste.test.ts`'s limit there; an arm that swings with the leg on its own side; a planted shoe whose lowest point is 1 cm or more above or inside what it stands on, or that reaches past its edge; one point of the head, trunk or arms whose shadow misses the paving ahead or either picture; an arm's shadow within 3 cm of the legs' shadow; one point of the trunk, arms, legs or shoes whose mirror image, through the person's own eyes, misses the pool or the picture; one point of the whole person whose mirror image does so through the second camera; one point of the person outside the second picture, or in the twentieth of it above the head; a sole 4 pixels or more from its mirror image there |
| The pictures and the taste call | a renderer that refuses the document; no record, or one of other pictures (INCONCLUSIVE); `looks_wrong` |

A shadow is a body point carried along the sun's direction onto the paving. A mirror image is the point of the water
where a straight line from the camera to the body point's mirror image crosses it. Nothing stands on the pool or above
its edge, so a mirror image inside the pool's outline is in open water.

**The planted twins**, all in the first test:

- `first-draft-walker`: the first draft's figure, read from its own document and turned to walk along +Z. The pose
  check runs on it at each hundredth of a stride. At every one it names both arms, 73.3 degrees out to their sides, an
  arm that swings with the leg on its own side, and a thigh's lean. It fits best at 40%, where 10 faults are left.
- The person's own camera turned to look level ahead: the framing check names the mirror image that is gone.
- The first round's moment and sun: the framing check names the right arm, whose shadow touches the legs'.

## The scene

- **The moment** is frame 53 at 30 fps, 1.77 s, when the clip's left heel strikes: both feet are planted, the left one
  rolling over its heel and the right one over its ball. The arms are at their widest, and the sun is on the side of
  the arm that swings forward, so both arms' shadows stand clear of the body.
- **The criterion's pond** is a pool as thin as a film, on a paved court, and the person walks over it. The paving is
  one slab, 6 mm under the clip's own floor. The pool is a plate laid over it, 2 mm under that floor, so the soles stay
  whole and meet their mirror images. It has no bank and no stones, and the paving's joints stop at its edge, so
  nothing cuts the shape or shows through it.
- **The pool's place.** It is 5.6 by 3.5 m, turned 28 degrees with the paving, so that its edge crosses the picture at
  a slant. Its far edge is 0.53 m from the point under the eyes, measured square to the edge. There, 15 cm of water lie
  beyond the front shoe's mirror image, that shoe's shadow stays on the water, and the back hand's shadow falls 4 cm
  past the edge, on the paving.
- **The light** starts from `stage.ts`'s and changes two things. The sun comes from behind the person and 3 degrees
  lower, so the shadow falls ahead: `rot: [-42, -150, 0]` for `[-45, -36, 0]`, with its shadow maps kept to the nearest
  12 m so the shadow's edge is sharp. The sky is 16 times as bright at its top and 4 times at the horizon, with a tenth
  of the `environment` intensity, so the water has a bright sky to show. The paving keeps its color to within 5 levels
  of 255, and the shadow on it is a little lighter and bluer than on the stage.
- **The water** is still and opaque, with a black absorption color at 1 mm, the smallest depth the engine takes, so the
  slab and the shadow under it don't show.
- **The cameras.** `cam` sits midway between the eyes: `[0, 1.6572, 0.0508]` in the rest pose (`EYEBALL` and
  `HEAD_BACK` in `body.ts`), carried by the head joint's matrix. It looks at the ground 0.5 m ahead and has
  `leaves_out: ['walker']`, the one `mesh.asset@1` item that is the whole person. `onlooker` stands 5.5 m to the
  person's right and leaves nothing out. Each picture is 1080 x 1080.

## What the right pictures show

- `person-own-eyes.png`: the shadow of a person in mid-step on the paving ahead, and in the pool the person from below,
  soles nearest, then the legs and both arms. Two things there are the water's, not a fault. Straight down, the head's
  mirror image is hidden behind the body, and most of the trunk's behind the legs, so the first test asks for no head
  in it. And water mirrors about 2% of what is straight above it, so the shape stays dark, without its clothes' colors.
- `person-onlooker.png`: the whole person walking, their shadow ahead, and their whole mirror image, head and all,
  joined to them at the feet.

## Assumed surfaces

- `leaves_out` in a `camera@1` item's `params`, a list of item IDs, as the first draft assumes.
- `deep-gpu run` with one `view3d` call a picture (`doc`, `look`, `size`, `fps`, `from: 53`, `frames: 1`, `assets`,
  `class: 'export'`), as #526's suites and the first draft call it.

## At the base

`BASE-FAILURE.txt` holds the run. The first test passes there: it draws nothing, and what it checks is this fixture.
The second reads INCONCLUSIVE, as it does on any program until a call is recorded. Once one is recorded on the right
pictures, the base's have other hashes and still read INCONCLUSIVE. What its pictures get wrong:

- `person-own-eyes.png` is drawn from inside the head. The base ignores `leaves_out`, so the neck, the sweater and the
  right arm fill the lower half and hide the shape in the pool.
- In `person-onlooker.png` the mirror image sits too high, so the shoes' images show behind the shoes. The base draws
  it out of place whenever a camera's `target` lies off the water's plane. The scene is not tuned to that: the first
  test works out where it belongs.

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
call goes in `TASTE.json` here, the one file anyone adds:
`{issue: 2758, criterion: "#2758.268cc622", verdict: looks_right | looks_wrong, who, when, screenshots: {<name>: <sha256>}}`,
with the `maker` field `scripts/taste.mjs` asks for.
