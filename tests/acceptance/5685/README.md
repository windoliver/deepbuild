# Acceptance tests for #5685: the web player and the app's live canvas draw a look's pinned color transform

Written blind, from issue #5685 (scope and four acceptance criteria), the design and base commit `b140150ddc`, by a
job that never saw an implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job (design: Dogfooding).

What was read:

- `docs/canvas-primitives.md`: Look `look@1` (tone mapping, the grade, `color_transform`), the status-color rule,
  Status guard, Export: web player. The issue links no section, so `scripts/design-section.mjs` prints none.
- At the base, for call shapes and the surfaces' facts: `tests/acceptance/3968/`, `464/`, `1719/`, `1042/`, `4744/`,
  `2494/` and `3517/`; `crates/deep-player/src/draw.rs`, `crates/deep-app/src/{canvas_fixture,scene_view,show}.rs`,
  `crates/deep-show/src/scene3d/look.rs`, `crates/deep-show/src/export/{run,web}.rs`,
  `crates/deep-canvas-marks/src/{finish,color_transform}.rs`.

## Run them

```sh
scripts/lease npm ci                         # once, if node_modules is missing
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5685 --testTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5685/tsconfig.json
```

`web.test.ts` builds `deep-show` (full features, #464's `useBins`) and needs Google Chrome (`CHROME_BIN`, else the one in
`/Applications`). `canvas.test.ts` also builds `cargo build --locked --release -p deep-app --bin deep-app --features
canvas-fixture` and needs an unlocked screen. Off macOS, with the screen locked, with no WebGPU adapter in headless
Chrome or with no frame drawn by the window, a test fails `INCONCLUSIVE:`; a missing still, slot, reason field or
planted program fails `BLOCKED:`. Neither passes.

## The surface under test

| Surface | What this suite sends | What it reads back | Criteria |
|---|---|---|---|
| `deep-show run`, `deep_show` | the scene, its look by asset, the look and the LUT in the evidence store by SHA-256, `t: "0s"`, `size`, `include: ["issues", "pixels"]` | `snapshots[0].sha256`: the app's own still | AC1, AC2, AC4 |
| `deep-show run`, `export` | `{"call": "export", "doc", "out", "video": {"codec": "web"}, "track": []}` (#172's, #1042's) | `outcome`, `code`, and whether `out/index.html` exists | AC1, AC3, AC4 |
| the exported page | served over loopback, opened in headless Chrome with WebGPU | `deep-player`'s `ready`; its canvas's own pixels (`toDataURL` in the task that set `currentTime` to 1 and back to 0) | AC1, AC4 |
| `deep-app --canvas <scenario.json>` (#1485, #2494) | `evidence`, `window`, `run_ms`, `capture_ms`, `out` and one revision whose one layer names the scene by its hash (`presented.layers[].scene`) | `frames[].slots[].pixels`, the slot's own bytes, and `frames[].reasons[].reason` | AC2, AC3, AC4 |

Planted programs, both named by the issue:

| Name | Reached by | The wrong program | Fails |
|---|---|---|---|
| `web_transform_dropped` | `planted` of the `deep-show run` scenario whose export writes the page | a page that draws the look without its transform | AC1's check, on the pixels |
| `drops_color_transform` | `DEEP_CANVAS_PLANT` of `deep-app --canvas` | a live canvas that draws the look without its transform | AC2's check, on the pixels |

The base ignores an unknown `DEEP_CANVAS_PLANT` and is itself that wrong program, so the app's twin test first holds the
shipped app to criterion 2 (the run AC2's test makes, kept) and fails when that fails.

## Fixtures (`helpers.ts`)

- **The scene**: three boxes on a slab under a sun with no shadow, 480 × 360, still over its 4 s, binding no status.
- **The look**: a physical look on a paper ground, exposure 0.6 EV, tone map `filmic`, a grade with slope, power and
  saturation, and the LUT; `samples` 1 live and 1 exported, so the still and a live frame sample edges alike.
- **The LUT** (`PASTEL`): 33³, each channel lifted to a range of its own above 0.25 linear with a small two-channel
  ripple. Every role it draws, lit or unlit, lands at least 0.17 in OKLab from all nine status colors, so no status
  guard could touch a compared pixel.
- **No stage can hide.** AC1's test also takes the app's still of the scene with each of the four stages dropped in
  turn, and requires each to differ from the full still by more than 2 code values on more than half the pixels. A
  surface that drops one can't come within 1% of the still. AC2's test requires the LUT to show in the still at the
  slot's size.
- **The refused LUTs**: a hash no store holds (`asset_missing`), and the LUT with `NaN` at grid point (16, 16, 16)
  (`color.lut_invalid`).

## Criteria to tests

| Criterion | Test (file) | What it asserts |
|---|---|---|
| AC1 `#5685.cb98104d` | `web.test.ts`, first | the page's frame at 0 s against the app's still at 0 s: at least 99% of pixels within 2 code values in each of R, G and B |
| AC2 `#5685.c1f3d30b` | `canvas.test.ts`, first | the slot's bytes against the app's still at the slot's size, to the same tolerance |
| AC3 `#5685.136db695` | `web.test.ts`, second | each refused LUT: the export's `code` is the intake's and `out/index.html` isn't there |
| AC3 | `canvas.test.ts`, second | each refused LUT: a painted reason holds the intake's code, and no frame has a slot for the layer |
| AC4 `#5685.95a8f4cd` | `web.test.ts`, third; `canvas.test.ts`, third | the planted page and the planted canvas each fail that comparison, naming the pixels |

## Readings where the issue leaves a choice

- **"The app's own still"** is the snapshot `deep_show` returns for the same document, time and size.
- **The live canvas's frame** is the GPU-layer slot's bytes, not the window's capture, which the display's color
  space changes. #2494 already proves the window shows the slot.
- **The documents of AC3** are stored revisions (`docs[<id>].document`), so the export has a revision to refuse whether
  or not showing it first makes one.
- **"Shows the reason with that code"**: a reason the panel paints contains the code; the words round it are free.

Not tested, because no criterion asks: `asset_mismatch`, `color.lut_size_cap` and `color.ambient_config_refused` on these
two surfaces, the order of the stages apart from the pixels, and the in-code error for a look read without its asset.
