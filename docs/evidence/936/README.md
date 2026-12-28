# #936 evidence: the game-ready sets, drawn in the app's window

Recorded on this Mac at `c8ead62158`. `record.test.ts` makes six sets with `asset.game` on a real hub, from the blind suite's fixtures (`tests/acceptance/936-redraft-b`). It presents one 3D document for each panel, and opens the app's canvas in its real window (`deep-app --canvas`). The app captures the window as the compositor received it, 12 times a second.

`paintedCrate` is the one mesh that isn't the blind suite's. It is the suite's 48,000-triangle crate with a 512 px plank texture, its seams on the crate's edges.

![The app's window, 3.32 s after the doors' playhead was set to 0](https://github.com/windoliver/deepbuild/blob/9c0be74255c80fbb1883cb09d1214fad49985750/docs/evidence/936/app-936.png?raw=true)

[app-936.mp4](https://github.com/windoliver/deepbuild/blob/9c0be74255c80fbb1883cb09d1214fad49985750/docs/evidence/936/app-936.mp4?raw=true): the window for 9 s, while both doors swing from −90° to 90° and back.

## What the recording shows

| Panel | Criterion | The app's window | Render-back |
|---|---|---|---|
| The 48,000-triangle crate as given, then its three LODs | AC1 | `81182d3e6bf2` | `81182d3e6bf2` |
| The same crate with a plank texture | the texture fix | `7d84c81d7a53` | `7d84c81d7a53` |
| A crate of three materials, then baked into one atlas | AC4 | `9b704fd5a9c6` | `9b704fd5a9c6` |
| A courier made facing −X, then the set turned to +Z | AC2, AC3 | `9ab4fd9d62d2` | `9ab4fd9d62d2` |
| The courier on the capsule's footprint, 0.213 m, inside the one its T-pose bounds would give, 0.902 m | AC2 | `97b8fa9fbad1` | `97b8fa9fbad1` |
| Two doors on the same hinge, the first with its origin on the hinge and the second at its centre | AC6 | `634457f02d98` | `634457f02d98` |

- **Every panel equals render-back's frame by pixel hash.** The hash is the window's 960×540 px cell in the last frame, with the doors back at −90°, which is also where render-back draws them at 0 s. [app-936-vs-render-back.png](https://github.com/windoliver/deepbuild/blob/9c0be74255c80fbb1883cb09d1214fad49985750/docs/evidence/936/app-936-vs-render-back.png?raw=true) puts the five still pairs side by side.
- **The door whose origin is on its hinge clears its frame through the swing.** The one whose origin is at its centre goes through its jamb.
- **AC5 has no panel.** It is a verdict on a 6.2-head character, which only the suite reads.

## What it found

- **White LODs.** The first recording, before `c8ead62158`, drew the baked crate's LOD 1 and 2 white: [before-fix-936.png](https://github.com/windoliver/deepbuild/blob/6fb8399cf897b8f79bb69725732306615ea4c2e4/docs/evidence/936/before-fix-936.png?raw=true). `simplify` and `remesh` drop a mesh's images (#5935), and `asset.game` passed that on as done. Every level now shares LOD 0's image, and the check fails a set that names a texture it doesn't hold.
- **A refused texture seam.** A first plank texture had seams across the crate's flat sides, and `unwrap.charts` refused it. That is #5942, still open.

## Run it again

```
scripts/lease cargo build --locked --release -p deep-app --bin deep-app --features canvas-fixture
scripts/lease cargo build --locked --bin deep-show
scripts/lease cargo build --locked -p deep-hook --bin deep-hook
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root docs/evidence/936 --testTimeout=3600000
node docs/evidence/936/shoot.mjs
```

The recording writes to the temp folder's `deep-936-evidence`. `shoot.mjs` composes its pictures and video under `out`, with #3807's `compose.swift` for the captions and ffmpeg for the video. The second test needs an unlocked screen.
