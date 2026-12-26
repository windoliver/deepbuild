# #1616 evidence: a game-ready car from `asset.game`

Recorded on this Mac on Dec 24, 2026. The car is an open beach buggy that `buggy.mjs` draws from formulas, and `fleet.mjs` draws six more vehicles the same way, so nothing here is a third party's model. Each went through `asset.game`'s vehicle class on a real hub, as one job by hash, and every picture draws the set that job returned. The four in `newcomers-1616` are the exception, described below.

| File | What it shows |
|---|---|
| `vehicle-1616.mp4`, `vehicle-1616.gif` | the three clips below, one after the other. The GIF is 1,000 px wide and plays on the PR |
| `fleet-1616.mp4`, `fleet-1616.gif` | a motorbike, a trike, a sedan, a flatbed truck with three crates, an eight-wheeled carrier and a tractor, driven over the same bumps, each on the vehicle body its set carries. The motorbike's roll is locked in this shot, since nothing in the scene balances it |
| `fleet-levels-1616.png` | the four levels of detail of those six |
| `newcomers-1616.mp4`, `newcomers-1616.gif` | a fire engine, a school bus, a race car and a monster truck. First what two of them collide with, on main's physics module and on this change's, then all four driven over the bumps |
| `newcomer-hulls-1616.png` | one frame of that first part |
| `driving-1616.png` | the buggy driven over three bumps and through two bends on the vehicle body the set carries. Each wheel is a node of its own, placed by that body's `pose` output |
| `hub-1616.png` | the same document shown by a real hub at 2, 4 and 5.6 s, where the scene's own logic item works the pedals and the steering wheel |
| `window-1616.mp4`, `window-1616.gif` | the same drive in the app's own window, its poses written as keys, then the four vehicles of `newcomers-1616`. That window draws `scene3d` and `motion` but no `physics` or `logic`, on main as here: it answers the drive's own document with "Can't draw logic here" |
| `web-1616.mp4`, `web-1616.gif` | the same drive exported to a web page and opened in headless Chrome: main's web player refuses it and leaves the page black, and this change's plays it |
| `race-1616.mp4`, `race-1616.gif` | the race car, the sedan, the buggy and the monster truck racing round an oval by the race logic of #5990, each colliding as the shape its own set carries. Main refuses the document, since a race read its world without the stored files |
| `realtime-1616.mp4`, `realtime-1616.gif` | the sedan's drive and then the race, each exported to a web page and played in Chrome as time passes: before, when every picture read each stored car again, and now |
| `match-joins.png` | a networked match with a truck on its table: the app plays one side and an exported page in Chrome the other. Before, the page refuses to join; now it joins |
| `typed-radius-1616.png` | the same drive twice: with the radius measured from the drawn wheel (0.360 m), and with 0.25 m typed for the front left wheel, which then runs through the road |
| `keyed-1616.png` | a shot keyed by hand, with no physics, at the right rate and at half of it. A white stripe lies on the road every wheel turn |
| `levels-1616.png` | the four levels of detail side by side |
| `hulls-1616.png` | the hulls the buggy's body collides with: 2 from main's physics module, where 15,965 of 20,480 rays miss the drawn body by over 1 mm, and 6 from this change's, where none does |
| `crowned-1616.png` | a cabin on a hull, every panel with 3 cm of crown, and the hulls it collides with: 2 from main's module, where 20,443 of 20,480 rays miss by over 1 mm, and 4 from this change's, where none does (#6272) |
| `first-frame-1616.png` | the first frame of the drive, before and after #6269. Before, a car standing on its springs was drawn for one frame with its wheels 6 cm down in the road |

`media.json` lists each with the commit on `refs/evidence/1616` that holds it.

## What the hub said

| Mesh | Answer |
|---|---|
| the buggy | `done`, no finding. Triangles by level: 8,892, 4,362, 2,424 and 980. Each wheel measures 0.360 m, its pivot under a micrometre off its axle |
| each of the six other vehicles | `done`, no finding |
| the buggy with its wheels merged into its body | `failed`, `vehicle.parts` |
| the buggy on a hub planted to type a radius | `failed`, `wheel.physics` |

```text
vehicle.parts: the asset buggy has the parts body, glass, light_fl, light_fr, light_rl, light_rr, interior, fenders, bars, and its recipe needs 4 parts wheel_*, where it has 0; it comes from the input mesh, given by hash. Fix: Run a separate job on the mesh first, which splits each wheel, the glass and the lights from the body as nodes named by role, and give this recipe what it makes.

wheel.physics: the wheel wheel_fl of buggy_LOD0 has the physics radius 0.25 m and the drawn radius 0.36 m, more than 1% apart; the physics radius comes from asset-vehicle@1.0.0, this job's own tool. Fix: Take each physics wheel's radius, mount and cylinder from the drawn wheel, never by hand.
```

## The six other vehicles

They were drawn after the tool was written, to find what a passing suite had missed. Main's and this change's physics modules each built the hulls of every body and cast the check's 20,480 rays at them.

| Vehicle | Wheels | Triangles by level | Rays over 1 mm off, on main | Now |
|---|---|---|---|---|
| Motorbike | 2 | 3,768, 1,784, 1,318, 526 | 11,651 | 0 |
| Trike | 3 | 5,000, 2,496, 1,436, 420 | 0 | 0 |
| Sedan | 4 | 24,178, 6,614, 3,300, 624 | no answer: the module stops at `unreachable` | 0 |
| Flatbed truck | 6 | 8,472, 4,226, 2,528, 544 | 0 | 0 |
| Eight-wheeled carrier | 8 | 11,072, 5,518, 3,246, 676 | 100 | 0 |
| Tractor | 4 | 6,056, 2,990, 1,988, 438 | 12,772 | 0 |

## Four more, after main's last merges

Drawn on the evening of December 23 and made with main merged in at `8cc4bb8877`. The tool found nothing wrong with any of them. Over 8 s of driving, every tyre stays within 5 mm of the road on the flat and rises 63 to 66 mm over the 60 mm bumps.

| Vehicle | Wheels | Triangles by level | Rays over 1 mm off, on main | Now |
|---|---|---|---|---|
| Fire engine | 6 | 9,340, 4,656, 2,834, 958 | 0 | 0 |
| School bus | 4 | 6,154, 2,994, 1,828, 416 | 0 | 0 |
| Race car | 4 | 6,720, 3,350, 2,080, 752 | 10,930 | 0 |
| Monster truck | 4 | 6,510, 3,222, 2,382, 770 | 17,087 | 0 |

They went through the vehicle tool and its checks directly, not through a hub. They were drawn and filmed once by hand, and `record.test.ts` makes neither.

## What `wheel.roll` said of the keyed shot

At the right rate: `PASS`, 4 wheels on 90 frames each, none off. At half the rate: `FAIL`, one finding a wheel. The first:

```text
at 0.000 s the wheel wheel_fl turns 2.094 rad/s, which rolls its 0.360 m radius 0.754 m/s forward, while its hub goes 1.508 m/s over the ground; a wheel that touches the ground rolls within 2% of its hub's speed
```

## How the pictures were made

- `record.test.ts` runs the recipe on a real hub: the buggy, the six other vehicles, the buggy with its wheels merged into its body, and the buggy on a hub planted to type a radius (`game-types-wheel-radius`). It then judges the keyed shots with `deep-show` and draws every scene in `scenes.ts` with `deep-gpu`.
- The left half of `first-frame-1616.png` was drawn once from the same document by `deep-gpu` as it was before #6269, and `shoot.mjs` lays it beside this run's frame. `record.test.ts` doesn't make it.
- The left half of `web-1616` was taken once by hand: the page main's web player shows of the same export. Its `player_bg.wasm` starts with SHA-256 `5c59011e`. `record.test.ts` steps the right half through its frames, 15 a second.
- `deep-gpu` takes a world's inputs from the call, so the films pass the same input track the scene's logic item fires. The hub needs no such help: it runs the logic item itself.
- The keys in the window's document are the poses the physics module bakes for the drive, 30 a second. At 0, 2, 4 and 5.6 s the renderer drew that document and the drive's own to the same pixels, checked once by hand.
- `window-1616` shows the app's own window, drawn off screen and photographed at each moment of the drive, 10 a second, so a locked screen doesn't stop it. That was done once by hand, on the app built with this change. `record.test.ts` films the window on screen instead, and skips that as `BLOCKED` while the screen is locked.
- `race-1616` was exported once by hand by `deep-show`, built with this change, as pictures, 30 a second, with the captions written outside them. The race logic, its drivers and the oval are #5990's, from its own suite. The cars, the painted track and the camera are not.
- `realtime-1616` was recorded once by hand. Each page was exported by `deep-show`, before and after a stored file was read once, and played from its start at 960 × 540 in headless Chrome, which handed over every picture it put on screen with its time. The film holds each picture until the next. Other builds ran on the Mac all the while.
- `match-joins.png` was taken once by hand: the same piece exported by `deep-show` before and after a page's match took the form the piece draws, joined from headless Chrome through a real relay while the app played the other side. The truck is a static body shaped by its stored mesh, and the red and blue bars are driven by the score. The white box is the ball: a match draws what its logic writes, and the ball's own pose isn't drawn there, on main as here.
- `road-page.png` was taken once by hand on December 25: the sedan, set rolling at 8 m/s along main's `road@1` over a rise, on ground that `meets` the road. The road and the ground are shapes built from the items that draw them. `deep-show` exported it, and the pictures are its page in headless Chrome at 0, 2.5 and 3.9 s, where the world's step hashes are the native physics module's.
- `levels-1616.png` and `fleet-levels-1616.png` were drawn before the wheels at LOD 3 carried normals of their own. Drawn again since, at 640 × 360, under 1% of the pixels move, by at most 4 of 255.
- `shoot.mjs` lays the frames out and writes the captions outside the picture.
