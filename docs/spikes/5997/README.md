# Spike #5997: does a player set for 3D games save a quarter of `full`?

Issue #5997 asks for a fourth web player set, `game3d`, and measures it first: if it isn't at least 25% under
`full`, the issue closes with that number and the set doesn't ship. This spike built it from main at `ee0024e7c9`.
The program is in [`spikes/5997/`](../../../spikes/5997/README.md) and every number below is in `record.json`, or
worked from it. The proof is `tests/acceptance/5997/`, written blind from the issue.

**It doesn't. `game3d` is 8.6% under `full`, so it isn't shipped.**

| | `game3d` | `full` | under `full` |
|---|---|---|---|
| compressed (Brotli 11, WebAssembly and glue) | 8,360,157 B | 9,151,059 B | 8.6% |
| WebAssembly | 38,598,464 B | 42,170,180 B | 8.5% |
| code, function bodies | 30,557,219 B | 33,726,708 B | 9.4% |

A quarter under this `full` is 6,863,294 B. `game3d` is 1,496,863 B over that. The issue read `full` at 7,124,310 B;
it has grown 28% since.

## Where the bytes are

Code bytes by module, each counted on a build that keeps its function names:

| module | `figure` | `game2d` | `game3d` | `full` |
|---|---|---|---|---|
| core (no module's, or none the set holds) | 5,520,408 | 10,123,120 | 12,969,885 | 12,257,622 |
| scene3d | left out | left out | 6,507,863 | 6,566,015 |
| physics | left out | 4,216,297 | 4,143,689 | 4,412,979 |
| marks2d | 2,593,609 | 2,680,248 | 2,724,579 | 2,731,289 |
| motion | 1,998,865 | 2,095,908 | 2,195,124 | 2,209,281 |
| effects | left out | left out | left out | 1,261,315 |
| logic | left out | 1,140,032 | 1,139,320 | 1,166,228 |
| net | left out | left out | left out | 496,254 |
| building | left out | left out | left out | 437,517 |
| loop | left out | left out | left out | 359,259 |
| data | 329,581 | 344,198 | left out | 330,277 |
| input | 254,490 | 260,960 | 261,497 | 261,149 |
| graph | left out | left out | left out | 246,698 |
| text | 160,755 | 177,869 | 209,676 | 227,287 |
| look | 135,967 | 140,906 | 142,506 | 142,521 |
| sandbox | left out | 139,235 | 139,681 | 139,526 |
| media | left out | left out | 137,707 | 136,704 |
| vector | left out | left out | left out | 115,392 |
| geo | 88,036 | 88,377 | left out | 99,401 |
| popup | left out | left out | left out | 61,187 |
| record | left out | left out | left out | 35,243 |
| cells | left out | left out | left out | 33,797 |
| sheet | left out | left out | left out | 14,692 |
| **sum** | **11,081,711** | **21,407,150** | **30,571,527** | **33,741,633** |

- **There isn't a quarter to leave out.** The twelve modules `game3d` drops are 3,491,032 B, 10.3% of `full`'s code.
  What a 3D game plays with, and the code every module shares, is the other 90%.
- **A tighter cut wouldn't reach it.** `game3d` still links 1,547,307 B that belongs to modules it leaves out
  (`still_linked`), most of it `effects`, whose renderer draws the sun's shadows. With all of that gone too, its code
  would be 14.0% under `full`'s. With `marks2d` and `media` gone as well, which leaves only what the oval uses, it
  would be 22.5% under.

## The two games, played

Both of the issue's games were written and played, to check that the measured set is the right one. The app was built
with `game3d` added to its list of sets, in a scratch checkout of the measured commit. `played.json` holds the results.

| | #923's oval | the walk over the hills |
|---|---|---|
| set the app's picker chose | `game3d` | `game3d` |
| modules the picker found past `figure`'s | logic, physics, scene3d | logic, media, physics, scene3d |
| steps read in each player | 1,321 | 601 |
| steps that differ from the app, `game3d` and `full` | 0 and 0 | 0 and 0 |
| steps that differ with the first input a step late | 1,314 | 540 |
| pictures that differ between `game3d` and `full` | 0 of 331 | 0 of 301 |
| exported folder, `game3d` and `full` | 13,269,320 and 14,405,181 B | 14,516,664 and 15,652,525 B |

- **The set is right and it works.** The picker chose `game3d` for both games with nothing refused, and at every step
  the world's and the logic's hash equal the app's in both players. The late input shows the comparison can fail.
- **Size is what fails.** A game exported in `game3d` is 7% to 8% smaller than in `full`, not a quarter.
- **Watch them**, `game3d` beside `full`: [the oval](https://github.com/windoliver/deepbuild/blob/819f38071799b79f5191a916a1d35ac7d9c7b8dc/docs/evidence/5997/oval-game3d-beside-full.mp4?raw=true) and
  [the walk](https://github.com/windoliver/deepbuild/blob/819f38071799b79f5191a916a1d35ac7d9c7b8dc/docs/evidence/5997/walker-game3d-beside-full.mp4?raw=true).

## How the readings were taken

- **The set.** text, look, marks2d, motion, input, physics, sandbox, logic, scene3d and media: what the web export's
  picker holds the issue's two games to, closed under what each needs. #923's oval takes input, physics, logic and
  scene3d. The walker takes marks2d and text for its text overlay and media for its sound.
- **The oval.** #923's world, kart and line, with visible road, gates and kart. Two sliders drive it, not #923's pad.
  Its gates are sensors held over the wheels, since a wheel's ray rides up on a sensor that reaches the road (#6210).
- **`figure` and `game2d`.** Built and counted the same way at the same commit, so all four sets can be compared.
- **The builds repeat.** Built again in another checkout, `full` came out byte for byte the same, and `game3d` the
  same size; its first build's hash wasn't kept.
- **The build.** The player's features split into the physics and logic a game steps, the 3D renderer, and the rest,
  so `game3d` links only its own. That split is the commit `record.json` names, and the next one takes it out.
  `full` built with the split differs from `full` built without it by 3 B of code.
- **By module.** Names are kept in one build and stripped in the other. The two builds' code differs by 0.05%.

## What this doesn't show

- The walker is a new game written for this measurement. A game that uses a module more would need a larger set.
- The issue's other criteria (a shipped set's record, its ceiling, and the planted faults that guard them) are about a
  set that ships, and fall away with it.
