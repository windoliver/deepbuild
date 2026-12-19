# Acceptance tests for #6065: an item's own at.scale grows a text, an axis, a series and a point set

Written blind from issue #6065 and base commit `38361284cf7b87a9c1d7d24496b3cd317ed627ca`, the head of pull request #6032
(#5949), by a job that saw no implementation, branch or pull request for the issue. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## Criteria to tests

IDs are `#6065.` and the first 8 hex digits of SHA-256 of each criterion's text, trimmed, whitespace collapsed, the
leading `- [ ] ` dropped (`scripts/proof-change.mjs`'s `criterionId`). All tests are in `item-scale.test.ts`.

| ID | Checked by | Planted twin |
|---|---|---|
| `AC1 #6065.9f0ef49f` | One test for `film2d` and one for the live view: the same items drawn with no `at.scale` and with `at.scale: [2, 2, 1]`. Every part of the second must lie at twice its distance from the item's position and have twice its size, within 0.5 px, against the first. | Wrong: the unscaled picture standing in for the scaled one, which is what a renderer that ignores the item's scale draws. Each of the four kinds must fail by its distance and by its size, and the `rect@1` box, which its scale grows at the base, must pass. Right: the unscaled items under a camera that doubles about their position (#5949's path) must pass, so the check can be met. |
| `AC2 #6065.c6ffc928` | Two tests for each path: the items with no `at.scale`, and with `[1, 1, 1]`, have the pixel hash recorded at the base. | The items with the text one unit larger, for each path: its hash must not be the base's. |

## The numbers

- From the issue: `at.scale: [2, 2, 1]`, twice the size about the item's position, 0.5 px, `[1, 1, 1]`, and the base's own
  bytes. The issue gives no other number and the suite expects none.
- This job's choice: the page (640 × 400), the position (40, 10) shared by the four kinds and the box, and the items. A
  point `p` of the unscaled picture must land at `(40, 10) + 2 (p − (40, 10))`. The position is off the page's origin
  and off every part's center, so a scale about the origin or about a part's own center fails.
- The camera of the right twin has its target at ((40 + 320) / 2, (10 + 200) / 2) and shows half the page's width: it
  sends `p` to `(320, 200) + 2 (p − target)`, the same point.

## How a picture is read

It is read as #5949's suite reads it (`tests/acceptance/5949/helpers.ts`, `partsOf`, whose look and paths this suite
reuses): each kind in its own pure color, each part's place the center of its ink, its width and height √12 times the
spread of its ink, the axis line and the series also by their thickness, the axis labels each by place and together by
their average size.

Text is snapped to whole pixel rows by its baseline. The axis sits where #5949's suite put it, since its labels land on
the same rows here (`y → 2y − 10`). The text `LH` at size 60 sits on the item's position; with Inter's metrics its
baseline is about 60.8 px below it unscaled and twice that scaled, so both snap the same way, and at size 60 and 120
Inter's optical size is the same. The right twin checks this on the GPU.

## The recorded bytes

`BASE_PIXELS` holds SHA-256 of the decoded RGBA rows, recorded at the base on an Apple M-series GPU under macOS. Each test
of criterion 2 first draws #5949's page with none of the four kinds and compares it with #5949's recorded hash; where that
differs, the test fails as `INCONCLUSIVE`, never a pass. A later change to how the clean look, text or antialiasing draws
makes the items' hash stale without being this issue's fault: compare with the merge base before disputing.

## Running it

```sh
DEEP_LEASE_WAIT=60 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -p deep-gpu-layer --bin deep-gpu
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/6065 --testTimeout=600000 --reporter=verbose --silent=false
```

The suite runs `cargo build` for `deep-gpu` itself, or takes the binary `DEEP_BIN_DIR` holds. It needs macOS's Metal
device, no window and no screen. `BASE-FAILURE.txt` is the run at the base: criterion 1's two tests fail there, the rest
pass.
