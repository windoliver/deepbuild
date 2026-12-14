# Acceptance tests for #3989, Oracle lane: an upstream engine's nine-patch tests, pinned by commit, run against our output

Written blind, by a job that never saw an implementation of #3989 (none existed), from:

- issue #3989 (its Scope, Fields, design line, four criteria, Proof and Oracle lines);
- its design section (`node scripts/design-section.mjs --issue 3989`): Control; and in `docs/canvas-primitives.md`
  Image `image@1`, Frame and group `frame@1`, `group@1`, and Auto layout;
- its Oracle page, `doneright/oracles/issues/3989.md` on branch `doneright` of `DeepBuildAI/deepbuild`;
- the one upstream file that page pins, read from its vendor copy under `doneright/oracles/vendor/` on that branch;
- the owner's surface contract for #3989 (the kind's params and defaults, how it draws, `deep-layout solve`, the
  `layers` call with a `store` on both sides, `deep-canvas-render check` and its `ui.nine_patch_margins` issue), and,
  for the surfaces' shape only, `tests/acceptance/3990-oracle/`, `375/`, `269/`, `458/`, `2385/`, `536/helpers.ts`,
  `467/helpers.ts` and `1653/helpers.ts`, and the base sources `crates/deep-gpu-layer/src/marks2d_call.rs`,
  `crates/deep-marks-render/src/lib.rs` and `crates/deep-canvas-marks/src/main.rs` and `layout.rs`, at the base commit
  `cf269a7496d640d7814cb6f777533a3b948c25af`.

No other worktree, branch, pull request, stash or transcript was read. #136's rule applies: a linked test counts only
when run against our output, so every case builds our documents with `nine_patch@1` and asserts on what our surfaces
answer: boxes from `deep-layout solve`, pictures from `deep-gpu run`'s `layers` call, issues from
`deep-canvas-render check`. No engine is called directly. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

Scope: criteria 1 (`#3989.87f39e2a`), 2 (`#3989.64356ff3`) and 3 (`#3989.72f7887e`), the ones the page links the
upstream file to. Criterion 4 (`#3989.6d343f8b`, the planted renderer) has none, and stays with
`tests/acceptance/3989/`, as do criterion 2's byte parity of the two snapshots and criterion 1's item whose box is
larger than its minimum.

## Sources

| Criterion | Upstream, pinned | File | Cases | Use | License |
|---|---|---|---|---|---|
| 1 | the upstream engine's repository, commit `ed1daf0bf001b61586d9930840f2f1394092c079` | `tests/scene/test_nine_patch_rect.cpp` | Patch margins drive minimum size; Default properties (its minimum size) | port: `minimum-size.test.ts`, `default-properties.test.ts` | MIT |
| 2 | the same commit | the same file | Default properties; Set/get texture; Patch margins (both subcases); Region rect and draw center (both subcases); Axis stretch modes (all three subcases) | port: `default-properties.test.ts`, `texture.test.ts`, `patch-margins.test.ts`, `region-draw-center.test.ts`, `axis-modes.test.ts` | MIT |
| 3 | the same commit | the same file | Patch margin out-of-range index is guarded; Region rect and draw center (the region); Default properties (the default region) | port: `margin-guard.test.ts`, `region-draw-center.test.ts`, `default-properties.test.ts` | MIT |

No upstream code is copied, so no file carries a license notice, and a blind suite's file carries no comment: this
table is each file's provenance, and each `describe` names its upstream case. Each case is re-expressed with upstream's
numbers in our documents.

## Upstream's cases as ours

Every picture is a document of `size: [320, 180]` with one writer layer `main` and one `nine_patch@1` `patch` at
`box: [0, 0, 320, 180]`, drawn by one `layers` call naming `by: ["vello_cpu", "gpu_layer"]` and the call's `store`.
Both renderers' pictures are judged, each at every pixel, against one model of the contract's drawing (Readings of
the contract, below). The textures are opaque PNGs written in code: `GRID`, 64 × 64, pixel (x, y) =
`[4x, 4y, 128, 255]`; `OTHER`, 64 × 64, `[252 − 4x, 4y, 32, 255]`; `WIDE`, 80 × 80, `[3x, 3y, 224, 255]`. Every pixel of
each is its own colour, so a pixel drawn from the wrong source pixel fails, naming both.

- **Default properties**: upstream's default margins (0), region (the whole texture), draw centre (on), axis modes
  (stretch) and combined minimum size (0, 0). Ours: a nine-patch with only `asset` and `box` draws the whole 64 × 64
  image as its centre, stretched both ways over 320 × 180 (AC2); the same item with no margins and `box: [0, 0, 0, 0]`
  in a row frame lays out at 0 × 0, the frame hugging it at 0 × 0 (AC1); and with no `region`, the image's own size,
  read from the store, is the region: margins 30 + 34 across and down pass the check, 30 + 35 across or down is refused
  with `ui.nine_patch_margins` (AC3).
- **Set/get texture**: a texture set is the one drawn. Two documents naming `GRID` and `OTHER` each draw their own
  image's pixels (AC2). The second is also the texture_changed case's "replacing one texture with another".
- **Patch margins**, "each side can be set and read independently": margins 5, 10, 15, 20 draw corner rects 5 × 10,
  15 × 10, 5 × 20 and 15 × 20 holding the source corners 1:1, the edges and centre between them (AC2). "Updating one
  side does not affect the others": left 7 with right 9, then left 42 with right 9, top and bottom left unset; each
  draws its left columns 1:1, the source's last 9 columns 1:1 at the right both times, and no corner rows (AC2).
- **Patch margins drive minimum size**: upstream's margins 10, 20, 30, 40 give (40, 60), and (10, 60) once right is 0.
  Ours: a `nine_patch@1` with `box: [0, 0, 0, 0]` as the one child of a row frame, solved before and after right is 0
  (two documents, one `deep-layout solve` run): the item's box is 40 × 60 then 10 × 60, the frame that hugs it the same
  (AC1).
- **Patch margin out-of-range index is guarded**: upstream's margins 11, 22, 33, 44 hold while a write of 999 to a side
  that doesn't exist is refused. Ours: those four margins on the 80 × 80 `WIDE` pass the check, and 999 on each side in
  turn is refused with `ui.nine_patch_margins` at `items/patch/params/margins`, `ids: ["patch"]` (AC3).
- **Region rect and draw center**, "region rect is set and retrieved": upstream's region (8, 16, 32, 64) of `WIDE`
  draws that region alone, stretched over the box (AC2); and margins must fit it, not the image: 16 + 16 across and
  32 + 32 down pass, 16 + 17 across or 32 + 33 down is refused with `ui.nine_patch_margins`, though the image is 80 wide
  and 80 high (AC3). "Draw center can be toggled": `draw_center: false`, then `true`, with margins 10, 20, 30, 40 on
  `GRID`: every pixel of the centre rect reads alpha 0, then holds the stretched centre; the corners and edges draw both
  times (AC2).
- **Axis stretch modes**: `axis_h` set to tile, tile_fit and stretch in turn (`axis_v` unset), `axis_v` the same, and
  `axis_h: tile` with `axis_v: tile_fit` together; each picture's edges and centre are filled along each axis by the
  mode named (AC2).

## Left out or changed, and why

- **Default properties**: upstream's null texture: `asset` is required in the contract, with no default and no
  refusal code named, so there's nothing to compare. The mouse filter: no counterpart (input belongs to the input
  module). Upstream's default region (0, 0, 0, 0) means the whole texture; ours is read by drawing and by the check.
- **Set/get texture**: upstream's getters read the field back; ours has no getter, so the field is judged by the
  picture it draws. Clearing the texture: no counterpart, as above.
- **texture_changed signal**: no counterpart; a document has no signals, and a revision is a new document. Its
  replacing subcase is Set/get texture's second document; setting the same texture twice and clearing it are left out.
- **Patch margins**: no getters; each margin is judged by the corner rect and edge columns it draws. Upstream's update
  of one document is two documents, before and after.
- **Patch margins drive minimum size**: upstream's `process(0)` between the two readings is two documents solved in
  one run; its combined minimum size is read from the boxes (the contract adds no field). The frame has no padding, as
  upstream's root adds none.
- **Patch margin out-of-range index is guarded**: our margins are four named fields with no side index, so the index
  guard has no counterpart; the guard ported is the contract's, a margin out of range for its region refused at check,
  with upstream's 999 put on each real side in turn. Upstream's 11, 22, 33, 44 don't fit a 64 × 64 image down
  (22 + 44 = 66), so this case uses the 80 × 80 `WIDE`. The getter's 0 for the bad index: no counterpart.
- **Region rect and draw center**: upstream's region reaches y = 80, so it is cut from the 80 × 80 `WIDE`, not the
  criterion's 64 × 64. Upstream toggles draw centre with no margins, where the whole box is the centre; ours uses
  upstream's own margins from Patch margins drive minimum size, 10, 20, 30, 40, so the frame around the centre is
  judged too.
- **Axis stretch modes**: upstream sets the modes with no margins. With none, 320 ÷ 64 = 5 copies make tile and
  tile_fit draw the same along x, and along y tile_fit's 3 copies of 60 px shrink the image, so no pixel lies inside one
  source pixel. Ours uses margins 7, 6, 7, 6: along x a 50 px part over a 306 u run (tile: 6 copies and 6 px; tile_fit:
  6 copies of 51; stretch: 6.12 ×), along y a 52 px part over 168 u (tile: 3 copies and 12 px; tile_fit: 3 copies of
  56; stretch: 3.23 ×), so each mode draws its own pixels and every copy edge falls on a whole pixel.

## Readings of the contract

- A picture's model: the four corner rects hold their source pixels 1:1; the top and bottom edges hold theirs 1:1 down
  and fill along x by `axis_h`; the left and right edges 1:1 across and along y by `axis_v`; the centre both ways. A
  stretched part maps its run linearly onto the part; tile repeats it 1:1 from the run's start; tile_fit lays
  round(run ÷ part) copies, at least one, each run ÷ n long, from the run's start, each mapped linearly.
- Nearest sampling is judged only where it is unambiguous: a pixel is compared exactly (all of R, G, B, A) where its
  whole footprint maps inside one source pixel, so any nearest convention agrees there, and skipped elsewhere. Every
  zone of the nine with any area must have at least one compared pixel. With `draw_center: false` every pixel of the
  centre rect must read alpha 0.
- `check` and `layers` each take #467's look (`tests/acceptance/467/fixtures/look.json`), as #467's suite drives them
  (a `layers` call needs a look at the base); `check` gets the store as `store`, a flat folder of files named by their
  SHA-256, the same folder the `layers` call names.
- A row frame with no padding hugs its one child, so its box's size is the child's.

## Run

```sh
scripts/lease npm ci   # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=target NO_COLOR=1 \
  node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/3989-oracle --testTimeout=600000 \
  --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/3989-oracle/tsconfig.json
```

Each file builds what it drives once, in `beforeAll`: `scripts/lease cargo build --locked --bin <name>…` in
`CARGO_TARGET_DIR` (the checkout's `target` when unset), copied to a temporary folder. Each test writes its textures to
a temporary store, deleted after it. `lane.json` runs the folder alone. No cargo is `BLOCKED:`, a build with no grant
`INCONCLUSIVE:`, and `deep-gpu` off macOS or answering `unsupported_platform` `INCONCLUSIVE:`, never a pass; nothing
here is timed. `BASE-FAILURE.txt` is the run at the base.
