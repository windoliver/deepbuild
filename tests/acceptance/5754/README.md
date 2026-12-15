# Blind acceptance tests for #5754: exports draw items dressed by the print look

Written blind, from issue #5754, #5661 which it depends on, the design sections `node scripts/design-section.mjs
--issue 5661` and `--issue 3890` name, and base commit `8b475f2e82`, by a job that never saw an implementation, branch,
PR or session for #5754. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft (design: Dogfooding).

## The surface

#5754's one criterion was moved, word for word, from #5661's AC2, so its proof ID `#5754.21fde2cb` shares the hash of
`tests/acceptance/5661-redraft-ac2/` (`#5661.21fde2cb`). That redraft's surface is the criterion's own: print@1's
shared test scene, each of the fourteen looks, the export against `film2d` at the same frame, compared where a shape
in an unseparated role lies over an ink. This suite keeps it unchanged, under #5754's tag:

- **the frame**: frame 30 at 30 fps; `film2d` with `fps: 30, from: 30, frames: 1, capture: [30]`, the export with
  `frame_rate: [30, 1]` and `range: ["60f", "62f"]`, the literals counted at the scene's own 60 fps (the redraft's
  README has the arithmetic);
- **the region**: the items of an unseparated role later in z-order than the first ink, over the inks, less a 3 px
  edge, at least 2,000 pixels a look, each drawn by `film2d` as a flat black mask;
- **the tolerance**: PSNR-Y 40 dB, the export's `standard` floor, over that region only.

The mill (fill `ground`, stroke `ink`) is such a shape: #5754 finds the export draws it as solid ink, where `film2d`
draws paper with an ink outline, so its foot over the dyke's ink lies in the region.

## Run it

The test imports `../5661/helpers.ts`, so it runs in a tree that holds that folder.

```sh
npm ci   # once, under scripts/lease, if node_modules is missing
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5754 --no-file-parallelism --testTimeout=3600000
npx tsc -p tests/acceptance/5754/tsconfig.json
```

It builds a debug `deep-show` (`--no-default-features --features full`) and a debug `deep-gpu`; both honour
`CARGO_TARGET_DIR`. The folder runs alone by its own `lane.json`: it runs the print pass on the machine's GPU and draws
fourteen 1080p frames each side. A run that finds no GPU for the print pass fails `INCONCLUSIVE:`, never passing.

## Files and criteria

| Criterion | File | Test | Fails at the base on |
|---|---|---|---|
| `#5754.21fde2cb` | `scene-export.test.ts` | each print@1 look's export of the shared scene's frame 30 at 30 fps matches the canvas's `film2d` frame within the export's standard floor where a shape in an unseparated role lies over an ink | the export draws a path with both a fill and a stroke in its stroke role's color, so the mill's foot shows ink where `film2d` shows paper |

`twins.json` names `fill_in_stroke_color` for the criterion: an export that dresses items by the print look but still
paints a filled and stroked path's fill in its stroke role's color. Its `lines.json` is the implementing session's.

## At the base

Not run here. #5754 records the redraft of the same check failing on main at PSNR-Y 5.6–9.7 dB; this test should fail
the same way, each look's problem naming its reading under 40 dB and its worst pixels.
