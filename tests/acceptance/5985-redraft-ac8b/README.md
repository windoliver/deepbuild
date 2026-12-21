# Acceptance test for #5985's taste call (AC8), second draft

One test for #5985.6ed24aab: a recording of the handbrake turn, of the lockup from 20 m/s and of the lockup from 10 m/s
on the ice floor, each from the renderer's own frames, checked in numbers and then put to one taste call. The criterion
names no planted program, so there is no `twins.json`.

Written blind on December 20, 2026, from issue #5985 as it read that day, the design sections it links and base commit
`ee0024e7c9`, by a job that saw no implementation and no other worktree, branch, pull request or issue. The implementer
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- The issue's body (`gh issue view 5985`), for the criterion, its ID (`scripts/proof-change.mjs`'s `criterionId`), the
  fixture car and the names of the new fields. AGENTS.md. `scripts/taste.mjs`, for the record's form.
- `docs/canvas-primitives.md`: Body `body@1`: vehicle; Contact material; World and backend `physics.world@1`; Input
  track entries; Camera `camera@1`; Material; Light and the light policy; Sky; Marks in 3D: trail.
- At the base, for surfaces only: the suites `251/`, `524/`, `484/`, `446/`, `1297/`, `419/`, `450/`, `252/`, `829/`
  and `482/`; `packs/examples/labs/ball-and-goal.json`; `crates/deep-canvas-physics/src/{doc.rs, doc/vehicle.rs,
  kit/vehicles.rs}`; `crates/deep-physics-rapier/src/channels.rs`; `crates/deep-gpu-layer/src/{view3d_args.rs,
  physics.rs}`.

## The surface under test

`deep-physics` (`bake {scene, world, track, steps, frame_rate, read}`) for the car's states, and `deep-gpu run` with one
`view3d` call a scene (`doc`, `tracks`, `capture: every`, `targets: [final, ids]`) for the frames, both built from the
checkout through `../251/helpers.ts` and `../524/helpers.ts`. Nothing stands in for the physics module or the renderer.

The new fields are the issue's: a wheel's `tyre {slide}`, `contact_material` and `handbrake`, and the input `handbrake
{force}`. A `contact_pairs` row gives the tyres and the floor friction 1, or 0.1 on the ice floor.

## The scenes (`scenes.ts`)

Each scene rolls the issue's fixture car for 0.5 s, then sets its speed exactly with a `launch` on the step that brakes
it, so the half second before never changes the number. The camera follows the car's baked position at a fixed heading,
and the floor's 5 m lines pass under it.

| Recording | What happens at 0.5 s | Floor's friction | Frames | On the floor |
|---|---|---|---|---|
| `handbrake-turn.apng` | 20 m/s, steer 5°, handbrake 20,000 N | 1 | 20 a second | an amber line where the handbrake goes on, the car's path since |
| `lockup.apng` | 20 m/s, brake 20,000 N | 1 | 20 a second | the same, and a green line 25.48 m further on |
| `ice-lockup.apng` | 10 m/s, brake 20,000 N | 0.1 | 10 a second | the same, and a green line 63.71 m further on |

The car is a red hull with a white nose and stripe, so its heading reads, a dark cabin, and an amber spoke across each
wheel, so a wheel that rolls and one that is locked read apart. The frame rates are picked for the spokes: at both
speeds a rolling wheel turns 191° a frame, which reads as a slow roll forward. The hull drawn is 1.24 m wide and the
collider 1.8 m, so the wheels show beside it.

## What the frames are held to (`frames.ts`)

Before the taste call is read, the test checks the bake and every frame of every recording. A failure names the
recording and the frame.

- The recording runs from 0.4 s or more before the brake (frame 1: at frame 0 the bake hasn't placed the wheels yet, and
  they are drawn sunk in the floor) until 0.5 s after the car rests (under 0.05 m/s and 0.05 rad/s
  from there to the end of the bake). A car that rolls more than 10% off its speed in the step before the brake, or that
  never rests in its scene's span, fails.
- The car's baked centre, put through the scene's camera, falls on a pixel the renderer's `ids` target gives to the car.
- The car is whole: 8 px or more from every edge. It fills 3% of the frame or more, and two wheels show 60 px or more each.
- The car stands out: 3 px either side of its outline the colours differ by a median of 20 or more, and by 8 or more
  along 85% of it (CIELAB).
- The car is seen moving: every point of the floor's lines within 9 m of the car that isn't covered shows its own line,
  within 1 px of where the bake and the camera put it, with four or more seen, and the lines differ from the floor by 20
  or more.

The three files together stay under 8,000,000 bytes. None of this holds the car to the issue's distances or headings:
AC1, AC3 and AC4 do that, and no other criterion reads a picture.

## The taste call

The test prints each recording's path and SHA-256 and keeps the files in `DEEPBUILD_EVIDENCE_DIR`, or in
`<tmp>/deep-5985-taste-b` when it isn't set. `DEEPBUILD_TASTE_5985` names the record, in the form `scripts/taste.mjs`
reads:

```json
{
  "criterion": "#5985.6ed24aab",
  "verdict": "looks_right",
  "who": "<who made the call>",
  "when": "<an ISO time>",
  "maker": { "agent": { "model": "<model>", "session": "<session>" } },
  "recordings": { "handbrake-turn.apng": "<sha256>", "lockup.apng": "<sha256>", "ice-lockup.apng": "<sha256>" }
}
```

`maker` is `{"person": "<name>"}` or `{"agent": {"model", "session"}}`. No record, or one made on other recordings, reads
`INCONCLUSIVE` and fails the test. `looks_wrong` fails it.

## Surfaces invented here

- The input is declared `inputs.handbrake {kind: "handbrake", targets: ["car"]}` and stamped `{step, kind: "handbrake",
  target: "car", data: {force}}`, as the base spells `brake`.
- The contact materials' names (`tyre`, `road`, `ice`, `shell`).
- The 0.5 s of rolling, and `launch`, `steer` and `handbrake` on one step.
- The scene: floor lines, colours, camera, the drawn car, the spokes, the path, the amber and green lines.
- The recordings' names, their form (APNG, the renderer's pixels re-encoded without loss), and `recordings` in the record
  as file name to SHA-256.
- Every threshold under "What the frames are held to".

No new call or reply field of `deep-physics` or `deep-gpu` is assumed.

## What I looked at

The base refuses the new fields, so a probe outside the repository drew the same scenes at `ee0024e7c9` with them left
out: grip 0.8 of the floor's friction, brakes just under that limit in place of the lockups, and for the handbrake turn a
4,000 N brake on the rear pair and a 2.2 rad/s yaw given at the brake step. **The base's car moves differently from the
one under test**: its wheels roll while it brakes, and its spin is put there by the probe. The probe judges framing,
light and colour, not the motion.

I looked at stills across all three recordings. The car reads against both floors, nose from tail and wheels with their
spokes; the amber line passes under it as the brake goes on; it turns through about a half turn with its path behind it
and stays whole in the frame; and both lockups come to rest with the car over the green line.

The frame checks on the probe's frames, all of them, with no failure:

| | Frames | Car's share, least | Outline, least median | Outline 8 or more apart, least | Line points, least | File |
|---|---|---|---|---|---|---|
| Handbrake turn | 84 | 5.5% | 34.5 | 91.6% | 7 | 1.38 MB |
| Lockup | 75 | 9.6% | 52.5 | 97.6% | 6 | 1.74 MB |
| Lockup on ice | 137 | 9.6% | 66.1 | 99.4% | 6 | 2.91 MB |

Two draws gave the same bytes. Four recordings spoiled on purpose each failed in all three scenes, on seven frames a
scene: the car painted as the floor (its outline), a camera that stays put (the car leaves the frame), a camera 1 m off
the baked one (the lines aren't where the bake puts them) and a floor with no lines.

A copy of the test on the probe's scenes, outside this folder and since deleted, read `INCONCLUSIVE` with no record and
with a record on other hashes, failed on `looks_wrong` and passed on `looks_right`. Those records were made up by the
probe to exercise the reading; none is a taste call. The copy ran before the 1 px allowance on the lines was added; the
frame checks above ran after it.

## Running it

```sh
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run tests/acceptance/5985-redraft-ac8b --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

It needs macOS with a Metal device, `npm ci`, `npm run build --workspaces` (vitest's config loads the built packages) and
Rust. The first run builds
`deep-physics` and `deep-gpu`; the copy above took about 42 s with both built, at a load near 40.

## Not run

- This test at the base commit (`BASE-FAILURE.txt`) and on an implementation.
- The taste call: none is recorded.
