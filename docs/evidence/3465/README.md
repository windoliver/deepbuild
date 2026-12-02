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
