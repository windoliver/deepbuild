# Evidence for #2380: a still's color profile applied once at intake

Recorded on 2026-12-14 on the reference Mac18,1 (macOS 27.2.1) by run f2380p. Main is `6530d1ed8`; the head is `8a16c4709` trial-merged with that main as `7567a0089`. The pictures are on `refs/evidence/2380`, listed in `media.json`.

| File | What it is |
|---|---|
| `2380-p3-main-head-system.png` | A 200 × 200 PNG tagged Display P3, drawn by `deep-show run` `eval` with `pixels` on main (left) and on the head (middle), beside macOS's own conversion of the file to sRGB by `sips -m "sRGB Profile.icc"` (right). The top row is six P3 primaries and secondaries, which clip to sRGB's. The bottom row is the AC1 colors. |
| `2380-gamma1-main-head-system.png` | A grey ramp in a PNG with a gamma of 1.0 and no profile, drawn the same three ways |
| `2380-control-main-head-system.png` | The sRGB-tagged 16-color palette grid, drawn the same three ways |
| `main-p3-render.png`, `head-p3-render.png` | The P3 board drawn by `deep-canvas-render render`, GPUI's offscreen Metal renderer that the live view uses, on main and on the head |

## Readings

Pixels are read at each band's center. For each still, `deep-canvas-render render` reads the same values as the snapshot, on both sides.

| Still | Main | Head | `sips` |
|---|---|---|---|
| Display P3, bottom row | (200, 100, 50), (100, 160, 120), (128, 128, 128) | (215, 93, 31), (78, 162, 116), (128, 128, 128) | as the head |
| Display P3, top row | the six primaries and secondaries | the same; `made_by.color` counts 20,000 clipped pixels | as the head |
| Gamma 1.0 ramp at x = 50, 100, 150 | 64, 128, 192 | 137, 188, 225 | as the head |
| sRGB control | the palette | the same, and the asset keeps its hash | the same |

On the head, the converted assets' `made_by.color.from` is `Display P3` and `gamma 1`. The control has no `made_by`, because it is kept as stored.

The shoot is `~/mac-runs/f2380p-shoot.test.ts`, a vitest file copied into each side's clone at `docs/evidence/2380/shoot.test.ts`. It imports the fixtures' builders from `tests/acceptance/2380/helpers.ts` and the drawing calls from `tests/acceptance/1488/helpers.ts`.
