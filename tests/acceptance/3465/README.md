# Acceptance tests for #3465: a video tagged HLG or PQ, or coded at over 8 bits

Written first, by a job that saw only issue #3465 (its body as read on Dec 1, 2026), the design sections it links
(`node scripts/design-section.mjs --issue 3465`: Asset, Image `image@1`: video frames, Decode worker, Check input:
export kinds, Media asset), AGENTS.md and the repository at base commit `513165b9d` (origin/main). No implementation
was read. The implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding).

Read at the base, to find the surface: `crates/deep-codecs/src/color.rs` (`transfer` maps 16 to `pq` and 18 to
`hlg`; `describe` gives `{primaries, transfer, matrix, range, assumed}`), `crates/deep-codecs/src/lib.rs` (`probe`,
whose video stream holds no depth, and `decode`, whose `frames: [k]` names each frame's `planes`),
`crates/deep-codecs/src/apple.rs:576` (the live decode asks for `420v`/`420f`), `crates/deep-show/src/media.rs`
(`probe_assets`, the media calls, the worker's planted names), `crates/deep-show/src/generated.rs` (`named`: the
strips and `media.strip@1` items naming an asset), `crates/deep-marks-render/src/video.rs` (the live player's
`planes_hash`), and the suites of #498 (decode), #499 (video, and the redraft of its AC10), #935, #3464 and #3467,
whose helpers this suite imports unchanged.

## Run them

From the checkout's root, Node 24, each file alone:

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/3465/tsconfig.json
DEEP_BIN_DIR="$PWD/target/debug" node node_modules/vitest/vitest.mjs run --root tests/acceptance/3465 --no-file-parallelism probe.test.ts
DEEP_BIN_DIR="$PWD/target/debug" node node_modules/vitest/vitest.mjs run --root tests/acceptance/3465 --no-file-parallelism film.test.ts
DEEP_BIN_DIR="$PWD/target/debug" node node_modules/vitest/vitest.mjs run --root tests/acceptance/3465 --no-file-parallelism decode.test.ts
DEEP_BIN_DIR="$PWD/target/debug" DEEP_BASE_BIN_DIR=<merge base's target/debug> node node_modules/vitest/vitest.mjs run --root tests/acceptance/3465 --no-file-parallelism base.test.ts
```

`DEEP_BIN_DIR` names the folder holding the `deep-show` and `deep-canvas-render` under test; unset, #3467's
`useBinary` runs `cargo build --locked --bin <name>` first. `DEEP_BASE_BIN_DIR` names a folder holding the merge
base's own `deep-show` and `deep-canvas-render` (built from the PR's merge base, e.g. in a worktree there); unset,
`base.test.ts` is `BLOCKED:`. ffmpeg and ffprobe with libx265 are found as #499's suite finds them; without them a
test is `BLOCKED:`. `lane.json` runs the folder alone. A `--root` run leaves `tests/acceptance/3465/node_modules/.vite`;
remove it.

## Fixtures

Made at test time by ffmpeg, never committed (`helpers.ts`, `fixtures`). Each is 1 s of `testsrc2` at 320 × 240 and
30 fps, HEVC by libx265 (`keyint=30:bframes=0`, one key frame, 30 frames), tagged `hvc1`, with 1 s of AAC; the VUI
and the MP4's `colr nclx` box both carry primaries BT.709, matrix BT.709, limited range and the transfer below
(encoded once with the VUI, then remuxed with `-movflags +write_colr`):

| Name | Samples | Transfer (ffprobe) |
|---|---|---|
| `hlg10` | `yuv420p10le` | `arib-std-b67` (18) |
| `bt709_10` | `yuv420p10le` | `bt709` (1) |
| `pq10` | `yuv420p10le` | `smpte2084` (16) |
| `bt709_8` | `yuv420p` | `bt709` (1) |

Each is checked with ffprobe (codec, pixel format, size, the four color tags, one audio stream, 30 frames by FFmpeg's
decode). The three 10-bit files must have the same `framemd5` of every frame by FFmpeg's own decode: the same pictures,
only the tag differs. Any miss is `BLOCKED:`, naming what came out.

"FFmpeg's decode reduced to 8 bits" is FFmpeg's `yuv420p10le` decode of frame 0, each sample `v` reduced to
`min(255, (v + 2) >> 2)`, rounding to nearest. The ±1 tolerance covers a decoder that truncates (`v >> 2`) instead.

## The surface under test

Every call exists at the base; this suite adds no call, binary or request field. The new reply fields and planted
names are this job's choices where the issue leaves one.

- **The probe** is `deep-show run`'s `{"call": "media_import", "path"}`. Its reply's
  `asset.probe.streams[]` video stream gains **`depth`**, a whole number, the bits of a sample (the issue's Scope):
  `10` for the 10-bit fixtures and `8` for `bt709_8`. Its `color.transfer` is the base's word (`hlg`, `pq`, `bt709`).
- **The worker path** is `{"call": "media_decode", "path", "out", "format": "yuv", "frames": [k, …]}`: its
  `decoded.streams[]` video stream's `frames[]` each name a `file` under `out` (8-bit I420, Y then Cb then Cr) and
  `planes`, that file's SHA-256. A refusal is the reply's `refused` (or `error`), and a depth refusal is one whose
  JSON text holds the word `depth`. A refused probe counts the same way.
- **The live path** is `deep-canvas-render session` (#3467's surface, unchanged): a 640 × 360 board whose one
  `image@1` item `rec` plays the file in a 320 × 240 box, one step per time asked, each at the middle of a frame's
  interval. `players.rec.shown[]` rows carry `t` and `planes`, the SHA-256 of the frame's I420 planes as the
  canonical decode names them. A frame not shown is a refusal when the answer's JSON text holds `depth`.
- **The check** is `deep-show run`'s `deep_show` patch from an agent's session on a stored film (#96's shared
  document, as #499's AC10 redraft and #935 store one), then `revisions` and `read`. Revision 0 holds the three
  recordings in `assets` and no items. Each patch, on base 0, creates one item: `image@1` with `params.asset` and
  `params.frames {start, in, rate}`, or `media.strip@1` with `params {track, src: {asset}, start, in, rate}`. A
  refusal is `outcome: "refused"`, `rev: 0`, with an issue of `severity: "error"` whose `ids` hold the item and whose
  JSON text holds the asset's SHA-256 and the transfer as a word (`hlg` or `pq`). The issue's code and the fix's
  words are the implementer's; this suite reads neither.
- The scenario's `planted` reaches the hub and the decode worker as at the base (`worker_planted` in
  `crates/deep-show/src/media.rs`). An unknown name answers `{"ok": false, "code": "bad_input"}`, and the test fails
  there, naming the planted program.

### Planted programs (this job's names; the implementer builds them)

| `planted` | Where | Criterion | The wrong program |
|---|---|---|---|
| `checks_matrix_and_range_only` | `deep-show run`, the document check | 3 | The shipped check, but an item's video is judged on its probe's matrix and range alone, never its transfer, so HLG and PQ recordings are placed |
| `reads_16bit_planes_as_8bit` | `deep-show run`, the decode worker | 4 | The shipped worker, but a picture whose samples are 16 bits wide (10 bits in 16) is copied out as if each byte were a sample, so frame 0's planes are the low and high bytes of the 16-bit samples |

Both are twins: each varies one step of the shipped program. At the base both answer `bad_input`.

## Criteria to tests

| Criterion | Test | Asserts | Wrong program it fails on |
|---|---|---|---|
| 1 | none (README: Readings) | The record before code moves is the implementer's evidence for the PR; this job's run on the base records it too, in `BASE-FAILURE.txt` | — |
| 2 | `probe.test.ts` | `media_import` of `hlg10`, `bt709_10` and `pq10`: the video stream's `depth` is 10 and `color.transfer` is `hlg`, `bt709`, `pq` | The merge base: the stream holds no `depth`, and the message names the field |
| 3 | `film.test.ts` first | Four patches on revision 0 place `hlg10` as `image@1` video frames and as a strip, and `pq10` both ways: each refused at `rev` 0 with an error naming its item, the asset's hash and `hlg` or `pq`; `revisions` keeps 0 current and `read` holds revision 0's hash; then the 8-bit BT.709 recording as `image@1` applies as revision 1 | The merge base: the patches apply |
| 3 | `film.test.ts` second | With `checks_matrix_and_range_only` the same judgment fails, naming `hlg` and `pq` | The planted check; at the base, `bad_input` |
| 4 | `decode.test.ts` first | `bt709_10`'s frame 0: decoded on the worker path, each of its Y, Cb and Cr planes within ±1 of FFmpeg's decode reduced to 8 bits, with `planes` its file's hash, and on the live path its `planes` either that reduction's hash or the worker path's; or both paths refuse it naming `depth`. One path decoding and the other refusing fails | Whatever the base does, which the run records |
| 4 | `decode.test.ts` second | With `reads_16bit_planes_as_8bit` the worker decodes frame 0 and the same judgment fails, naming a plane | The planted decoder; at the base, `bad_input` |
| 5 | `base.test.ts` first | `bt709_8`'s probe here has the video stream's `depth` 8, and with that field taken out equals the merge base's probe, field by field | The merge base as the code under test: no `depth` |
| 5 | `base.test.ts` second | `bt709_8`'s 30 frames by the worker path are byte-equal to the merge base's, with the same `planes`; on the live path frames 0, 1, 17 and 29 name the same `planes` as the merge base's | A change that alters an 8-bit decode |

## Readings where the issue leaves a choice

1. **Criterion 1 has no test.** It asks for a record attached to the PR, not a behavior; no program could fail it.
   It must be run before code moves: `probe.test.ts` and the first test of `decode.test.ts` on the base's binaries
   print each probe's reply and frame 0's planes or error on both paths. This job couldn't build the base (no build
   grant came on the shared machine), so `BASE-FAILURE.txt` doesn't hold that record.
2. **"On both decode paths"** is the `media_decode` worker (the canonical decode) and the live player of
   `deep-canvas-render session`, as #499 and #3467 drive them. The live path reports no bytes, only `planes` hashes,
   so ±1 can't be read there pixel by pixel: it must name the hash of FFmpeg's reduction or of the worker path's frame
   0, which is itself held to ±1. A live decoder off by one where the worker isn't fails; this is stricter than the
   criterion, and the price of reading the live path by what it reports.
3. **The rule's choice is read from the run.** Either outcome passes, but the same on both paths: the issue's Scope
   says "either decodes, on both decode paths, … or is refused naming its depth", one rule.
4. **"Refused at check"** is a patch refused by the document check with `rev` staying 0. The issue's code, the fix
   text and the issue's `path` are left to the implementer; the issue must be an error naming the item in `ids` and
   holding the asset's hash and the transfer word.
5. **"Byte-equal to the merge base's"** compares against the merge base's own binaries, named by `DEEP_BASE_BIN_DIR`,
   not against recorded values: a recording would pin VideoToolbox's output on one macOS, and the criterion names
   the base, not FFmpeg. At the base itself, with both folders the same build, the second test of `base.test.ts`
   passes; the criterion is a no-regression guard and has no twin (a wrong program for it is any change to an 8-bit
   decode, which this job can't plant without writing the change).
6. **"Its probe differs only by the new `depth`"** is read on the whole `asset` reply: every field equal but the video
   stream's `depth`, which must be 8.

## What these tests don't cover

The design sentences in Asset and Decode worker (docs-only, a diff review), the PR's record of criterion 1, a tone
map, HDR surfaces, 10-bit planes through the pipeline, and an HDR export (the issue's "Not in this task").
