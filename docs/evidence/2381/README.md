# Evidence for #2381: the 3D frames are the same as main's

`deep-gpu` was built at main 91f756592, the merge base, and at 360f4e141, this branch. Each drew the same three scenes, and every frame is the same byte for byte. The commits after 360f4e141 add only this folder.

Both are debug builds on a Mac17,10. No release build and no M3 reference Mac drew them.

## What was compared

| Scene | Drawn as its suite draws it | What of this change it reads | Frames | Pixel hashes equal | PNG bytes equal |
|---|---|---|---|---|---|
| A 10 s orbit of a folded sheet with crease edges | `tests/acceptance/1640` | crease sets in scene3d's memo | 120 | 120 of 120 | 120 of 120 |
| A pile in still water, with shore foam | `tests/acceptance/268` | shore fields in the memo | 1 | 1 of 1 | 1 of 1 |
| A terrain plate with levels | `tests/acceptance/2017` | terrain tiles in the memo | 1 | 1 of 1 | 1 of 1 |

- **The memo still keeps what the static kept.** Over the orbit both builds report the crease set derived once, in frame 0, and never again.
- **Every other field a frame reports is equal**, the foam target's hash and the plate's tile levels among them.
- **The comparison can see a wrong program.** The branch under `--planted crease_below_angle`, another edge set, matches the clean run in 0 of 12 frames.

`compare.txt` is the comparison's own output.

## Pictures

Each strip is the base, the branch, then their difference times 16, where black is equal. The labels are in a bar under the frames.

The orbit's frame 30:

![The crease orbit's frame 30 on the base and on the branch, and their difference](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/2381/crease-orbit-frame30.png?raw=true)

The water's shore:

![The pile's shore foam on the base and on the branch, and their difference](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/2381/water-shore.png?raw=true)

The terrain plate:

![The terrain plate on the base and on the branch, and their difference](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/2381/terrain-plate.png?raw=true)

The control, the clean branch beside the planted one:

![The branch beside the branch under crease_below_angle, and their difference](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/2381/control-planted.png?raw=true)

`crease-orbit.mp4` is the whole orbit in the same three panels, 120 frames at 12 a second. It is H.264, so the stills are the exact record and the video is for the eye.

## How they were drawn

- `render-driver.test.ts.txt` is the driver, run as `tests/_render_2381.test.ts` under vitest and then deleted. It imports the three suites' own helpers for the documents, the looks and the calls, and names the binary with `RENDER_BIN` and the folder with `RENDER_OUT`. The orbit is 120 frames at 12 a second, `targets: ["final"]`, `capture: "every"`.
- `compare.mjs.txt` reads the two runs' replies and files under `RENDER_ROOT`.
- The strips and the video are ffmpeg's `blend=all_mode=difference` of the two sides, times 16, stacked beside them.

## What this doesn't show

- The app's chrome effects, whose manifest now comes from its host: the app was not built on both sides.
- IES tables, the memo's fourth holder: none of the three scenes has such a light.
- The media module's planted program and the document check's pool, which draw nothing.
- `deep-show`'s frames: only `deep-gpu` was built on the base.
