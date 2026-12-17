# #526, criterion 15, redrafted blind: a walk that looks like a person walking

A redraft of `tests/acceptance/526/gpu/ac15-taste.test.ts` for `#526.f9e932b6`, written blind at commit `fc9e080d15`
(base `fe5c2e690b` plus the first draft), which has no code that plays skins or clips. The owner's note on the first
draft's pictures, "why the human walk is so weird", named faults of its figure's own data, so this folder has a new
character, clip, camera and framing. The renderer call, the document's shape and the taste record's rules are the first
draft's. Nothing in `tests/acceptance/526/` changes.

## What was read

- Issue #526's body, the owner's brief for this job, and `AGENTS.md`.
- `docs/canvas-primitives.md`: Asset: meshes; Asset: skinned playback; Clip; Placement; Placement: root motion.
- `tests/acceptance/526/gpu/` (the first draft), `1988/glb.ts` (`GlbWriter`, f64 `worldMatrices` and sampling),
  `419/helpers.ts` (PNG, APNG) and `428/helpers.ts` (`SHOW_LOOK`), all imported, none copied.

## The tests

| Test | What fails it |
|---|---|
| The gait in numbers, on the clip's own f64 pose and the f64 linear blend of the mesh at 60 times a second | an arm that swings with its side's leg; a knee or an elbow past straight, or a knee that swings under 50 degrees; a planted foot that slides 1 cm over a stance, or whose lowest point is 1 cm off the floor; hips that stop, turn back or leave 1.30 to 1.40 m/s |
| The pictures and the taste call | a renderer that refuses the clip; no record, or one of other pictures (INCONCLUSIVE); `looks_wrong` |

The slide is the horizontal path of the material point touching the floor, summed over a stance (heel strike to toe-off,
62% of the cycle).

## Surfaces

`deep-gpu run` with one `view3d` call (`doc`, `look`, `size`, `fps`, `frames`, `capture: 'every'`, `targets: ['final']`,
`assets`), on the first draft's `walkDoc` with this folder's `stage.ts` as its camera, sky, sun, floor and floor lines.
The placement plays the clip once (`repeat: {count: 1, mode: 'wrap'}`): its hips travel, so a wrap would snap the figure
back. The 66 frames end inside the 2.4 s clip. The file's `COLOR_0` and its one material color the figure.

## The fixture (`person.ts`)

- **The character:** one skin, one mesh, one material, 19 joints: `hips`, `spine`, `chest`, `neck`, `head`, and on each
  side `upper_arm`, `forearm`, `hand`, `thigh`, `shin`, `foot`, `toes`. 1.76 m tall. Each part is a closed, rounded
  solid with real end caps, its weights blended over a few centimetres at each joint. The right sleeve is orange and the
  left yellow; the right trouser leg is navy and the left light blue; the right shoe is black and the left grey.
- **The clip `walk`:** 2.4 s of steady walking along +Z, LINEAR keys at 60 a second on every joint's rotation and the
  hips' translation. 1.1 s a cycle, 1.35 m/s, a stride of 1.485 m. The right heel strikes at 0.533 s, frame 16.
- **How the feet stay planted:** a planted foot rolls without slipping over the round of its heel, lies flat, then
  turns about the ball and rolls off the tip of the toes. The legs' angles come from the hips and the ankles by the law
  of cosines, so both feet stay put while both are down.
- **Where the gait comes from:** general knowledge of level walking: the standard sagittal curves of hip, knee and
  ankle, the pelvis's turn, drop, tilt and sway, its two rises a cycle, and arms opposite to the legs. The numbers in
  `GAIT` are a least-squares fit of the hips' path, the foot's pitch and the swing's lift to those curves.

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/526-redraft-ac15 \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

It builds `deep-gpu` through `scripts/lease` and needs macOS's Metal device; elsewhere the pictures read INCONCLUSIVE.
It writes `person-heel-strike.png`, `person-mid-stance.png`, `person-toe-off.png`, `person-mid-swing.png` (the right
leg's, over one cycle) and `person-walk.apng` (two cycles, 66 frames at 30 fps, 1280 x 720) under `docs/evidence/526/`,
and prints their SHA-256. The owner's call goes in `TASTE.json` here: `{issue: 526, criterion: "#526.f9e932b6", verdict:
looks_right | looks_wrong, who, when, screenshots: {<name>: <sha256>}}`.

`BASE-FAILURE.txt` says why the test has not run at the base (no test grant in two waits of 60 minutes) and what was read
beside it. The expected result there: the gait passes, and the pictures fail because the base refuses the asset's clip.
