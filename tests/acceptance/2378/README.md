# #2378 acceptance tests: a sprite file's layers and palette mean what the file means

Blind acceptance tests for windoliver/deepbuild#2378 (with `merge`, the visible image layers composite by their
opacity and blend as groups do; with `each`, a flipbook a layer and a fragment of groups that draws what `merge` gives;
linked cels stored once; an indexed file's palette as a palette asset; the header's opacity and group flags; `dropped`
and `sprite.pixel_ratio`; budgets). Written at base `24996ee784` (`24996ee784c06b729f3fd7d01988ed98e7567186`) from the
issue, its design sections (`docs/technical-design.md`: Scenes, physics and the canvas core, Dogfooding;
`docs/canvas-primitives.md`: Asset job: imports with its as-built notes, Frame and group with Frame and group: blend
modes, Check input: pixel kinds), `AGENTS.md` and the base commit alone: `packages/jobs/import/sprites/`,
`packages/jobs/import/index.ts` and `README.md`, `packages/jobs/asset-tools/check/pixel.mjs` (`pixel.grid`, #2376),
`benchmarks/tasks/`, `scripts/budget-tasks.mjs`, and the suites `516/`, `2376/` and `2377/` for their form. No
implementation of #2378 was seen, and no other branch, worktree, stash or pull request. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## Criteria to tests

| AC | ID | Test file: titles after the ID | Planted (`twins.json`) |
|---|---|---|---|
| AC1 | `#2378.608e3e02` | `ac1-merge.test.ts`: the stack's four probes with `merge` equal the computed values; planted `merges_hidden` changes probe 1, named `hidden`; planted `multiply_as_normal` changes probe 3, named `multiply` | `merges_hidden`, `multiply_as_normal` |
| AC2 | `#2378.38f8e152` | `ac2-each.test.ts`: with `each`, groups and flipbooks `base`, `half`, `shade/mul` in file order with their opacity and blend, none for `hidden` or `guide`, and the fragment drawn from its groups equals `merge` at every pixel; planted `fragment_top_to_bottom` differs at the probes; the render on the reference Mac (INCONCLUSIVE here) | `fragment_top_to_bottom` |
| AC3 | `#2378.a5e2c465` | `ac3-linked.test.ts`: linked frames 1 and 2 name one image asset, 2 frame image assets in all; planted `writes_linked_apart` writes 3 and fails the count | `writes_linked_apart` |
| AC4 | `#2378.fa4fa0a8` | `ac4-indexed.test.ts`: the indexed file merges with index 3 clear above the background and colored on it, its palette asset holds the 16 colors in order, `pixel.grid` passes by that asset's ID; planted `index_drawn_above` fails naming (5, 4); planted `background_index_cleared` leaves a hole at (0, 0) | `index_drawn_above`, `background_index_cleared` |
| AC5 | `#2378.ae8ae663` | `ac5-header.test.ts`: groups that don't composite (probe 3 changes); layers with no opacity (half opaque); planted `group_opacity_always` fails at probe 3; planted `layer_opacity_always` fails at probe 2 naming `half` | `group_opacity_always`, `layer_opacity_always` |
| AC6 | `#2378.34d26dfa` | `ac6-dropped.test.ts`: the tile layer `ground`, user data on `art` and a non-sRGB profile listed in `dropped`, three entries; the 2:1 file refused with `sprite.pixel_ratio`; planted `drops_tile_layer_silently` fails naming `ground` | `drops_tile_layer_silently` |
| AC7 | `#2378.b22f914a` | `ac7-budget.test.ts`: the two budget tasks name the criterion; the verdict is the reference Mac's | none: the verdict is the local preflight's |

Every test title carries its criterion's ID as a literal string, `AC<n> #2378.<id>`.

## The surface under test

**The sprite tool's own entry, run directly** *(chosen, as #2377's suite does)*:
`packages/jobs/import/sprites/sprites.mjs`, spawned with `node` from its folder, one JSON line
`{"params": {"from": "sprites", "layers": "merge" | "each"}, "inputs": {"file": <base64 .aseprite>}}` on stdin, one
line `{"outputs": {<name>: <base64>}}` or `{"refused": "<code>: <message>"}` on stdout. No hub, no built CLI, no Rust
binary, no GPU: the criteria read the import's outputs, and the expected values are computed here from the layers'
colors. Two more surfaces are called in process: `spritesHold` of `packages/jobs/import/sprites/check.mjs` (the kind's
own check `import.sprites`, AC2) and `gridHolds` of `packages/jobs/asset-tools/check/pixel.mjs` (`pixel.grid`, AC4).

Outputs read (`frame.<n>`, `clips`, `fragment` are #516's; `palette` and `dropped` are new):

- `clips`: `{<clip>: [{frame, ms}]}`; with `merge` a clip is named by its tag (`idle`); with `each`, by
  `<layer path> <tag>` *(chosen: #516's `<layer> <tag>` with the layer's path through the groups, `shade/mul idle`)*.
  A frame's picture is the output `frame.<n>` its clip entry names, a PNG of the sprite's whole size.
- **Merged frame 1** is `frame.<clips.idle[0].frame>`.
- **Linked cels (AC3)** *(chosen)*: frames whose cels are linked name one `frame.<n>` in `clips`, and only one output
  holds those bytes, so the linked fixture of 3 frames writes **2** outputs `frame.<n>`. The count of `frame.<n>`
  outputs is "the fixture's count of assets", since a content store keyed by hash would hold two equal outputs once
  anyway, and the outputs are what the job names.
- `palette` *(chosen name)*: for an indexed file, the palette asset itself in #2376's form, JSON with `colors`
  (`#rrggbb`, the file's palette entries in order; other keys such as `labels` are not read). Its ID is the SHA-256 of
  the output's bytes, as #2376's `palette` output is.
- `dropped` *(chosen name)*: JSON `[{what, where}]`, `what` one of `tile_layer | user_data | color_profile`, `where` a
  string: for `tile_layer` naming the layer (`ground`), for `user_data` naming the layer it sits on (`art`), for
  `color_profile` any non-empty text. The fixture's list has exactly three entries.
- `fragment` with `each` *(chosen form)*: `items` holds a `group@1` item for each visible image layer, `name` its path
  (`base`, `half`, `shade/mul`), with `params.opacity` (0..1, default 1) and `params.blend` (a Frame and group blend
  mode name, `multiply`, default `normal`); each such group holds its flipbook, a `marks@1` item named by its clip
  (`base idle`), by the item's top-level `parent` naming the group's `id`. A group layer may be a `group@1` item of its
  own (`shade`, with the image layer's group inside it) or may fold its opacity into its child's group; either way the
  product of opacities along `shade/mul`'s path must be 0.8 (204/255) within 1/255. Siblings draw in ascending `order`
  (string compare), the lowest first, under the item `parent` names (no `parent`: the top). Every flipbook sits at one
  `at.pos`, so the layers lie over each other. No item named `hidden` or `guide`.
- **Refusal**: the 2:1 file answers `refused` starting `sprite.pixel_ratio`, naming the ratio (`2:1`, `2 × 1`, `2x1`
  or `2/1`), and no output.

## The formulas (the expected values)

`compose.ts` composites in f64 in the sRGB-encoded space, W3C Compositing: for a source of color Cs and alpha as
(pixel alpha × opacity) over a backdrop Cb, ab: Cs' = (1 − ab)·Cs + ab·B(Cb, Cs), co = as·Cs' + (1 − as)·cb·ab,
ao = as + ab·(1 − as); B is Cs for normal and Cb·Cs for multiply. A layer draws with its opacity × its cel's opacity
(all cels here are 255) in its mode. A group whose blend is normal and that holds one child draws that child with the
group's opacity multiplied in (Frame and group: a group renders offscreen only when isolated, blended, or at opacity
below 1 over overlapping children); otherwise it composites its children on clear and draws the result in its blend
at its opacity. *(chosen: so a multiply layer alone in a group at 80% multiplies with what lies under the group at
80%, which is what makes the criterion's "draws multiply as normal changes the third" hold, and what the fragment's
groups draw.)* The same compositor reads the fragment's groups for AC2. A probe passes when each channel, alpha
included, is within one code of the computed value.

## Fixtures

Built by `fixtures.ts` from the Aseprite file format's spec (header with flags, transparent index, color count and
pixel ratio; frame; layer 0x2004 with flags 1 visible, 8 background, 64 reference, type 0 image, 1 group, 2 tilemap,
child level, blend 0..18, opacity; cel 0x2005 type 1 linked, 2 compressed image, 3 compressed tilemap; palette 0x2019;
tags 0x2018; user data 0x2020 after its layer; color profile 0x2007 type 2 embedded ICC; tileset 0x2023 with its tiles
inside), zlib level 0, so the bytes are the same on every run. All are 16 × 16 px with the one tag `idle` over every
frame.

| Fixture | Bytes, SHA-256 | What it is |
|---|---|---|
| `stack` | 2,779 B, `e11ec71227af9e73eae07f57f07c860454c3d45d94e72525a08221bd7e69208d` | 32-bit, header flags 3 (layers hold an opacity; groups composite). Bottom to top: `base` (whole frame, 200,160,80), `hidden` (not visible, (0,0) 4 × 4, 20,40,220), `half` (opacity 128, (4,0) 8 × 16, 40,120,220), group `shade` (opacity 204), `mul` inside it (multiply, (8,0) 8 × 16, 128,200,64), `guide` (reference, (4,8) 4 × 8, 250,0,250) |
| `stack-groups-apart` | 2,779 B, `df4978a6822bfdbd90221ae6058f30aef0833216d011a9ff7018527591ef3a12` | the same layers, header flags 1 (groups don't composite) |
| `stack-no-opacity` | 2,779 B, `529cb6bd452c8970f56a5a0abc617077a4da013d547a9f14b7468a0659eb1031` | the same layers, header flags 0 (layers hold no opacity; groups don't composite) |
| `linked` | 844 B, `5874aedee65e66ce3063b3ffc5df805989ce85cac06afbb32ee19645a52afc86` | one layer `art`, 3 frames; frame 2's cel links to frame 1's, frame 3 has its own |
| `indexed` | 1,170 B, `61c3202565e71cb54cf608fce23ddc365e55a4a4429030db6ce15520c855a8aa` | 8-bit indexed, 16 colors `#101418 #2b2f3a #4f5563 #e628a0 #e8e6df #6b2d2a #b8453b #e58a4e #f2cf6b #3d6b34 #74a84a #2e4f86 #4f8ccf #8cd3e8 #7a4f8f #c98a6b`, transparent index 3; `background` (background layer, whole frame, index 3 on the diagonal, else a 5/6 checkerboard) and `top` (8 × 8 at (4,4), then (6,4) in frame 2, index 3 where (x + 2y) mod 5 = 1, else a 9/12 checkerboard); 2 frames |
| `dropping` | 2,593 B, `499218cb8060c92895ecb3fbb79a3ed2d36df19edeb797dd7ca9029c085f1361` | 32-bit; an embedded ICC profile described `Display P3 (not sRGB)`; layers `sky` (whole frame), tile layer `ground` (tileset of 8 px tiles, two tiles drawn), `art` with user data `author: the 2378 suite` |
| `wide` | 499 B, `e7d6d75093f5610a87edad2d9697c569d1dc392fd28fdb5e3118d6250889afaa` | one layer, pixel width 2 and height 1 |

The stated probe values, frame 1, as computed (r, g, b, a):

| Probe | At, over | `stack` | `stack-groups-apart` | `stack-no-opacity` |
|---|---|---|---|---|
| 1 | (1, 1): base, hidden | 200, 160, 80, 255 | same | same |
| 2 | (5, 2): base, half | 119.686, 139.922, 150.275, 255 | same | 40, 120, 220, 255 |
| 3 | (13, 2): base, shade/mul | 120.314, 132.392, 32.063, 255 | 100.392, 125.490, 20.078, 255 | 100.392, 125.490, 20.078, 255 |
| 4 | (5, 12): base, half, guide | 119.686, 139.922, 150.275, 255 | same | 40, 120, 220, 255 |

In the groups-apart file probe 3 is the one probe that changes (the test checks this from the computed values). In the
no-opacity file the header leaves groups apart too *(chosen: flags 0, so no probe depends on whether a group's own
opacity follows the layer-opacity flag, which the issue doesn't say)*. The indexed fixture's first upper-layer index-3
pixel over a colored background pixel is (5, 4); the background's first index-3 pixel no layer covers is (0, 0).
`pixel.grid` runs with cell 16 on each merged frame as `{name: 'frame <k>', frame: k}` and the palette output as its
only palette.

## The plants

Each plant is the sprite tool's own, chosen by **`DEEP_2378_PLANT=<name>`** in the tool's environment *(chosen)*. The
tests set it only on the child they spawn and strip every other `DEEP_<n>_PLANT` and `GIT_*`. Each twin under
`twins/<name>/lines.json` turns the tool's default to that plant by one line the implementation must hold verbatim in
`packages/jobs/import/sprites/sprites.mjs`:

    const PLANT_2378 = process.env.DEEP_2378_PLANT;

(passed on to whichever module reads the file), which the twin replaces with
`const PLANT_2378 = process.env.DEEP_2378_PLANT ?? '<name>';`. Each planted test first reads that the plant's output is
that wrong importer, then hands it to the judge the right importer passes, which must fail naming what the criterion
names, then runs the right importer through the same judge.

| Plant | Imports wrong | The judge's failure names |
|---|---|---|
| `merges_hidden` | Merges a hidden layer (and a hidden group's layers) as if visible; all else right | `probe 1 at (1, 1), over base, hidden (hidden)` |
| `multiply_as_normal` | Draws a multiply layer in normal mode | `probe 3 at (13, 2), over base, shade/mul (multiply, in shade at 80%)` |
| `fragment_top_to_bottom` | With `each`, gives the fragment's layer groups `order` top to bottom (shade/mul, half, base drawn in that order); flipbooks unchanged | a probe where the fragment draws other than `merge` |
| `writes_linked_apart` | Writes a `frame.<n>` for every frame, linked or not (3 outputs, two of the same bytes) | `3 frame image assets ..., make 2` |
| `index_drawn_above` | Draws the transparent index as its palette color on every layer | `frame 1's pixel (5, 4) is 230,40,160,255` (first in row order) |
| `background_index_cleared` | Clears the transparent index on the background layer too | `frame 1's pixel (0, 0) is ...,0` |
| `group_opacity_always` | Applies a group's opacity to its layers whatever the header says | `probe 3` in `stack-groups-apart` |
| `layer_opacity_always` | Reads a layer's opacity field whatever the header says | `probe 2 ... half (50%)` in `stack-no-opacity` |
| `drops_tile_layer_silently` | Skips a tile layer without listing it and returns `dropped: []` | `dropped names no tile_layer for the tile layer ground` |

## AC2's render and AC7's budgets: INCONCLUSIVE here

- **AC2's render** (`the fragment drawn at frame 1 by a render on the reference Mac ...`): the issue's Runs on puts the
  comparison of a render with `merge` on the reference Mac. This suite drives no renderer (no Rust binary, no GPU), so
  that test, once the `each` import answers a fragment, fails `INCONCLUSIVE:`, never PASS. The same comparison is made
  here on the fragment's own groups by the group formulas (the first AC2 test), which a wrong order fails.
- **AC7**: `ac7-budget.test.ts` reads `benchmarks/budgets.json` with `benchmarks/tasks/` (`scripts/budget-tasks.mjs`).
  It fails `INCONCLUSIVE:` while either task is missing, fails outright if `sprite-import-layers` holds the import to
  more than 1,000 ms, and with both present still fails `INCONCLUSIVE:`, since the verdict is the reference Mac's in
  the local preflight against the merge base. It times nothing, so the folder has no timed file and no `lane.json`.

**The implementer must add, outside this folder:**

1. A budget task `benchmarks/tasks/<next index>-sprite-import-layers.json`, `id: sprite-import-layers`, `criteria:
   ["#2378.b22f914a"]`, `targets: {import_ms: 1000}` (or less), whose command times the import of the layered fixture
   (this suite's `stack`, written to `packages/jobs/import/fixtures/2378/` for the benchmark, as #2377's task times its
   walk) with `layers: merge`, five runs after a warm-up, judged by the reference-Mac rule, as
   `benchmarks/sprite-import.mjs` does for its task.
2. `#2378.b22f914a` added to the `criteria` of `benchmarks/tasks/0216-canvas-no-import-show.json` (a document with no
   import gains no work against the merge base).
3. The plant line above in `sprites.mjs`, and the nine plants.

## Not covered here

The issue's Proof asks for pictures of the merged frame and each layer's flipbook attached to the PR; no test reads
them. Scope's other 17 blend modes, a cel's own opacity and its stack offset (z-index) are named by no criterion and
have no test. Linked cels are read with `merge` on a one-layer file *(chosen: the frame and the cel are then one
image)*.

## What passes at the base

Nothing. The base refuses the stack's multiply layer (`sprite_blend`) and the tile layer (`sprite_tilemap`), writes
each linked frame apart, writes no `palette` and no `dropped`, reads no pixel ratio and no `DEEP_2378_PLANT`, and
`benchmarks/` has no task naming `#2378.b22f914a`. See `BASE-FAILURE.txt`.

## Run them

```sh
npm ci                                   # once, if node_modules is missing
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2378
node node_modules/typescript/bin/tsc -p tests/acceptance/2378/tsconfig.json
```

No hub, no built CLI, no Rust, no GPU, no network, nothing timed. Each test spawns `node` on the sprite tool with its
own `timeout`. Remove any `tests/acceptance/2378/node_modules/` vitest leaves.
