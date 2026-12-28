# #1933 evidence: the baked arm and head, played where no constraint of ours exists

Recorded on this Mac at this PR's head. `record.test.ts` builds AC1's figure and document and exports it twice with `targets: joints` at `sample: 120`: once with its `reach` and `look` constraints, and once without them. It also draws the document through deep-show's own `png_seq` export at 30 frames a second.

## The figure

The skeleton, the `hold` clip, the cup's and the subject's channels and both constraints are the blind suite's own (`tests/acceptance/1933/helpers.ts`). Only what is drawn differs, so the motion reads as an arm and a head:

- **Arm.** The upper arm, forearm and a flat hand are boxes from joint to joint. The flat hand shows the clip's wrist twist.
- **Head.** A neck, a head, and a nose along +Z, the look axis.
- **Cup.** A 6 cm red box instead of 2 cm. The subject the head follows passes in front of the camera, out of frame.
- **Ground.** A floor under the arm, in both the drawn and the exported document. Only the drawn document has a sky and a sun, because a sun would be written into the file as a `KHR_lights_punctual` light.

Each export also asks for a `carry` clip with `targets: transforms` over the same span, so the file moves the cup and the subject too. The receipt bakes `act` only: `baked: {act: {samples: 241, constraints: [constraints/reach, constraints/look]}}`.

## What the pictures show

![Keys 0, 120 and 236](https://github.com/windoliver/deepbuild/blob/f57c2e62c710613a174c3f10594016dabce2008f/docs/evidence/1933/bake-1933-stills.png?raw=true)

[bake-1933.mp4](https://github.com/windoliver/deepbuild/blob/f57c2e62c710613a174c3f10594016dabce2008f/docs/evidence/1933/bake-1933.mp4?raw=true) plays 60 frames, one every 1/30 s of document time, at half speed, three times. [bake-1933-frame.png](https://github.com/windoliver/deepbuild/blob/f57c2e62c710613a174c3f10594016dabce2008f/docs/evidence/1933/bake-1933-frame.png?raw=true) is its frame at 1 s.

All three panels use the same camera:

1. **deep-show.** The document drawn by deep-show, with its constraints solved live.
2. **After.** The exported `.glb` imported by a stock glTF importer in a desktop 3D app, which knows no constraint of ours. The file carries only glTF's own animation channels and no extension.
3. **Before.** Main's `deep-show` (`d957bed317`) asked for the same export. It refuses `sample: 120` (`bad_gltf`: it reads `sample` only as `[num, den]`). Asked at `sample: [120, 1]`, it ignores `targets: joints` and writes both clips as transforms. The cup moves, and the arm and head hold their rest.

The player measures the numbers under its two panels itself, at each of the file's 241 keys:

- **Wrist to cup.** The distance from the wrist joint's world position to the cup's, both as the player animates them.
- **Elbow.** The angle between the upper arm and the forearm, beside the closed form 180° − acos((a² + b² − d²) ÷ 2ab).
- **Head.** The nose's yaw, beside the limited look: atan2 of the subject's offset, held within ±30°.

| Over all 241 keys, in the player | After | Before (main) |
|---|---|---|
| Wrist to cup, at most | 0.00011 mm | 200 mm |
| Elbow, off the closed form at most | 0.000025° | 101.537° (the arm never bends) |
| Head, off the limited look at most | 0.0000095° | 30° (the head never turns) |

## Run it again

```
scripts/lease cargo build --locked --bin deep-show --no-default-features --features full
DEEP_1933_BASE_SHOW=<main's deep-show> node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root docs/evidence/1933 --testTimeout=3600000
```

The recording writes to the temp folder's `deep-1933-evidence`: `baked.glb`, `passed.glb`, main's `base-own.glb`, deep-show's frames under `ours`, and `record.json` with every receipt. Play each `.glb` in a glTF player with the camera `record.json` names, write its frames and readings under `player/<name>`, and run `node docs/evidence/1933/shoot.mjs base`. It composes the pictures and the video with #3807's `compose.swift` and ffmpeg. The player script isn't kept here: it drives one desktop app's scripting API.
