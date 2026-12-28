# #3465 evidence

## Criterion 1: what the merge base does

`ac1-merge-base.json` is the record criterion 1 asks for. It was made before any code moved, with `deep-show` and
`deep-canvas-render` built from the merge base `513165b9d`, by

```sh
node docs/evidence/3465/record.mjs <merge base's target/debug> "merge base 513165b9d" docs/evidence/3465/ac1-merge-base.json
```

`record.mjs` makes the blind suite's four fixtures (`tests/acceptance/3465/helpers.ts`, `fixtures`): 1 s of
`testsrc2` at 320 × 240 in HEVC, `hlg10`, `bt709_10` and `pq10` at 10 bits with the same pictures, and `bt709_8`.
For each it keeps the `media_import` probe's video stream, frame 0 of the `media_decode` worker path (its `planes`,
and where it is off FFmpeg's decode reduced to 8 bits, `min(255, (v + 2) >> 2)`, by more than 1), and frame 0's
`planes` on the live path (`deep-canvas-render session`). `ac1-change.json` is the same run on this change's binaries.

| | Merge base | This change |
|---|---|---|
| Probe of the 10-bit files | no `depth`; `transfer` `hlg`, `bt709`, `pq` | `depth: 10`; the same transfers |
| Worker frame 0, 10-bit | decoded, `4e92dfa9…`: within ±1 of FFmpeg's reduction (`a10cb88f…`), not equal | `a10cb88f…`, FFmpeg's reduction exactly |
| Live frame 0, 10-bit | decoded, `330b500b…`: neither FFmpeg's reduction nor the worker's frame | `a10cb88f…`, the same |
| HLG and PQ in a document | drawn as BT.709 | refused at check, `unsupported_transfer` |
| 8-bit BT.709 | worker and live `ce8ba33a…` | the same |

The record decided the rule: the merge base already decodes a 10-bit file on both paths, but each path reduces it its
own way. This change decodes it on both to FFmpeg's reduction: the platform decoder's 10-bit planes, each sample
rounded to nearest. The paths are named by the hashes above; a picture's file is in neither record.

The three 10-bit files read the same on each side: their pictures are the same, only the tag differs.

## The blind suite on each side

`suite-merge-base.txt` is the suite's run on the merge base's binaries (`probe`, `film` and `decode` fail, each for
the reason its criterion names); `suite-change.txt` is its run on this change's, with `DEEP_BASE_BIN_DIR` the merge
base's (all seven tests pass). The suite's own `BASE-FAILURE.txt` was written before any base build could run and is
left as its job wrote it.

## Other codecs and depths

A scratch run after review decoded frame 0 of 320 × 240 `testsrc2` in other codecs and depths, against FFmpeg's own
decode reduced to 8 bits with rounding to nearest:

| File | Probe `depth` | Worker path | Live path | Merge base |
|---|---|---|---|---|
| H.264 8-bit | 8 | equal | equal | equal |
| H.264 High 10 | 10 | equal | equal | worker ±1, live neither |
| HEVC 10-bit full range | 10 | equal | equal | worker ±1, live neither |
| HEVC 12-bit | 12 | equal | equal | worker ±1, live neither |
| HEVC 12-bit full range | 12 | ±1 | the worker's | worker off by 2, live neither |
| AV1 10-bit | 10 | equal | equal | worker ±1, live neither |
| VP9 8-bit and 10-bit in MP4 | 8, 10 | equal | equal | refused: "a video track without its codec configuration" |

The platform decoder's `x420` gives 12-bit chroma wrong by up to 65 code values, so a limited-range picture over 8 bits
is asked for as `sv22` (16 bits, 4:2:2 chroma rows, every other one read), which is exact at 10 and 12 bits; full range
stays `xf20`. `live::tests::a_12_bit_hevc_picture_reduces_to_ffmpegs_8_bit_planes_on_both_decoders` fails with `x420`.
The MP4 reader now keeps a `vp09` entry's size and `vpcC`, which `mp4::tests::a_vp9_entry_keeps_its_size_and_vpcc`
fails without.

The export's stream decoder (`stream.rs`) only reads back the app's own deliveries, and its encoder takes `420v`, `420f`
or BGRA buffers, so no delivery it reads is over 8 bits.

## Pictures from the real app

`pictures.mjs` draws the blind suite's fixtures in `deep-canvas-render frames` (the live view, captured at vsync 19)
and sends the HLG placement through `deep-show run`, on the merge base's binaries and this change's; `pictures.json` is
its reading.

```sh
node docs/evidence/3465/pictures.mjs <this change's target/debug> <merge base's target/debug> docs/evidence/3465
```

- `hlg-base-change.png`: the merge base applies the HLG patch as revision 1 and draws the video as if BT.709; this
  change refuses the same patch with `unsupported_transfer`, the item, the asset, `hlg` and the fix.
- `live-10bit-base-change-ffmpeg.png`: 10-bit BT.709 in the live view on each side, FFmpeg's decode, and the
  difference ×16. The two sides differ by at most 3 per channel (194 of 230,400 values over 2): the base's live
  planes were its own reduction. Against FFmpeg's RGB each side is off by up to 53 at sharp chroma edges, as the
  8-bit control is (54), from the renderer's chroma upsampling, which this change doesn't touch.
- `live-8bit-base-change.png`: 8-bit BT.709 on each side, pixel-equal.
