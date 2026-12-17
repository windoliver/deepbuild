# #2372 acceptance tests: sprites written as rows

Blind acceptance tests for windoliver/deepbuild#2372 ("Sprites written as rows: an agent writes a sprite as rows of
palette keys, the job makes its frames exact, and the same rows read back"). Written at base `2a831022ca`, moved to main `1691b933a7`, from the issue
(body, Scope, Fields, the six criteria, Proof, and the owner's comment that `sprite.rows` already exists at the base), its
design sections (`node scripts/design-section.mjs --issue 2372`: Scenes, physics and the canvas core; Extension API;
Asset job: pixel kinds; Pack: pixel@1; Check input: pixel kinds, with their as-built notes), `AGENTS.md`, the owner's
surface brief with its correction (through the hub, `palette` is a name or a palette asset's SHA-256 and `doc` is null)
and the base commit alone. No implementation of the read or the plants was seen. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

At the base, for names and shapes only: `packages/jobs/asset-tools/{index.ts,pixel/run-rows.mjs,pixel/common.mjs}`,
`packages/hub/src/{tools.ts,hub-canvas.ts}`, `crates/deep-show/src/main.rs` (`query_call`, `planted`), and the suites
`2376`, `195` (jobs, sprites), `125` (jobs), `3569`, `1725`, `1732`, `1723`, `806`, `535`, `2386`, `2430` and `161`.

## Criteria to tests

IDs are `#2372.` plus the first 8 hex of the SHA-256 of each checkbox's text, trimmed, whitespace collapsed.

| AC | ID | Test (file: title) | Planted twin |
|---|---|---|---|
| AC1 | `#2372.3d47fbd4` | `ac1-heart.test.ts`: `the 16 × 16 heart of three legend characters over the 16-color palette gives frame.0, whose 256 pixels are each its character's palette color at alpha 255 or alpha 0, and pixel.grid passes on it`; `the heart's bytes on macOS arm64 are the bytes the same job gives on Linux x86_64`; `through deep_job the heart is done with no ask and no hosted model call, and a rerun is a cache hit that starts no tool and answers the same frame.0` | `rows_bottom_up`: `planted rows_bottom_up draws the heart upside down and fails, naming row 3 as the first row that differs` |
| AC2 | `#2372.f57dbebd` | `ac2-refusals.test.ts`: `a 15-character row in frame 2 is refused with rows.width naming frame 2, row 6 and 15; an x the legend lacks with rows.unknown_char naming row 9, column 5; index 16 on the 16-color palette with rows.index; a frame of 65 rows with rows.limit; none writes an asset` | `pads_short_row`: `planted pads_short_row writes frame.0 and frame.1 where the 15-character row in frame 2 must be refused with rows.width` |
| AC3 | `#2372.814100d9` | `ac3-read-back.test.ts`: `deep_query what: pixels on the heart returns its 16 rows in the fixed legend, which written back through sprite.rows give the heart's hash, and each frame of the 4-frame walk does the same`; `on a frame holding one pixel a single code off the palette the read is refused with pixel.off_palette naming that pixel, (7, 5)`; `through the hub's deep_query, an agent's session reads the heart by its hash with the palette asset by its hash, and its rows written back give the heart's hash` | `pixels_nearest_color`: `planted pixels_nearest_color returns rows for the frame with a pixel off the palette where the read must refuse with pixel.off_palette` |
| AC4 | `#2372.b18f53e3` | `ac4-against.test.ts`: `frames 1 and 2 of the walk strip, which differ in 7 pixels inside a 3 × 4 box with one turning transparent, return changed.count 7 and box [9, 9, 3, 4], and the equal frames 3 and 1 return 0` | `pixels_changed_opaque_only`: `planted pixels_changed_opaque_only misses the pixel that turned transparent and returns 6 for frames 1 and 2` |
| AC5 | `#2372.91e55f63` | `ac5-readings.test.ts`: `on the heart the colors counts sum to 256 and are each character's count, opaque_box is [1, 2, 14, 12], and lone is 1, the highlight pixel at (4, 3)` | `pixels_lone_diagonal`: `planted pixels_lone_diagonal counts the highlight's diagonal neighbor and returns lone 0 on the heart` |
| AC6 | `#2372.844a7868` | `ac6-budgets.test.ts`: `writing 64 frames of 64 × 64 px through sprite.rows takes under 50 ms by the tool's own clock, …`; `reading one 64 × 64 frame with deep_query what: pixels takes under 5 ms on the release canvas core, …`; `a piece that draws the walk's four frames made from rows runs no more operators and makes no more allocations in each of 60 frames than one that draws the same frames from files` | none: budgets |

Each title starts with `AC<n> #2372.<id>`. `twins.json` maps each ID to its plants.

## The plants

| Plant | Chosen by | What it must do |
|---|---|---|
| `rows_bottom_up` | `DEEP_2372_PLANT` in the tool's environment | `sprite.rows` draws each frame's rows bottom to top: the last row becomes the top row. |
| `pads_short_row` | `DEEP_2372_PLANT` | A row shorter than the cell is padded at its right with transparent pixels and the asset written, where it must refuse with `rows.width`. |
| `pixels_nearest_color` | the `planted` field of `deep-show run`'s input | The read prints an off-palette pixel as the nearest palette color instead of refusing. |
| `pixels_changed_opaque_only` | `planted` | `changed` counts a pixel only when it is opaque in both frames. |
| `pixels_lone_diagonal` | `planted` | `lone` counts diagonal neighbors as neighbors. |

The job's tests set `DEEP_2372_PLANT` only on the child they spawn and strip every other `DEEP_<n>_PLANT` and `GIT_*`.

## The fixtures (`fixtures.ts`, built in code)

- **The palette** is #2376's 16-color fixture palette (`SIXTEEN`), passed as a list of `#rrggbb` to the job and the canvas
  core, and as a palette asset `{"colors": [...]}` by its SHA-256 through the hub.
- **The heart**: 16 rows of 16 over the legend `{'.': none, r: 2, w: 12}`. Its opaque box is `[1, 2, 14, 12]`. Its
  highlight is three `w` pixels: (3, 4) and (3, 5) touch, and (4, 3) touches only (3, 4)'s corner, so (4, 3) is the one
  opaque pixel with no neighbor of its own color above, below, left or right (`lone` 1), and with diagonals counted
  there is none (0). Read in the fixed legend it holds 142 `.`, 111 `2` and 3 `c`. Upside down, its first row that
  differs is row 3.
- **The walk**: 4 frames of 16 × 16 over `{'.': none, e: 0, l: 1, h: 4, b: 9}`. Frames 1 and 2 (numbered from 0) differ
  in exactly 7 pixels, inside the box `[9, 9, 3, 4]`; 6 are opaque in both and (11, 12) turns transparent. Frame 3 is
  frame 1. For the read it is also a 64 × 16 strip, encoded here with #161's encoder.
- **The pixel off the palette**: the walk strip with frame 2's (7, 5), `#3d63b8`, set to `#3d63b9`.
- **The budget job**: 64 frames of 64 rows of 64 characters over a 17-entry legend (`.` and 16 indices).

## What each test holds

- **AC1**: the job (`packages/jobs/asset-tools/pixel/run-rows.mjs`, run by Node from its folder with `{params,
  inputs}` on stdin) writes one frame, `frame.0`, 16 × 16, each pixel its character's palette color at alpha 255, or alpha 0
  for `.`; the job's registered `pixel.grid` check (as #195's `checkFailures` runs it) passes. The Linux leg runs the
  same tool in the `deep183-linux-hub:bwrap` image (linux/amd64, Node 24) through `docker --context colima-x64`, the
  tool folder mounted read-only and no network, and compares SHA-256; with no such image or docker it is INCONCLUSIVE,
  never a pass. The hub leg is #195's: #125's world with its loopback provider and no standing rule, asset-tools
  installed, `deep_job {op: run, kind: sprite.rows, tool: deep-rows@1.0.0}` twice; receipts `miss` then `hit`, no
  `process.starting` after the first run, both answering the tool's own `frame.0` hash, no `ask.created`, and no hit on
  the provider. Planted `rows_bottom_up`: the frame equals the rows reversed, and the first row differing from the rows
  is row 3.
- **AC2**: each refusal is the tool's `refused` string, starting `sprite.rows: <code>`, with no outputs. `rows.width`
  names `frame 2`, `row 6` and 15; `rows.unknown_char` names `row 9` and `column 5`; `rows.index` names 16; `rows.limit`
  names the limit, 64. Frames, rows and columns are counted from 1, as the base's job names them. Planted
  `pads_short_row` answers `frame.0` and `frame.1` and no refusal.
- **AC3**: through `deep-show run` (the canvas core the hub runs, built by #3569's `binary` into this checkout's
  `target/`), a scenario with an evidence folder holding the assets at `<2 hex>/<62 hex>` and the session `sess-2372`;
  each call `{call: 'deep_query', session, what: 'pixels', of, frame, palette}`. The heart's reply has `cell [16, 16]`,
  the legend `{'.': 'none', '0': 0, …, 'f': 15}` and the heart's rows in it; each reply's `cell`, `legend` and `rows`
  written back through the job give the hash of the asset read (the heart, and each of the walk's `frame.0`…`frame.3`).
  The off-palette frame is refused with `code: 'pixel.off_palette'` and `pixel: [7, 5]`, with no rows; planted
  `pixels_nearest_color` answers rows. The hub leg is #1725's world (a Claude Code session bound by its hooks): the
  heart and the palette asset written into the hub's evidence store, then `deep_query {doc: null, what: 'pixels', of,
  frame: 0, palette: <palette asset's SHA-256>, against: null}`.
- **AC4**: one `deep-show run` reads the walk strip `{frame: 1, against: 2}` and `{frame: 3, against: 1}`: the first's
  `changed` is exactly `{count: 7, box: [9, 9, 3, 4]}`, the second's count is 0. Planted
  `pixels_changed_opaque_only`: the first count is 6.
- **AC5**: the heart's `readings`: `colors` sums to 256 and, without its zero entries, is `{'.': 142, '2': 111, c: 3}`;
  `opaque_box` `[1, 2, 14, 12]`; `lone` 1. Planted `pixels_lone_diagonal`: `lone` 0.
- **AC6**: each timed test takes five runs after a warm-up and is judged by `scripts/benchmark.mjs` `judgeLimit` on each
  run's idle cores; INCONCLUSIVE off a reference Mac or under load, never a pass. Writing: the tool run under `node
  --import` with a clock that starts when its first module loads and prints at exit, so Node's own start is out of it.
  Reading: the release canvas core (`cargo build --locked --release --bin deep-show` through `scripts/throttle.mjs build`
  and `scripts/lease`, only after the debug core answers the read), one `deep-show run` of 101 reads less one of 1 read,
  over 100. Per-frame work: two film pieces, each four `image@1` items in a row with `sampling: nearest`, one naming the
  job's `frame.0`…`frame.3`, the other the same frames encoded here (other bytes, same pixels); each piece in a
  `deep-show run` of its own, so neither pays the other's first-frame warm-up; `frames` for 60 frames, each frame's
  `ran` and `allocs` from rows at most those from files, as #195's atlas budget reads them.

## Run them

```
npm ci && npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -q -p deep-show -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2372 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/2372/tsconfig.json
```

Leave `CARGO_TARGET_DIR` unset (or this checkout's `target/`): the hub runs the newer of `target/release/deep-show` and
`target/debug/deep-show`. The folder runs alone (`lane.json`): AC6 is timed, AC1 and AC3 start real hubs, AC1 uses the
shared colima-x64 VM. With `--root` here Vitest writes `node_modules/.vite` in this folder; delete it before committing.
The tsconfig turns off `noUnusedLocals` and `noUnusedParameters`, as #195's sprites suite does, since #125's imported
helpers fail them on main.

## Choices this suite made beyond the brief

- The walk's "frames 1 and 2" and "two equal frames" are frames of one strip asset, numbered from 0 as the read numbers
  them, since `sprite.rows` writes one asset per frame and `against` names a frame of the same asset *(chosen)*. The
  round trip reads each of the job's frame assets at frame 0 *(chosen)*.
- A refusal of the read is a reply with `code` and `pixel` and no `rows`; its `frame` and `color` aren't checked
  *(chosen)*. `colors` may list characters with count 0 *(chosen)*. With `against` and equal frames only `count` is
  checked *(chosen)*.
- The read's call carries no `doc` on the canvas core; through the hub `doc` is null *(the brief)*.
- #2426 (PR #5586), on main at `1691b933a7`, makes `sprite.rows` take an optional `ground` param (default `'all'`, read by
  `standingOf` in `pixel/common.mjs`) and write a `clip` output, the JSON `{"ground": …}`, beside `frame.0` … `frame.n`;
  the frames are drawn as before. These tests pass no `ground` and hold only the `frame.*` outputs: the job's frame
  count, AC2's planted twin and AC6's 64 frames count `frame.*` names, not every output *(the owner's message)*.
- "Naming the first row that differs" is this suite's own comparison of the planted frame with the rows *(chosen)*.
- The per-frame work budget reads "a flipbook" as its frames drawn as `image@1` items side by side, since `image@1`
  names no field that plays frames in turn *(chosen)*.

## What could not run

The base run at main `1691b933a7` (`BASE-FAILURE.txt`): 13 failed, 4 passed of 17. The four passes are AC1's pixels,
Linux bytes and cache hit and AC2's refusals, which main's `sprite.rows` already meets. Every read test fails since the
read is missing: `bad_input` on the canvas core (no `what: pixels`, no read plants), and through the hub the schema refuses
`of`. Both job twins fail since main reads no `DEEP_2372_PLANT`. AC6's write budget read INCONCLUSIVE (thermal state
"fair", 61 to 67 ms against 50); its read budget and the release build were not reached. AC6's per-frame work fails at
main for a reason other than the read: in frame 0 the piece from rows makes 4674 allocations and the piece from files
4673, with the same 17 operators, and frames 1 to 59 do no more. Whether the job's PNG bytes or the piece's id make the
one allocation wasn't probed; the move to `1691b933a7` changes only what the `clip` output touches. The timed verdicts
are the reference Mac's in the local preflight.
