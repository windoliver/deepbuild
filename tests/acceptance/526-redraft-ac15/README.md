# #526, criterion 15, redrafted blind: a walk taken from measured people

The second pass of this folder's redraft of `tests/acceptance/526/gpu/ac15-taste.test.ts` for `#526.f9e932b6`, written
blind at commit `bcf874a507` (base `fe5c2e690b` plus the first draft and this folder's first pass), which has no code
that plays skins or clips. The owner looked at the first pass's pictures and said "still weird", so this pass replaces
its figure, its clip, its gait test and its framing. The renderer call, the document's shape and the taste record's
rules are unchanged. Nothing in `tests/acceptance/526/` changes.

## What was read

- Issue #526's body, the owner's brief for this job, and `AGENTS.md`.
- `docs/canvas-primitives.md`: Asset: meshes; Asset: skinned playback; Clip; Placement; Placement: root motion.
- `tests/acceptance/526/gpu/` (the first draft), `1988/glb.ts` (`GlbWriter`, f64 `worldMatrices` and sampling),
  `419/helpers.ts` (PNG, APNG) and `428/helpers.ts` (`SHOW_LOOK`), all imported, none copied.

## The tests

| Test | What fails it |
|---|---|
| The gait in numbers, on the clip's own f64 pose | a thigh's lean, a knee, an ankle or a foot's pitch more than 7 degrees off the measured mean at any of its 25 points, or 4 by root mean square, on either side; a knee more than 1 degree past straight; an arm more than 6 degrees off the captured swing; an elbow that doesn't peak after its shoulder; a planted foot that slides 1 cm over a stance or whose lowest point is 1 cm off the floor; hips that stop, turn back or leave 1.2 to 1.4 m/s |
| The pictures and the taste call | a renderer that refuses the clip; no record, or one of other pictures (INCONCLUSIVE); `looks_wrong` |

The slide is the horizontal path of the material point touching the floor, summed over a stance (heel strike to toe-off,
60% of the cycle).

**The planted twin** is this folder's figure at `bcf874a507`. `legFaults` (`check.ts`), run once on its clip, found 36
faults, the same 18 on each side. The left's:

```
the l thigh's lean at 96% is 7.5 degrees off the measured mean
the l knee at 0% is 7.2 degrees off the measured mean
the l knee at 56% is 8.6 degrees off the measured mean
the l knee at 96% is 9.0 degrees off the measured mean
the l knee is 4.1 degrees off the measured mean by root mean square
the l ankle at 52% is -7.8 degrees off the measured mean
the l ankle at 56% is -9.2 degrees off the measured mean
the l ankle at 60% is -7.8 degrees off the measured mean
the l ankle at 64% is -12.3 degrees off the measured mean
the l ankle is 4.8 degrees off the measured mean by root mean square
the l foot's pitch at 48% is 9.6 degrees off the measured mean
the l foot's pitch at 52% is 15.5 degrees off the measured mean
the l foot's pitch at 56% is 16.4 degrees off the measured mean
the l foot's pitch at 60% is 11.8 degrees off the measured mean
the l foot's pitch at 64% is 10.8 degrees off the measured mean
the l foot's pitch at 80% is -7.3 degrees off the measured mean
the l foot's pitch at 84% is -8.9 degrees off the measured mean
the l foot's pitch is 6.7 degrees off the measured mean by root mean square
```

## Surfaces

`deep-gpu run` with one `view3d` call (`doc`, `look`, `size`, `fps`, `frames`, `capture: 'every'`, `targets: ['final']`,
`assets`), on the first draft's `walkDoc` with this folder's `stage.ts` as its camera, sky, sun, floor and floor joints.
The placement plays the clip once (`repeat: {count: 1, mode: 'wrap'}`): its hips travel, so a wrap would snap the figure
back. The person enters from outside the frame and leaves it, shadow and all, so the recording's last frame is its first.

## The fixture

- **The motion (`gait.ts`, `gait.json`).** The pelvis and the legs take the measured curves, the arms and the trunk's
  lean the captured ones, each through a periodic cubic spline. A planted foot rolls without slipping over the round of
  its heel, lies flat, turns about the ball with its toes on the floor, then rolls off their tip, and the legs reach it
  from the hips by the law of cosines. `PATH`, the hips' path and the stride, is the least-squares fit that keeps those
  legs closest to the measured curves: 1.2 to 1.9 degrees off by root mean square. What is left at toe-off and at heel
  strike fades out over the swing, and 2.5 degrees more hip and knee late in it keep the shoe 2 cm clear of the floor.
  1.07 s a cycle, 1.34 m a stride, 1.25 m/s, feet 0.1 m apart and turned out 7 degrees. The chest turns 4 degrees
  against the pelvis's 6, each shoulder goes a little with its arm, and the head stays level and faces ahead. The
  captured arms move inside the test's 6 degrees, never more than 4.7 off: both upper arms hang 4.5 degrees further
  back, so the rear hand passes well behind the hip, and 3 degrees closer in, and an elbow bends up to 4 degrees less as
  its arm comes forward. The wrist stays within 4 degrees of the forearm's line, the palm faces the thigh, and a hand
  comes no closer than 4 cm to the body.
- **The body (`body.ts`, `field.ts`).** Head, hair, top, trousers, hands, shoes and eyes, each the zero set of a smooth
  union of lofts, cones and ellipsoids on the skeleton, meshed by surface nets at 8 mm or finer with the field's
  gradient as its normals. One skin, one mesh, one material, 29 joints: a half-turn joint at each shoulder, elbow, hip
  and knee takes half the bend, and the weights spread over 8 to 12 cm there. 1.78 m tall in shoes.
- **The clip `walk`:** 5.7 s along +Z, LINEAR keys at 60 a second on every joint's rotation and the hips' translation. The
  right heel strikes at 2.3 s, frame 69.

## Data and credits

Both sets are in `gait.json`, each with its source and licence.

- Leg and pelvis angles: means of 24 healthy adults, from Fukuchi, Fukuchi and Duarte, "A public dataset of overground and
  treadmill walking kinematics and kinetics in healthy individuals", 2018, doi 10.6084/m9.figshare.5722711, licensed
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), means as distributed by PhysioGaitNorm (Matsui Lab, Nagoya
  University, MIT). Changed here: cut to the columns the clip uses; the thigh's lean and the foot's pitch are computed
  from them.
- Arm and trunk angles: the walk clip of DeepMimic, sampled at 13 points. Its licence:

```
MIT License

Copyright (c) 2018 Xue Bin Peng

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 240 -- npx vitest run --root tests/acceptance/526-redraft-ac15 \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

At the base (`BASE-FAILURE.txt`) the gait test passes and the pictures' test fails: the renderer there refuses the clip
with `bad_time`, `clips/walk/span`.

It builds `deep-gpu` through `scripts/lease` and needs macOS's Metal device; elsewhere the pictures read INCONCLUSIVE.
It writes `person-heel-strike.png`, `person-mid-stance.png`, `person-toe-off.png`, `person-mid-swing.png` (the right
leg's, over one cycle) and `person-walk.apng` (the whole crossing, 171 frames at 30 fps, 1280 x 720) under
`docs/evidence/526/`, and prints their SHA-256. The owner's call goes in `TASTE.json` here: `{issue: 526, criterion:
"#526.f9e932b6", verdict: looks_right | looks_wrong, who, when, screenshots: {<name>: <sha256>}}`.
