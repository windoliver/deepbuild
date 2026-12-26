# Blind redraft of #5985's AC8, the taste call

| Criterion | Text (its ID is the first 8 hex digits of the text's SHA-256) |
| --- | --- |
| `#5985.6ed24aab` (AC8, taste) | "Shown to you: a recording of the handbrake turn, the lockup and the lockup on the ice floor, taken by the check run from the renderer's own output, is attached to the PR and shown to you in the session. Whether it looks right is one taste call, recorded; without it the run stays INCONCLUSIVE, never PASS, and no criterion above reads a picture to judge it" |

Drafted at base `ee0024e7c9` by a job that saw no implementation, no other draft of this criterion and no other suite of
this issue. The criterion names no planted program, so there is no `twins.json`.

## What the recordings show

Three animated PNGs at 24 frames a second, each from 0.75 s before the brake goes on until 1 s after the car has come to
rest, whenever the bake says that is:

| File | Scene | Brake at step 240 |
| --- | --- | --- |
| `handbrake-turn.apng` | AC3's: 20 m/s, tarmac | steer 5° and a handbrake of 20,000 N on the rear pair |
| `lockup.apng` | AC1's: 20 m/s, tarmac | a brake of 20,000 N |
| `lockup-on-ice.apng` | AC4's: 10 m/s, the ice floor, whose row with the tyres' material gives 0.1 | a brake of 20,000 N |

Each frame is two of the renderer's own frames of the same moment, one above the other, 800 px wide, every pixel one of
theirs but for a 6 px dark rule between them:

- **Above, beside the car** (800 × 350): a camera that keeps its place beside the car and never turns, so the car's
  heading, its nose dive and its wheels can be read, and the floor's lines pass under it.
- **Below, over the course** (800 × 220): a camera that stands still, framed on the whole path the bake gives, so the
  path, the car's turn along it and how far it takes to stop can be read.

The car is orange with a white nose and a dark cabin set back, so its heading reads in both. Each tyre is black with one
white spoke from its hub, so a rolling wheel's spoke turns from frame to frame and a locked one's stands still. The red
line lies across the floor where the car's centre was when the brake went on; the thin lines are 5 m apart, measured
from it. The ice floor is pale blue, the tarmac grey. At 24 frames a second a wheel at 20 m/s turns 159° a frame and at
10 m/s 80°, so a rolling spoke jumps and never seems to stand.

## The scenes

`scenes.ts`. The issue's fixture car: 1,000 kg on the behavior kit's chassis box (half 0.9 × 0.25 × 2 m), wheels at the
corners of a 2.5 m wheelbase and a 1.6 m track, radius 0.3 m, springs of 2 Hz (rest 0.3 m, travel 0.2 m, damping ratio
0.3, as the kit's), mounted so that the centre settles 0.5 m above the floor, `grip: 1`, `tyre {slide: 0.8}`, and
`contact_material: rubber`, whose `contact_pairs` row with the floor's gives friction 1 or 0.1. The two materials' own
friction is 0.5, so only the row gives those numbers. Front wheels steer; rear wheels drive and take the handbrake.

The car starts at speed with its wheels still, so a tyre slips until it rolls. It is launched again at its speed at
1 s, the recording starts at 1.25 s and the brake goes on at 2 s, when it rolls freely at the speed the issue names.

What is drawn as the car is narrower than its chassis box, so that the wheels show; the box touches nothing.

## What the test holds in numbers

Before the taste call is read, and naming the recording and, for a picture, its frame and which of the two it is:

- **The bake shows the scene.** The car moves at the scene's speed, within 2%, when the brake goes on, and every wheel
  rolls. 0.25 s later the braked wheels' spin rates are 0 while the others roll, and the car still moves at over half
  its speed. It comes to rest inside the bake.
- **Each frame shows the car**, read from the renderer's `ids` and `final` targets: it is cut off at no edge; the
  middle of its pixels lies within 0.5 m of where the bake puts its centre, projected through the camera; it is at
  least 150 px long beside the car and 24 px over the course; 80% or more of its pixels differ by 40 levels or more in
  some channel from the mean of the floor around it; and floor lines cover at least 1% of the picture.
- **The car moves against the floor**: over the course it crosses at least 40% of the picture's width.
- **The three files together are under 8,000,000 bytes**, and the test under 30 minutes.

These say the recordings can be judged. Whether they look right is the taste call's alone.

## What was looked at on the base

The base refuses these worlds, so a probe drew the same scenes, cameras, light and colours with the new fields left out
and stand-in forces: a brake of 7,848 N on tarmac and 785 N on ice, and for the handbrake 5,000 N on the rear pair alone
with a rear `grip` of 0.3. **The base's car moves differently:** its wheels never lock, since their spin follows the
car's travel, and its paths, turns and stopping distances are the stand-in forces', not the issue's. The probe shows
that the pictures can be read. It says nothing about whether the motion looks right.

Read by eye, as exported frames: the handbrake turn before the brake, at four moments of the turn and at rest; the lockup
in the three frames where the car crosses the red line and at rest; and on ice the first frame, one on the red line, one
halfway and one at rest. In all of them the car, its nose, its heading, the near wheels' spokes, the floor's lines and
the red line read clearly, and so does the small car over the course. Where the turned car is seen from its
end, as it is at rest, a wheel's spoke is hidden or edge-on.

| Probe recording | Frames | Bytes | Car's least length, beside and over the course | Least share standing out | Farthest from its place |
| --- | --- | --- | --- | --- | --- |
| `handbrake-turn` | 116 | 1,591,349 | 205 px, 36 px | 94% | 0.22 m |
| `lockup` | 109 | 1,127,165 | 408 px, 65 px | 95% | 0.07 m |
| `lockup-on-ice` | 348 | 3,366,447 | 408 px, 38 px | 96% | 0.10 m |

No probe frame falls short of the numbers above: floor lines cover at least 3.7% of each picture and the car touches no
edge. The three came to 6,084,961 bytes, drawn in about two minutes. As a control, the same frames judged against a bake
moved 1.5 m on past z = 45 m failed in each recording, named by file and frame. The checks on the bake and the reading
of the taste record did not run in the probe.

## The taste call

The files are written to `DEEPBUILD_EVIDENCE_DIR` (else `deep-5985-redraft-ac8a` in the temporary folder), and each path, its
SHA-256, the speed at the brake, and the time and distance to rest are printed. The call is a JSON file named by
`DEEPBUILD_TASTE_5985`, in the form `scripts/taste.mjs` reads:

```json
{
  "issue": 5985,
  "criterion": "#5985.6ed24aab",
  "verdict": "looks_right",
  "who": "who looked, and on whose delegation",
  "when": "2026-12-21T04:00:00Z",
  "maker": { "agent": { "model": "…", "session": "…", "inputs": ["criterion", "files"] } },
  "recordings": { "handbrake-turn.apng": "<sha256>", "lockup.apng": "<sha256>", "lockup-on-ice.apng": "<sha256>" }
}
```

`maker` is `{"person": "<name>"}` or the agent form above. With no record, one by neither, or one on other files, the
test fails with INCONCLUSIVE and lists the three hashes. `looks_wrong` fails it; only `looks_right` passes.

## Surfaces invented here

The world's fields, inputs and rows are the issue's and the design's spelling. Chosen here:

- **A wheel's spin rate** is read at the base's own place, a bake's `vehicles.car[k].wheels.<wheel>.spin_rate`, whatever
  its unit: at most 0.01 is locked, at least 1 rolls (a wheel at 10 m/s turns 33 rad/s, or 16° a step).
- **The input `handbrake`** is declared as `brake` is, `{"kind": "handbrake", "targets": ["car"]}`, and stamped
  `{step, kind: "handbrake", target: "car", data: {force}}`.
- **The recordings' names, two views, colours, 5 m lines and APNG form**, and `DEEPBUILD_TASTE_5985`'s `recordings` map
  from file name to SHA-256.

## How it runs

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 DEEPBUILD_EVIDENCE_DIR=<dir> DEEPBUILD_TASTE_5985=<file> \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run \
  tests/acceptance/5985-redraft-ac8a --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

`lane.json` runs it alone, since it draws on the Mac's GPU.
