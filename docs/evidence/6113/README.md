# #6113 evidence: the app window draws the storybook castle's sparkle trail

Recorded on the reference Mac (Mac18,1, Apple M6, AC power) by `record.test.ts`, twice. BEFORE ran at main fa4e657bee, just before PR 6124. AFTER ran at main 514014dfdb, which holds PR 6124. A real hub presents `packs/examples/storybook-castle.json` in one panel and pauses its playhead at 6 s. The app's canvas then opens in its real window (`deep-app --canvas`, the canvas-fixture build), 640 × 400 pt at scale 2. The app captures the window's drawable as the compositor received it. The recorder does the same again for the castle with its `particles@1` item removed, which is AC1's twin.

| BEFORE: castle at 6 s in the app window | AFTER: castle at 6 s in the app window | AFTER: the same castle without its sparkle trail |
|---|---|---|
| ![before](https://github.com/windoliver/deepbuild/blob/1e78e8a2f047996449937110eb0f975b1a9efe55/docs/evidence/6113/app-window-castle-6s-before.png?raw=true) | ![castle](https://github.com/windoliver/deepbuild/blob/0ee6154cbab6c5dc2d3783ce328f86dc9b7fa33c/docs/evidence/6113/app-window-castle-6s-after.png?raw=true) | ![no trail](https://github.com/windoliver/deepbuild/blob/0ee6154cbab6c5dc2d3783ce328f86dc9b7fa33c/docs/evidence/6113/app-window-castle-no-trail-6s-after.png?raw=true) |

- **BEFORE, the window left the trail out.** Its castle is byte-identical to the castle without its trail (sha256 190ef6afd86c, on both sides), and the hub named `particles@1` as `unknown_kind`. The render-back BEFORE did draw the trail (7f9a62a2ef30, the same bytes as AFTER's window), which is the gap #6113 reports: the render-back drew it and the window did not.
- **AC1, AFTER: 298,194 of 1,024,000 px differ, by up to 231 codes, against at least 200.**
  - 20,455 px differ by more than 32 codes, all within x 445–791, y 294–718, the trail's arcs over the castle front.
  - The rest change by a few codes: 146,144 px by 1–2 codes and 81,904 by 3–8.
- **AFTER, both documents were presented with no notices.** The hub's reply names no `unknown_kind`.
- **There is no frame-to-frame noise to subtract.** AFTER, each window capture equals its render-back byte for byte. The no-trail twin's picture is byte-identical across both builds, and a frame draws the same bytes each time (ADR 0105).

## Run it again

```
scripts/lease cargo build --locked --release -p deep-app --bin deep-app --features canvas-fixture
scripts/lease cargo build --locked --bin deep-show
scripts/lease cargo build --locked -p deep-hook --bin deep-hook
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root docs/evidence/6113 --testTimeout=3600000
```

The recording writes to the temp folder's `deep-6113-evidence`: both window pictures, both render-backs and `record.json`.
