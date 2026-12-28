# #2428 acceptance tests: a cast to one scale

Blind acceptance tests for windoliver/deepbuild#2428 ("A cast to one scale: each further character is drawn beside the
first and read by its cells, and sprite.cast holds every sprite to the height the brief gives it"), criteria AC1 to
AC7. Written at base `725132a902` from the issue, the design and the base commit alone; no implementation of #2428
was seen.

## What was read

- The issue (`gh issue view 2428`) and `node scripts/design-section.mjs --issue 2428`: Scenes, physics and the canvas
  core; Generation job with its as-built notes (#125, #2373, #2427, #2429, #2423, #2425, #2430); Check input: pixel
  kinds with its as-built notes (#195, #2373, #2426, #2374).
- `AGENTS.md` (Proof) and the coordinator's surface brief for this job.
- For surfaces only, at the base: `packages/jobs/meshgen/` (`index.ts`'s drawing schema and checks, `tool/hosted.mjs`,
  `tool/sprite-edit.mjs`, `tool/pixel.mjs`, `check/drawing.mjs`), `packages/jobs/asset-tools/index.ts` and
  `check/pixel.mjs`, `packages/hub/src/kinds.ts` (`withCatalogs`), `packages/extension-host/src/host.ts`
  (`deep.evidence.put` answers the stored SHA-256), `tests/acceptance/2427/` (hub world, loopback provider, Docker run,
  taste pattern), `tests/acceptance/2426/` (plants in a child process), `tests/acceptance/1618/helpers.ts` (a
  registered asset-tools check called with a stub `deep`). Helpers of `125/jobs` and `2373/pixel` are imported
  read-only.

## Criteria to tests

IDs are `#2428.` plus the first 8 hex of SHA-256 of each checkbox's text (trimmed, whitespace collapsed, `- [ ] `
dropped).

| AC | ID | Test (file: title start) | Planted twin |
|---|---|---|---|
| AC1 | `#2428.285b53d4` | `ac1-beside.test.ts`: `AC1 #2428.285b53d4 the recorded result in which 96% of the hero's cells came back equal and the mage stands half a block right …` and `AC1 … sprite.cast with heights {mage: 1} passes the hero of 55 rows and the expected mage frame of 56` | `beside-reads-on-ruler-lines`: `AC1 … planted beside-reads-on-ruler-lines reads the mage on the hero's lines, half a block off, mixes neighbouring cells and stores a frame that differs from the expected one` |
| AC2 | `#2428.c200f2db` | `ac2-taller-mage.test.ts`: `AC2 #2428.c200f2db with heights {mage: 1} sprite.cast fails with sprite.cast_height naming mage, 62, 50 and 1.24, and with heights {mage: [1.2, 1.3]} it passes` | none named; fails on the base at its assertion |
| AC3 | `#2428.b78abece` | `ac3-staff.test.ts`: `AC3 #2428.b78abece castHolds reads the wizard's height as its head's, 50 rows, not the staff's 62 …` | `cast_reads_box`: `AC3 … planted cast_reads_box reads the box, 62 rows, and fails the wizard with sprite.cast_height naming it` |
| AC4 | `#2428.efd02a2b` | `ac4-dragon.test.ts`: `AC4 #2428.efd02a2b the dragon of 100 rows … passes at [1.8, 2.2], and the dragon of 75 fails …` and `AC4 … the imp the input gives no height is refused, naming it, and the check never passes …` | none named |
| AC5 | `#2428.b1f25b0f` | `ac5-ruler-lost.test.ts`: `AC5 #2428.b1f25b0f the recorded result whose hero came back with 70% of its cells equal is refused with drawing.ruler_lost naming 0.70, and stores nothing` | none named |
| AC6 | `#2428.324d5985` | `ac6-anchor.test.ts`: `AC6 #2428.324d5985 feet 6 cells wide read anchors [16, 43] and [27, 55], each a half cell rounded up, the same on macOS arm64 and Linux x86_64, and idle's last frame and walk's first, placed by them, cover the same world pixels` | none named |
| AC7 | `#2428.c18e1035` | `ac7-taste.test.ts`: `AC7 #2428.c18e1035 sprite.cast on the hero and the mage keeps one cast picture through deep.evidence.put …; with none the run is INCONCLUSIVE, never PASS` | none: a taste call |

## The planted programs

`twins.json` maps each ID to its plant. The implementer adds each, doing exactly this and nothing else:

- `beside-reads-on-ruler-lines`, selected by `DEEP_HUB_PLANT` (it reaches `gen-hosted@1.0.0` as `call.plant`): the new
  figure is read on the reference's own lines, offset `[0, 0]`, instead of its own; everything else unchanged. On AC1's
  result each block then holds half of one mage cell and half of its neighbour; an independent reading of the brief's
  rule gives a frame differing from the expected one in 192 cells, first at (22, 16).
- `cast_reads_box`, selected by `DEEP_2428_PLANT` in the process that loads `check/pixel.mjs` (the test runs it in a
  child process with every other `DEEP_<n>_PLANT` removed): the body's height is the opaque bounding box's, from the
  ground row up to the highest opaque cell anywhere in the frame; everything else unchanged. The wizard then reads 62
  rows, 1.24 of the hero's 50.

## The fixtures (`fixtures.ts`)

One palette for all, `pixel.cell` 8: `#222222` (outline) `#333c57 #566c86 #94b0c2` (greys) `#f4f4f4 #ef7d57`
(eyes, skin) `#3b5dc9` (blue) and `#41a6f6 #73eff7 #257179`, which no figure holds. Each figure is filled shapes with
a 1-cell outline (8-neighbourhood) and seeded noise inside.

- **The hero of 55** (AC1, AC5, AC7): a 50 × 64 frame, 1,208 opaque cells; height 55 (head top row 9, ground row 63),
  feet [15, 34], anchor [25, 63]. No pixel holds `#ff00ff`, so the key is `#ff00ff`.
- **The mage of 56**, the expected stored `frame.0` (AC1, AC7): 64 × 72, 1,026 opaque cells; a hat whose tip is row
  16, a robe to ground row 71, sleeves, and a staff with an orb at x 43 to 46, held apart from the body (a part of 98
  cells, kept); height 56, feet [14, 33], anchor [24, 71]. It passes `pixel.grid`, and at the base `drawing.reference`
  (area 0.85 of the hero's, every color the hero's) and `drawing.fringe` (share 0) against the hero, so the output
  checks the drawing kind already runs don't decide the result.
- **The layout**: `size` [64, 72], so the request canvas is 114 × 72 cells, k = floor(1024 / 114) = 8, 912 × 576 px;
  the hero in rows 8 to 71 at x 0 to 49, the room at x 50 to 113, rows 0 to 71. The request picture is that canvas,
  every hero cell its color at alpha 255, every other block `#ff00ff`.
- **AC1's result**: the request canvas with 128 of the hero's grey and blue inner cells turned to the next shade
  (3,072 of 3,200 cells equal: 0.96 at the best block and place), and the mage plus two specks (1 cell at (54, 30), 3
  cells at (52, 50), (53, 50), (53, 51), in frame cells) drawn in whole 8 px blocks 4 px right of the hero's lines,
  each block starting in the cell left of the one it is stored in. Expected: `frame.0` the mage, `made_by.beside`
  `{of: the hero, request: the request output, found: 0.96, block: [8, 8], offset: [4, 0], specks: 2}`.
- **AC5's result**: the hero's first 960 opaque cells in reading order (head, body, arms and the top of the legs)
  redrawn in `#41a6f6 #73eff7 #257179`, the mage beside it: 2,240 of 3,200 cells equal, 0.70 at the best place.
- **For sprite.cast** (AC2 to AC4): figures standing on their frame's bottom row with a head, a body, arms and two legs
  whose outer columns are the feet. The hero of 50 (48 × 56, feet [16, 31], anchor [24, 55]); the mage of 62 (48 ×
  64, 62 / 50 = 1.24); the wizard (64 × 64, head 50 rows, feet [24, 37], so the columns read are 16 to 45, and a
  staff at x 50 to 51 from row 2, 12 rows above the head's row 14, down to row 58, off the three ground rows: its box
  is 62 rows); the dragon of 100 (120 × 104, 2.0) and of 75 (120 × 80, 1.50), feet [30, 89]; the imp (48 × 56, 50
  rows, as tall as the hero).
- **The two sets** (AC6): one pose (16 × 36 cells, height 34, feet [3, 8], 6 cells wide) placed at (10, 8) in each
  48 px frame of `idle` (2 frames, the second with its eyes shut) and at (21, 20) in each 64 px frame of `walk` (3
  frames, the second in a wider stance). Their feet are [13, 18] and [24, 29], halves 15.5 and 26.5, so the anchors
  rounded up are [16, 43] and [27, 55]; halves of opposite parity mean a rounding to even would shift one set a pixel.

`bestShare` is the brief's reference search by brute force: block sizes 0.97 to 1.03 of the result's own in steps of
0.005, whole-pixel places within half a block, each hero cell read at its block's centre, transparent at the key. The
tests assert each result's stated share with it.

## What each test holds

- **AC1, the job**: a hub run of `drawing` with `{prompt, frames: 1, size: [64, 72], pixel: {cell: 8, palette},
  beside: <hero sha256>}` and the hero as its `reference` input. Done; `frame.0` 64 × 72 equal to the mage cell for
  cell (else `the stored frame differs from the expected frame first at …; <n> cells differ`); it passes `pixel.grid`
  (`gridHolds`); `made_by.beside` as above (found within 0.005, block within 0.001); the `request` output decodes to
  the brief's request picture pixel for pixel; the last `POST /v1/draw` with `beside` carries that picture as
  `beside.image`, `key` `#ff00ff` and `size` [64, 72]. The twin must fail with the frame differing.
- **AC1, the cast**: the registered `sprite.cast` with `heights: {mage: 1}` passes the hero and the expected mage
  frame, reading `hero.height` 55 and `mage.height` 56.
- **AC2**: `heights: {mage: 1}` is not passed, a failure starting `sprite.cast_height` names `mage`, `62`, `50` and
  `1.24`, and the readings are 50 and 62; `heights: {mage: [1.2, 1.3]}` passes.
- **AC3**: `castHolds` passes the wizard at `{wizard: 1}` and reads its height 50; the twin fails with a
  `sprite.cast_height` failure naming `wizard`.
- **AC4**: the dragon of 100 passes `[1.8, 2.2]` reading 100 and 50; the dragon of 75 is not passed, a failure
  starting `sprite.cast_height` naming `dragon`, `75`, `50` and `1.50`. With the imp added and no height for it, the
  check is not passed and a failure names `imp`.
- **AC5**: refused, the reason starting `drawing.ruler_lost` and naming `0.70` (or `0.7`); no `frame.0` stored; no PNG
  added to the evidence store but the hero (the run's input) and the request picture the provider got.
- **AC6**: `castHolds({idle, walk}, {reference: 'idle', heights: {walk: 1}})` on this Mac (must be darwin-arm64) reads
  no failure and exactly `{idle: {height: 34, feet: [13, 18], anchor: [16, 43]}, walk: {height: 34, feet: [24, 29],
  anchor: [27, 55]}}`; placed at (160, 120) by those anchors, every opaque pixel of idle's last frame and walk's first
  lands on the same world pixel. Then the same call in a local `deepbuild-headless` image whose Architecture is amd64
  (the newest `docker image ls` lists) under `docker run --platform linux/amd64 --network none`, the checkout mounted
  read-only and the sprites under `target/x86-2428/`, must report linux-x64 and give the same failures and cast. No
  Docker or no such image: INCONCLUSIVE, never PASS.
- **AC7**: the registered `sprite.cast` on the hero of 55 and the mage of 56 calls `deep.evidence.put` once; the file
  it names is a PNG whose SHA-256 the result's `evidence` cites. It is written to `target/evidence/2428/cast-4x.png`
  and its hash printed; the run reads INCONCLUSIVE until `TASTE.json` records a call on exactly that hash.

## Surfaces invented, and readings chosen, beyond the brief

- The hero reaches the job as a `reference` input given by path (`{name: 'reference', path}`), as #2429's and #2430's
  suites give stills; `beside` names its SHA-256.
- The `POST /v1/draw` body keeps the job's `prompt`, as the base tool sends it; the loopback provider delivers by
  prompt.
- A color change between pixels x − 1 and x falls on the line at x, the left edge of pixel x; so the mage drawn 4 px
  right of the hero's lines has offset [4, 0].
- A result drawn in whole blocks reads the hero equally well at block sizes about 1% off the result's own with a
  compensating place, so the best reading ties. The test expects the tie to go to the result's own block and the place
  nearest (0, 0), as #2427's search order takes it (scale 0 first, then the nearest place): block [8, 8], the hero's
  lines at multiples of 8.
- AC1's result carries two specks, so `made_by.beside.specks` is 2 and the expected frame holds neither.
- "Stores nothing" (AC5) is no `frame.0` and no new PNG in the store but the hero and the request picture.
- The failing run of AC2 uses `heights: {mage: 1}`; the criterion names no ratio for it.
- `sprite.cast`'s `readings` are read as an object keyed by name, or a list of `{name, value}`; `evidence` is searched
  for the picture's SHA-256 in any shape.
- The stub `deep.evidence.put` answers the SHA-256 of the bytes it reads, as the extension host does.
- AC1's cast test and AC7 read the expected mage frame, the bytes AC1's job must store, through a direct call of the
  registered check rather than a hub run.
- "Two sets of one character … when one follows the other" is `idle`'s last frame followed by `walk`'s first, both
  showing one pose, compared by their opaque pixels' world positions under the brief's placing rule.
- AC6's Linux half takes any local `deepbuild-headless` image whose Architecture is amd64, the newest first, rather
  than the brief's `deepbuild-headless:0215a844b59b`: that image is gone from the reference Mac, and each image is
  tagged by a hash of its whole checkout, so no one tag outlives a commit. `castHolds` is plain JavaScript run by the
  image's node, so any such image reads it; the run names the image it took.

## How to run

```
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build -p deep-hook -p deep-evidence
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2428 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Docker with a local linux/amd64 `deepbuild-headless` image (built by `scripts/headless-image.mjs`) is needed for AC6's
Linux half; nothing is pulled.

## The taste call

AC7's picture is attached to the PR and shown to the owner. The call is recorded in `TASTE.json` beside this file:
`{issue: 2428, criterion: "#2428.c18e1035", verdict: "looks_right" | "looks_wrong", who, when (ISO 8601),
screenshots: {"cast-4x.png": <sha256>}, note}`, the hash the run printed. A call on another picture leaves the run
INCONCLUSIVE.
