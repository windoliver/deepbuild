# #6113 evidence: the app window draws the storybook castle's sparkle trail

Recorded on the reference Mac (Mac18,1, Apple M6, AC power) by `record.test.ts`, at main 514014dfdb, which holds PR 6124. A real hub presents `packs/examples/storybook-castle.json` in one panel and pauses its playhead at 6 s. The app's canvas then opens in its real window (`deep-app --canvas`, the canvas-fixture build), 640 × 400 pt at scale 2. The app captures the window's drawable as the compositor received it. The recorder does the same again for the castle with its `particles@1` item removed, which is AC1's twin.

| Castle at 6 s in the app window | The same castle without its sparkle trail |
|---|---|
| ![castle](https://github.com/windoliver/deepbuild/blob/0ee6154cbab6c5dc2d3783ce328f86dc9b7fa33c/docs/evidence/6113/app-window-castle-6s-after.png?raw=true) | ![no trail](https://github.com/windoliver/deepbuild/blob/0ee6154cbab6c5dc2d3783ce328f86dc9b7fa33c/docs/evidence/6113/app-window-castle-no-trail-6s-after.png?raw=true) |

- **AC1: 298,194 of 1,024,000 px differ, by up to 231 codes, against at least 200.**
  - 20,455 px differ by more than 32 codes, all within x 445–791, y 294–718, the trail's arcs over the castle front.
  - The rest change by a few codes: 146,144 px by 1–2 codes and 81,904 by 3–8.
- **Both documents were presented with no notices.** The hub's reply names no `unknown_kind`.
- **There is no frame-to-frame noise to subtract.** Each window capture equals the render-back at the same size byte for byte, and a frame draws the same bytes each time (ADR 0105).

## Run it again

```
scripts/lease cargo build --locked --release -p deep-app --bin deep-app --features canvas-fixture
scripts/lease cargo build --locked --bin deep-show
scripts/lease cargo build --locked -p deep-hook --bin deep-hook
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root docs/evidence/6113 --testTimeout=3600000
```

The recording writes to the temp folder's `deep-6113-evidence`: both window pictures, both render-backs and `record.json`.
