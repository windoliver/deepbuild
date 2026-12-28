# #2427 acceptance tests: a drawing edit of one change

Blind acceptance tests for windoliver/deepbuild#2427 ("A drawing edit of one change: a pose, a weapon or a face is the
approved sprite with one change, and every cell outside the change is the approved sprite's own"), criteria AC1 to
AC7. Written at base `38a7d69549` from the issue, the design and the base commit alone; no implementation of #2427 was
seen.

## What was read

- The issue (`gh issue view 2427`) and `node scripts/design-section.mjs --issue 2427`: Blocks for plug-ins that do real
  work; Generation job (its as-built notes for #125, #2373 and #2429); Check input: pixel kinds.
- `AGENTS.md` (Proof) and the coordinator's surface brief for this job.
- For surfaces only, at the base: `packages/jobs/meshgen/` (`index.ts`'s drawing schema and checks, `tool/hosted.mjs`,
  `tool/pixel.mjs`, `tool/key.mjs`, `check/drawing.mjs`), `packages/hub/src/jobs.ts` (input checks answer `BLOCKED`
  with `check` before any ask or call; a `job.pick` taste ask pinned to an evidence manifest `{pictures}`, options
  `take` and `redo`), `tests/acceptance/125/jobs/` and `tests/acceptance/2373/pixel/` (worlds and helpers, imported
  read-only), `tests/acceptance/2373/pixel/ac7-taste.test.ts` (the taste pattern),
  `tests/acceptance/192/dungeon/helpers.ts` (a linux/amd64 Docker run).

## Criteria to tests

IDs are `#2427.` plus the first 8 hex of SHA-256 of each checkbox's text (trimmed, whitespace collapsed, `- [ ] `
dropped).

| AC | ID | Test (file: title start) | Planted twin |
|---|---|---|---|
| AC1 | `#2427.13962cf6` | `ac1-sword.test.ts`: `AC1 #2427.13962cf6 the recorded result in which 97% of the source's cells came back equal and a blade stands in the room stores a frame equal to the source byte for byte outside the region …, and editOf gives those same bytes on macOS arm64 and Linux x86_64` | `edit-stores-whole-result`: `AC1 … planted edit-stores-whole-result stores the whole result, and its frame differs from the source in cells outside the region, the failure naming their count` |
| AC2 | `#2427.73d35312` | `ac2-lost.test.ts`: `AC2 #2427.73d35312 the recorded result whose figure came back a tenth taller, with 62% of the source's cells equal, is refused with drawing.edit_lost naming 0.62, and no asset is stored that an item can name` | `edit-takes-lost-result`: `AC2 … planted edit-takes-lost-result takes the lost result anyway, stores a frame and fails the fixture` |
| AC3 | `#2427.73a016ce` | `ac3-eyes.test.ts`: `AC3 #2427.73a016ce with region set to the 6 × 3 cells of the eyes, the stored frame differs from the source only inside those cells, and the recorded result that also moved the belt leaves the belt as the source has it` | `edit-takes-every-change`: `AC3 … planted edit-takes-every-change takes every cell that came back different, ignoring the region, and moves the belt` |
| AC4 | `#2427.f45f3258` | `ac4-wide.test.ts`: `AC4 #2427.f45f3258 the recorded result that changed 60% of the source's opaque cells is refused with drawing.edit_wide naming the share, and stores nothing` | `edit-takes-wide-region`: `AC4 … planted edit-takes-wide-region stores the region that changes 60% of the source anyway and fails the fixture` |
| AC5 | `#2427.3c5701b8` | `ac5-request.test.ts`: `AC5 #2427.3c5701b8 in the request picture every source cell is one whole block of k × k px for one whole k, every other pixel the flat key, and its key color is one no source pixel holds` | `edit-enlarges-by-7.5`: `AC5 … planted edit-enlarges-by-7.5 enlarges the source by 7.5 and fails, naming the first uneven block` |
| AC6 | `#2427.e9ad497f` | `ac6-pick.test.ts`: `AC6 #2427.e9ad497f the pick for the first criterion's result shows the region beside the source, after take an item may name the new frame, and the record holds no second ask about the source` | `edit-asks-whole-figure`: `AC6 … planted edit-asks-whole-figure asks about the whole figure and fails, naming the second ask` |
| AC7 | `#2427.61581a4a` | `ac7-taste.test.ts`: `AC7 #2427.61581a4a the check run takes the source, the request picture, the result and the stored frame at 8 times their size with the region outlined from the job's own output, and the recorded call …; with none the run is INCONCLUSIVE, never PASS` | none: a taste call |

## The planted programs

`twins.json` maps each ID to its plant. Each is selected by `DEEP_HUB_PLANT`, which reaches `gen-hosted@1.0.0` as
`call.plant`, the drawing kind's checks as `spec.job.plant`, and `editOf` as its `plant` option. The implementer adds
each, doing exactly this and nothing else:

- `edit-stores-whole-result`: the stored frame takes every cell of the source's area and the room from the reading of
  the result, the region's cells and all the rest, instead of the source's own outside the region. The recorded
  result's 42 drifted cells away from the blade then differ from the source.
- `edit-takes-lost-result`: skips the `drawing.edit_lost` refusal; a result whose `found` is under 0.9 goes on to take
  its region and is stored as if it had come back.
- `edit-takes-every-change`: ignores `edit.region`; the region is every source cell that read different from the
  source, plus the room's cells read opaque.
- `edit-takes-wide-region`: skips the `drawing.edit_wide` refusal; a region that changes more than half of the source's
  opaque cells is stored.
- `edit-enlarges-by-7.5`: builds the request picture with k = 7.5 (each cell drawn by nearest at 7.5 px a side, the
  picture `(left + w + right) · 7.5 × (top + h + bottom) · 7.5` px), so its blocks are 7 and 8 px.
- `edit-asks-whole-figure`: besides the pick showing the region beside the source, raises a second taste ask about the
  whole new figure: its pinned evidence names the stored `frame.0` (or the source) whole.

## The fixtures (`fixtures.ts`)

One palette for all: `#101418 #2b2f3a #4f5563 #8a919e #e8e6df #ff00ff #181c22 #333744 #575d6b #9299a6`, `pixel.cell`
8. Every source is a 40 × 40 cell drawing made in the same hub by a plain pixel drawing job (the provider delivers it
at 40 × 40 px, so the snap is the color step alone); its stored `frame.0` must equal the fixture cell for cell before
the edit runs, and the edit names it by `{name: 'reference', sha256}` and `edit.of`. Each recorded result is the
request canvas drawn at its own size, k = floor(1024 / the longer side), every cell one block, every transparent cell
the key.

- **The knight** (AC1, AC3, AC5, AC6, AC7): head, body, legs and two arms, a 1-cell `#101418` outline, seeded noise of
  `#2b2f3a #4f5563 #8a919e` inside, the right arm's four rows (x 30 to 39) in fixed stripes of period 3 so that no
  read shifted by one or two columns there comes back equal, white eyes with dark
  pupils in the 6 × 3 cells at (17, 5), a white belt in row 23 (x 10 to 28), and six `#ff00ff` cells on the chest, so
  the key must be `#00ff00`. 668 opaque cells.
- **AC1's result** (room `[0, 0, 6, 0]`, 46 × 40 cells at 22 px, 1012 × 880): a blade of 12 cells `#8a919e` in the
  room (x 40 to 45, rows 17 and 18), the 6 hand cells beside it (x 37 to 39, rows 17 and 18) turned `#101418`, and 42
  single drifted cells away from them (x under 30, no two touching) turned to the next grey. 48 of 1,600 source cells
  differ: `found` 0.97 at the best place, and every best place reads the result as drawn. The region is the blade and
  the hand, `[37, 17, 9, 2]`; `kept` is 662 / 668. The expected frame is 48 × 40: the source, the blade and the hand.
- **AC3's result** (room 0, 1000 × 1000): the eyes shut (rows 5 and 7 of the 6 × 3 cells `#8a919e`, row 6
  `#101418`) and the belt moved from row 23 to row 25. `region: [17, 5, 6, 3]`.
- **The robed figure** (AC2): 24 columns (x 8 to 31) each from row 0 down to its hem at row 24 or 25, 608 opaque cells
  and 992 transparent ones. **AC2's result** draws it a tenth taller, stretched from the hem up and cut by the canvas
  top, in the near shades `#181c22 #333744 #575d6b #9299a6`: no figure cell ever comes back equal and every ground cell
  does at the right place, so the best share at any place is 992 / 1,600 = 0.62 exactly.
- **The small figure** (AC4): an 8 × 10 block at (16, 15) on a wide transparent ground, outline and noise, 80 opaque
  cells. **AC4's result** turns its 48 inner cells to the near shades: `found` 0.97, and with `region: [16, 15, 8, 10]`
  60% of the opaque cells change.

`bestShare` is the brief's search done by brute force: block sizes from 0.97 to 1.03 times the result's own in steps of
0.005 on each axis, offsets of whole pixels within half a block, each cell read at its block's centre, transparent
under alpha 128 or at the key. The tests assert each fixture's stated share with it. A finer probe (offsets in half
pixels, steps of 0.0025) gave the same four shares, and for the knight's two results and AC4's, every best place it
found reads the result exactly as drawn.

## What each test holds

- **AC1**: done; `frame.0` 48 × 40; every cell outside the blade and the hand equal to the stored source's RGBA bytes
  (room cells outside them transparent), else `<n> cells outside the region differ from the source's, first …`; the 18
  cells of the change as the result has them; `made_by.edit` `{of: the source, found: 0.97 ± 0.005, kept > 0.9, region:
  [37, 17, 9, 2]}`. Then `editOf(source, result, {frame: 0, room, palette, cell: 8})` from
  `packages/jobs/meshgen/tool/sprite-edit.mjs` on this Mac (must be darwin-arm64) and in `deepbuild-headless:0215a844b59b`
  under `docker run --platform linux/amd64 --network none`, the checkout mounted read-only and its inputs under
  `target/x86-2427/`: both bytes must equal the job's stored `frame.0`. No Docker or no image: INCONCLUSIVE, never PASS.
  The twin must fail with `42 cells outside the region differ …`.
- **AC2**: refused, the reason starting `drawing.edit_lost` and naming `0.62`; no `frame.0` stored; no PNG added to
  the evidence store but the request picture the provider got. The twin must fail both as not refused and as storing a
  `frame.0`.
- **AC3**: done; no cell outside `[17, 5, 6, 3]` differs from the source; the belt's cells (rows 23 and 25) as the
  source has them; the eyes as the result has them; `made_by.edit.region` `[17, 5, 6, 3]`. The twin must fail naming
  the belt.
- **AC4**: refused, the reason starting `drawing.edit_wide` and naming `0.6` or `0.60`; nothing stored, as in AC2. The
  twin must fail as not refused and as storing a `frame.0`.
- **AC5**: the last `POST /v1/draw` whose body has `edit`: its `edit.image` decodes to a picture of whole k × k blocks
  over the 46 × 40 request canvas, each source cell's block its color at alpha 255, every other block the key at alpha
  255; the body's `key` is `#rrggbb` and no source cell holds it; the `request` output is those bytes and
  `made_by.edit.request` their SHA-256. A picture that isn't whole blocks fails with `the first uneven block is cell
  (x, y)`.
- **AC6**: the done reply's `pick` is a taste ask pinned to evidence whose manifest pictures are `region` (the region
  output) then `source` (`edit.of`), with options `take` and `redo`. An edit whose `of` is the new frame is `BLOCKED`
  with `check: 'drawing.edit'` and sends nothing before the answer; after `deep inbox answer … take` it isn't, and
  reaches the provider (it then fails on an empty delivery). Of every `ask.created` whose data or pinned evidence names
  the source's or the new frame's SHA-256, only the pick may be there; another fails with `the record holds a second ask
  about the source: ask:<id>`.
- **AC7**: from the AC1 run, writes `target/evidence/2427/source-8x.png`, `request-8x.png`, `result-8x.png` and
  `stored-8x.png`: each at 8 px a cell (the request and the result read at their block centres), the region from
  `made_by.edit.region` outlined 2 px in `#ffd400`. It reads INCONCLUSIVE until `TASTE.json` records a call on exactly
  those hashes.

## Surfaces invented beyond the brief

- The edit's `POST /v1/draw` body keeps the job's `prompt`, as the base tool sends it; the fixtures deliver by prompt.
- A transparent source cell is drawn in the request picture as the key, like the room ("every other pixel").
- "An item may name the new frame" is read as the brief's probe: an edit of it no longer `BLOCKED` by `drawing.edit`,
  and its call reaching the provider.
- "An ask about the source" is any `ask.created` whose data or pinned evidence text names the source's or the new
  frame's SHA-256.
- "No asset an item can name" is no `frame.0` in the store and no new PNG in it but the request picture.
- `editOf` may answer at once or as a promise; its `bytes` are PNG bytes.
- The taste pictures go to `target/evidence/2427/` (push them with `node scripts/evidence-media.mjs push 2427 …`).

## How to run

```
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build -p deep-hook
scripts/lease cargo build -p deep-evidence
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2427 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Docker with `deepbuild-headless:0215a844b59b` (linux/amd64) is needed for AC1's Linux half; nothing is pulled.

## The taste call

AC7's pictures are attached to the PR and shown to the owner. The call is recorded in `TASTE.json` beside this file:
`{issue: 2427, criterion: "#2427.61581a4a", verdict: "looks_right" | "looks_wrong", who, when (ISO 8601),
screenshots: {<name>: <sha256>}, note}`, the hashes those the run printed. A call on other pictures leaves the run
INCONCLUSIVE.
