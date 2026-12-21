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

| module | `game3d` | `full` |
|---|---|---|
| core (no module's, or none the set holds) | 12,969,885 | 12,257,622 |
| scene3d | 6,507,863 | 6,566,015 |
| physics | 4,143,689 | 4,412,979 |
| marks2d | 2,724,579 | 2,731,289 |
| motion | 2,195,124 | 2,209,281 |
| logic | 1,139,320 | 1,166,228 |
| input | 261,497 | 261,149 |
| text | 209,676 | 227,287 |
| look | 142,506 | 142,521 |
| sandbox | 139,681 | 139,526 |
| media | 137,707 | 136,704 |
| effects | left out | 1,261,315 |
| net | left out | 496,254 |
| building | left out | 437,517 |
| loop | left out | 359,259 |
| data | left out | 330,277 |
| graph | left out | 246,698 |
| vector | left out | 115,392 |
| geo | left out | 99,401 |
| popup | left out | 61,187 |
| record | left out | 35,243 |
| cells | left out | 33,797 |
| sheet | left out | 14,692 |
| **sum** | **30,571,527** | **33,741,633** |

- **There isn't a quarter to leave out.** The twelve modules `game3d` drops are 3,491,032 B, 10.3% of `full`'s code.
  What a 3D game plays with, and the code every module shares, is the other 90%.
- **A tighter cut wouldn't reach it.** `game3d` still links 1,547,307 B that belongs to modules it leaves out
  (`still_linked`), most of it `effects`, whose renderer draws the sun's shadows. With all of that gone too, its code
  would be 14.0% under `full`'s. With `marks2d` and `media` gone as well, which leaves only what the oval uses, it
  would be 22.5% under.

## How the readings were taken

- **The set.** text, look, marks2d, motion, input, physics, sandbox, logic, scene3d and media: what the web export's
  picker holds the issue's two fixtures to, closed under what each needs. #923's oval takes input, physics, logic
  and scene3d. The walker takes marks2d for its text overlay and media for its sound.
- **The build.** The player's features split into the physics and logic a game steps, the 3D renderer, and the rest,
  so `game3d` links only its own. That split is the commit `record.json` names, and the next one takes it out.
  `full` built with the split differs from `full` built without it by 3 B of code.
- **By module.** Names are kept in one build and stripped in the other. The two builds' code differs by 0.05%.

## What this doesn't show

- The walker fixture wasn't authored, since the gate comes first, and no check ran over the two fixtures. Their modules
  are read from the issue's description, #923's document and the picker's rules in `web.rs`. If the walker used a
  module more, `game3d` would be larger. If it used neither `marks2d` nor `media`, the 22.5% above is the most it
  could save in code.
- `figure` and `game2d` weren't counted by module, and `sets.json` doesn't record it.
- `game3d` was loaded and asked what it holds. No piece was played in it, so its step hashes weren't compared.
- The issue's other criteria (exports that pick the set, its ceiling, two builds alike) are about a shipped set and
  fall away with it.
