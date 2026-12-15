# Acceptance tests for #3989: the nine-slice image frame `nine_patch@1`

Written blind from issue #3989 (its Scope, Fields, "It can never" line, design line, four acceptance criteria and Proof
section), the owner's surface contract for it, and base commit `ae97037c24` ("Merge pull request #5667"). No
implementation existed or was read, and no other worktree, branch or pull request. The implementer doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). The issue's upstream tests
are ported by another blind job into `tests/acceptance/3989-oracle/`, which this suite never read.

## What was read

- The issue (`gh issue view 3989`) and `node scripts/design-section.mjs --issue 3989` (Control).
- `docs/canvas-primitives.md`: Image `image@1`, Frame and group `frame@1`, `group@1`, Auto layout.
- AGENTS.md and `docs/adr/0001-code-carries-no-comments.md`.
- At the base, only for how surfaces are driven: the suites `375/` (`deep-layout solve`, its documents, hug and
  `min`), `269/` and `458/pairs/` (`deep-gpu run`'s `layers` by `vello_cpu` and `gpu_layer`, `--planted`), `467/`
  (helpers: PNG reading and writing, `check`, `layers` replies), `536/` and `2385/` (`deep-canvas-render check` and its
  issues, `twins.json`, `lane.json`), `1653/` (the store's layout), `3969/` (a criterion's planted twin);
  `crates/deep-canvas-marks/src/main.rs` and `layout.rs`, `crates/deep-canvas-marks/src/scene/placed.rs` (`image@1`),
  `crates/deep-gpu-layer/src/marks2d_call.rs` (`layers`, `evaluate`, `side`, `draw2`) and `main.rs` (`--planted`),
  `crates/deep-marks-render/src/lib.rs` (`check`, the look) and `asset.rs` (the store), `scripts/proof-change.mjs`
  (`criterionId`), `scripts/proof-runs.mjs` and `scripts/twins-lint.mjs` (twins), `scripts/alone-lint.mjs`,
  `scripts/lanes-lists.mjs` (`lane.json`), `scripts/lease` and `scripts/throttle.mjs`.

## Criteria to tests

| ID | Criterion | Test | Surface |
|---|---|---|---|
| `#3989.87f39e2a` | AC1: minimum size `(40, 60)`, `(10, 60)` once `right` is 0, matching exact layout boxes | `ac1-minimum-size.test.ts` (1) | `deep-layout solve` |
| `#3989.64356ff3` | AC2: corners 1:1, centre alpha 0 with `draw_center: false`, Vello CPU and GPU bytes equal | `ac2-corners-centre-bytes.test.ts` (1) | `deep-gpu run`, `layers` |
| `#3989.72f7887e` | AC3: `left + right > region.w` or `top + bottom > region.h` refused with `ui.nine_patch_margins` | `ac3-margins-refused.test.ts` (1) | `deep-canvas-render check` |
| `#3989.6d343f8b` | AC4: a renderer that stretches the whole image fails criterion 2 on corner pixels | `ac4-planted-stretch.test.ts` (1) | `deep-gpu run --planted nine_patch_stretches_whole`, `layers` |

Four tests. `twins.json` maps AC2's ID to the planted program `nine_patch_stretches_whole`, the wrong program AC2's
comparison must fail; AC4's test runs it and asserts that the comparison fails.

## The surfaces under test

No new binary or call; each criterion enters through a surface the base has, as the contract names it.

- **`deep-layout solve`** (crate `deep-canvas-marks`): one `{doc}` line in, one `{ok: true, boxes: {id: [x, y, w, h]}}`
  line out. The minimum size is read from the boxes: no new field.
- **`deep-gpu run`** (crate `deep-gpu-layer`): one `{out, calls}` line in, one `{ok, replies}` line out. The call is
  `{call: "layers", doc, look: "clean", by: ["vello_cpu", "gpu_layer"], store}`; the reply's layer `main` has
  `drawn.vello_cpu.png` and `drawn.gpu_layer.png`, each the SHA-256 of a PNG written as `<sha>.png` in `out`. The
  `vello_cpu` side must read images from `store` (new, as the contract says). With `--planted
  nine_patch_stretches_whole` every `nine_patch@1` draws as its whole region stretched over its box, never sliced.
- **`deep-canvas-render check`** (crate `deep-marks-render`): one `{doc, look, store}` line in, one answer out, with
  `ok` and `issues` (`code`, `severity`, `path`, `ids`), driven through `../467/helpers.ts` `render`, with #467's look.

The store is a folder holding the fixture PNG as a file named by its bare SHA-256, as `check` and the GPU layer read it.

### Documents

#373's envelope as #467's suite writes it (`format: 1`, `profile: "figure"`, `budget: {class: "figure"}`, one writer
layer `main`), with one `nine_patch@1` item `plate` whose params are only the contract's: `asset` (the fixture's
SHA-256), `box`, `margins`, and where a test needs them `region` and `draw_center`. Sampling is the contract's nearest;
no test sets `axis_h` or `axis_v`, so both are the default `stretch`.

- AC1: a root `frame@1` `panel` at `at.pos: [0, 0, 0]` with `layout: "column"`, `padding: 8` and no box (it hugs),
  holding `plate` as its one child, with no `width`, `height` or `min` (the default `hug`).
- AC2 and AC4: `size: [320, 180]`, `plate` at `box: [0, 0, 320, 180]`, `margins: {left: 10, top: 20, right: 30,
  bottom: 40}`, `draw_center: false`, no `region`.
- AC3: `size: [320, 180]`, `plate` at `box: [0, 0, 320, 180]`; margins and region as below.

## Readings where the issue or contract left a choice

- **The fixture texture.** 64 × 64, 8-bit RGBA, made in the test (`helpers.ts` `sourcePixel`): pixel (x, y) is
  `[4x + 2, 4y + 2, (37x + 11y) mod 256, 255]`. Every pixel is opaque, so the premultiplied round trip can't move it,
  and every pixel's red and green are its own, 4 levels from its neighbours', so a corner drawn from the wrong source
  rect, scaled, or shifted by one px can't match.
- **AC1's margins and frame.** The issue's `{left: 10, top: 20, right: 30, bottom: 40}`. Three documents through one
  `solve` process: the plate at `box: [0, 0, 0, 0]` must lay out at exactly `[8, 8, 40, 60]` and its frame at
  `[0, 0, 56, 76]`; the same document with `right: 0` at `[8, 8, 10, 60]` and `[0, 0, 26, 76]`; the plate at
  `box: [0, 0, 100, 100]` keeps `[8, 8, 100, 100]` in a frame of `[0, 0, 116, 116]` (a minimum, not a size).
  "Updates when `right` changes to 0" is read as the next document line of the same `solve` run, the same document
  with only `right` changed; `deep-layout solve` keeps nothing between lines, so the edit is a new solve. Boxes are
  compared exactly.
- **AC2's margins and region.** The same margins as AC1 (left + right = 40 and top + bottom = 60, both within 64), no
  `region`, so the region is the whole 64 × 64 image. The four corner rects of the drawing are `[0, 0, 10, 20]`,
  `[290, 0, 30, 20]`, `[0, 140, 10, 40]` and `[290, 140, 30, 40]`, compared pixel for pixel, all four channels equal,
  with the source rects `[0, 0, 10, 20]`, `[34, 0, 30, 20]`, `[0, 24, 10, 40]` and `[34, 24, 30, 40]`, in both
  renderers' pictures. The centre rect `[10, 20, 280, 120]` reads alpha 0 at every pixel in both. "Match
  byte-for-byte" is the two PNG files' bytes equal. Edges aren't compared: no criterion names them.
- **AC3's three documents**, one `check` process: `wide`, no `region` and margins `{40, 10, 30, 10}`, so left + right
  = 70 over the image's own width 64, read from the store; `tall`, `region: [0, 0, 64, 32]` and margins
  `{10, 20, 10, 20}`, so top + bottom = 40 over region.h 32 (and within the image's 64, so the region must be read);
  `snug`, the same region with margins `{34, 12, 30, 20}`, equal on both axes, which passes. A refusal is `ok: false`
  with an issue `{code: "ui.nine_patch_margins", severity: "error", path: "items/plate/params/margins", ids:
  ["plate"]}`; the equal one is `ok: true` with no error and no `ui.nine_patch_margins` issue.
- **AC4's failure.** Criterion 2's corner comparison on both pictures under the plant, kept to corner pixels the plant
  drew opaque, must name at least one pixel that differs from its source pixel: the plant draws there, but from the
  wrong source pixel.

## Gates

A binary that can't be built for want of a build grant fails `INCONCLUSIVE:`, and one whose `cargo` can't start
`BLOCKED:`; off macOS the GPU-layer tests fail `INCONCLUSIVE:`, and a `layers` reply with `no_device` fails
`BLOCKED:`. None is a pass.

## Run them

```sh
scripts/lease npm ci   # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/3989 \
  --testTimeout=600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/3989/tsconfig.json
```

Each file builds the one binary it drives in `beforeAll` (`scripts/lease cargo build --locked --bin <name>`,
honouring `CARGO_TARGET_DIR`) and copies it to a temporary folder. `lane.json` runs the folder alone (`binary`); no
file is timed. Node built-ins, vitest and `../467/helpers.ts` (read only); no process is started but
`scripts/lease`, `cargo` and the three binaries, each waited for, none stopped by name or port. Folders are temporary
and deleted.

## At the base

`nine_patch@1` is no kind there: check notices it `unknown_kind` and refuses it with a `module_missing` error,
`deep-layout solve` lays it out by its box (0 × 0 for `[0, 0, 0, 0]`), the `layers` call refuses the document with
`module_missing`, and `deep-gpu run --planted nine_patch_stretches_whole` answers `bad_input`. All four tests fail
there, each at its first assertion and none a guard; `BASE-FAILURE.txt` holds that run.
