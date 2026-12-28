# 5994-redraft3-ac4: criterion 4, a person who moves as a living body does

A new blind draft for `#5994.31f1310f`, written after the owner said of an earlier film that "the collision physics doesn't look right or good".

What I read: the issue, the design's knock sections, the changed Joint and Ragdoll sections (a map bone's `hinge`), the base's
own physics code, the harness in `tests/acceptance/5994`, and my own last draft, `5994-redraft2-ac4`. I did not see the work.

## How to run

    node scripts/throttle.mjs test --wait 900 -- npx vitest run tests/acceptance/5994-redraft3-ac4

It builds deep-gpu, draws 120 frames, writes `docs/evidence/5994/redraft3-{before,knock,after}.png` and `redraft3-knock.apng`,
and prints each picture's SHA-256. With no TASTE.json in this folder it ends INCONCLUSIVE, never PASS.

## What is new against 5994-redraft2-ac4

- `joints.ts`: this suite's own map of the person. Sizes and masses are the measured person's (`PERSON_MAP`); no joint is.
- `scene.ts`: the last draft's scene with that map, and the person turned 45° away from the car instead of square to the road.
  Square to it, an early stand-in bent sideways at the waist and spun on the bonnet's edge; at 45° they wrap over it.
- `motion.ts`: what a real body never does, held at every frame from the knock on.
- The road, car, brake, camera and what a viewer can see are the last draft's, imported and not copied.

## The joints

Ranges are the usual clinical ones, rounded, from general knowledge: no reference was looked up. Tone is the most a joint's motor
may push toward the standing pose. It is a small part of a person's full strength (some 200 N·m at the hip, knee and trunk):
a surprised person is tense, but can't hold a pose against a car.

| Joint | Kind and range | Tone, N·m (hz) | Why |
|---|---|---|---|
| Knee (`shin`) | hinge, toward the back, 0 to 140° | 10 (2) | folds one way only; straight is its end |
| Elbow (`forearm`) | hinge, toward the front, 0 to 145° | 2.5 (2) | the same, the other way |
| Ankle (`foot`) | hinge, toes up 20°, down 50° | 5 (3) | one main axis; far more down than up |
| Hip (`thigh`) | cone 50°, twist ±35° | 15 (2) | a cone is the same all round, so it lies between 120° of bend, 20° back and 45° out |
| Shoulder (`upper_arm`) | cone 90°, twist ±60° | 3.5 (2) | the widest joint; arms fly loose |
| Waist and back (`spine`, `chest`) | cones 25°, twist ±15° and ±25° | 22.5 (3) | two joints share the trunk's bend of about 50° |
| Neck, head | cones 25°, twist ±35° and ±40° | 2 and 1.5 (3) | together about 50° of bend and 75° of turn |

Twice this tone left the person as a plank, legs level in the air beside the bonnet. Two fifths of it had much the same numbers.
Those two comparisons, and the turn's, were made on stand-ins whose hinges were set wrong (below); only the chosen set was drawn
again once they were right.

## The numbers, for every frame from the first the person moves in

| Held | Limit | Stand-in | A wrong film, and what it says |
|---|---|---|---|
| A knee or elbow bent sideways | 20° | 0.6° | the map's own cones (`PERSON_MAP`): 52°, "the right knee is bent -42° sideways" |
| Bent the wrong way | 12° | 0° | `PERSON_MAP`: 53°, "the left elbow is bent 13° the wrong way"; a stand-in with its stops the wrong way round: 123° |
| Folded | 155° | 136° | a doll that blows up: 179° |
| Inside the car | 6 cm | never inside (1 cm outside) | values edited, the car 0.5 m further on: "the person's thigh_r to shin_r is 26 cm inside the car" |
| Under the road | 5 cm | 2 cm above | values edited, the person 0.15 m lower: "the person is 13 cm under the road" |
| Head from chest | 85° | 54° | a doll that blows up, facing the car: 93° |
| A limb's step in a frame, against the hips | 0.6 m | 0.34 m | a doll that blows up: "forearm_l jumps 1.02 m against the hips in one frame" |
| A limb's change of step | 0.55 m | 0.20 m | the same film: "forearm_l changes its way by 1.27 m in one frame" |
| Frames that ride the car's front, feet off the road | at least 5 | 14 | the same film: 1 |
| Hips, chest or head up | 2.2 m | 1.60 m | the same film: 2.67 m |

- A knee's or elbow's bend is read from the bones' own matrices, as the lower bone's direction in the upper one's frame.
- Inside the car: five points along each bone's middle line, against the car's solids (body with bumper, and cabin). A limb's
  own thickness keeps that line outside the car, so 6 cm in is flesh well inside it.
- "Rides" counts frames in which both feet are over 10 cm up and the hips or the chest are over the car's front, within 45 cm of its top.

"A doll that blows up" is a stand-in whose hinges were anchored wrong, turned against the bones they join. The sideways limit
fails on `PERSON_MAP` from the first frame after the hit, so the old joints can't pass.

## The stand-in, and what was not checked

The base refuses `hinge` in a map and `knock`. The film judged here was the base's own: the doll started and the standing body
taken away in the step of the hit, and at each knee, elbow and ankle the world's own hinge beside a wide cone in the map, with
the tone on the cone. All 120 frames pass `unseen` and `broken` with no fault. The stand-in is not in this folder.

Not checked: the vitest run (no build grant), a real run of `knock` or of a map's `hinge`, a map's tone on a hinge's own motor,
and `node scripts/repo-rules.mjs`.
