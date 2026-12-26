# #5994, criterion 4, redrafted blind: the knock, shown

The acceptance test of `#5994.31f1310f`, written blind at `0f880034dd`, which has no `knock`. It draws the knock, checks
in numbers that a viewer can see it, writes the pictures and asks for the one taste call.

## What was read

- Issue #5994's body and `AGENTS.md`.
- `docs/canvas-primitives.md`: Body `body@1`, its character and its vehicle; Ragdoll `ragdoll@1`; Input track entries;
  Occurrence list; Physics output; World and backend; Camera `camera@1`; Sky `sky@1`; the angle convention.
- The suite's shared `tests/acceptance/5994/{helpers,car,person}.ts`, and for form and tools `944`, `251`,
  `526-redraft-ac15`, `284`, `1921`, `428`, `419` and `scripts/taste.mjs`. All imported, none copied.

## The film

120 frames at 30 fps, 1280 x 540, in real time: 4 s. The scene is the harness's `townWorld`: world `lab`, bodies `kart` and
`walker`, ragdoll `doll`, skin `hero`, `knock: {speed: 4, ragdoll: 'doll'}`, the measured person and the small red car.

| Frames, on the stand-in | What is seen |
|---|---|
| 0 to 15 | a person stands on a zebra crossing, alone |
| 16 to 30 | a red car comes from the left at 10 m/s |
| 31 to 34 | it hits the person, who folds onto its bonnet |
| 34 to 60 | it brakes, and the person is thrown off ahead of it |
| 60 to 119 | the car stands still; the person slides to a stop and lies on the road |

The stills are 4 frames before the person first moves (`redraft2-before.png`), 3 after (`redraft2-knock.png`) and the
last frame (`redraft2-after.png`). The recording is `redraft2-knock.apng`.

## Readings chosen where the issue leaves a choice

- **The car brakes, after the knock.** 9,000 N from step 136, 14 steps after the planned meeting. Criterion 1's "no
  drive or brake" is about its own momentum reading. Without a brake the car leaves the picture and a viewer can't see
  what becomes of it.
- **The person faces across the road**, the skin's item turned -90 degrees about Y, so the camera sees their front and
  they read as someone crossing. The character body is a capsule and is not turned. A ragdoll starts from the skin's
  evaluated pose with its item, so the turn has to survive the knock.
- **The camera is fixed**, to the side and a little ahead of the crossing, so the car never stands between it and the
  person and both ends of the story stay in one picture.
- **What is drawn is where the physics is.** The pavement is level with the road, since the world's ground is one plane.
  The wall behind has no body and stands 8 m off.

## What the test holds in numbers

From `view3d`'s `evaluate` at every drawn frame: the world place of each of the skin's joints and a point at the crown,
and the car's pose, projected through the scene's own camera as Camera `camera@1` defines it (`fov` across the wider
side). `seen.ts` names what isn't seen and the frame. "The knock" is the first frame where any point of the person has
moved 2 cm. Limits are set from what a viewer needs, with room for a ragdoll that lands differently.

| Held | Limit | Stand-in |
|---|---|---|
| Every point of the person is in the picture, every frame | 16 px from an edge | 133 px |
| The person, standing, is tall enough to read | 120 px | 141 px |
| The person, lying, is long enough to read | 100 px | 151 px |
| At least 60% of the person's points are not behind the car's body or cabin, nor under the road | 60% | 100% |
| The car is not in frame 0, and is in the picture 9 frames (0.3 s) before the knock | 9 frames | 15 frames |
| The whole car is in the picture from the knock on, and long enough to read | 16 px, 250 px | 37 px, 294 px |
| The car comes at 10 m/s, at every frame but the last before the knock, when it may already touch | 0.05 m/s | inside it |
| The person doesn't move before the car is there | 0.45 m, one frame's travel and a leg | 0.09 m |
| The car doesn't pass through a person who hasn't moved | 0.15 m | not reached |
| The car isn't stopped by the person: its speed until it brakes (criterion 1 holds the exact figure) | 8 m/s | 9.34 m/s |
| The crown is lower in the knock's still than standing | 0.2 m | 0.36 m |
| No point of the person jumps between two frames | 0.8 m | 0.52 m |
| Down for the last 20 frames: hips and crown | 0.35 m, 0.9 m up | 0.10 m, 0.12 m |
| The person ends ahead of where they stood | 2 m | 9.12 m |
| Both have stopped: hips and car over the last 10 frames | 0.05 m | inside it |

The crown's 0.9 m lets a person end sitting against the bumper; the hips' 0.35 m doesn't let them end on the bonnet.
On every run the same check is also made through a camera behind the car, and has to say the car hides the person.

Shown failing, on frames the base drew:

| Wrong film | What the check says first |
|---|---|
| The base as it is, `knock` taken out: the car stops against the person | the person is never moved from where they stand: no knock is shown |
| The ragdoll started one step after the car has met the standing body | frame 32: the car is down to 3.07 m/s before it brakes: it is stopped by the person |
| The camera behind the car | frame 0: the car is already in the picture, so nobody sees it arrive; then: the car or the road hides the person's hips, spine, ... |
| The camera aimed 3.35 m short | frame 0: the car is already in the picture, so nobody sees it arrive |
| The camera 26 m further off | frame 0: the car is already in the picture, so nobody sees it arrive; then: the standing person is 51 px tall, under 120 |

## The stand-in

The base refuses `knock`, so the framing was judged on a film of the same scene with `knock` left out, the ragdoll started
by a track entry at step 121 and the character body placed elsewhere in the same step. It is not in the test. Its pictures
are not the knock's and no taste call can be made on them.

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 240 -- npx vitest run --root tests/acceptance/5994-redraft2-ac4 \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

It builds the debug `deep-gpu` through `scripts/lease` and needs macOS's Metal device; elsewhere it reads INCONCLUSIVE. It
writes the four pictures under `docs/evidence/5994/` and prints each with its SHA-256. The call goes in `TASTE.json` here:
`{issue: 5994, criterion: "#5994.31f1310f", verdict: looks_right | looks_wrong, who, when, maker: {person} | {agent: {model,
session}}, screenshots: {<name>: <sha256>}}`, naming exactly those four. No record, or one of other pictures, is
INCONCLUSIVE; `looks_wrong` fails.

## Not checked

- The vitest run, and the debug build's drawing time (`BASE-FAILURE.txt`). The release build drew the film in 14 to 77 s, on a loaded machine.
- The knock itself: how the person falls and where they land will differ from the stand-in's. A person whose
  hips end more than about 10.3 m along the road is outside the picture, and the check says so.
- Color and contrast are not held in numbers; they were judged by eye on the stand-in's frames.
