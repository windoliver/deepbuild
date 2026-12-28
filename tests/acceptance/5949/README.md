# Acceptance tests for #5949: a document's 2D camera zooms a chart, not only its position

Written blind from issue #5949 and base commit `0c3269e02da8d242ebb45c06365b42fcf2fbe528`, the tip of #898's pull request
#5950, by a job that saw no implementation, branch or pull request for the issue. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## Criteria to tests

IDs are `#5949.` and the first 8 hex digits of SHA-256 of each criterion's text, trimmed, whitespace collapsed, the
leading `- [ ] ` dropped (`scripts/proof-change.mjs`'s `criterionId`). All tests are in `camera-zoom.test.ts`.

| ID | Checked by | Planted twin |
|---|---|---|
| `AC1 #5949.bade693d` | One test for `film2d` and one for the live view: the same chart drawn under a whole-page camera and under one at half the page's width. Every part of the second must lie at twice its distance from the target and have twice its size, within 0.5 px, against the first. | The four kinds drawn under the whole-page camera, each item moved to where an offset-only renderer puts it, which is the picture the base draws. Each kind must fail by its distance and by its size, and the `rect@1` box, which zooms at the base, must pass the same check. |
| `AC2 #5949.dc68d1ae` | One test for each path: the chart under the whole-page camera has the pixel hash recorded at the base. | The same chart under a camera one unit narrower than the page, for each path: its hash must not be the base's. |

## The numbers

- From the issue: `view_width` at half the page's width, twice the distance, twice the size, 0.5 px, and the base's own
  bytes. The issue gives no other number and the suite expects none.
- This job's choice: the page (640 × 400), the target (170, 105) and the chart. The target sits off the page's center, so
  a zoom about the center fails. It is near the middle of the upper left quarter, so a picture that is only offset
  stays in the frame and its error can be read.
- A point `p` of the whole-page picture must land at `(320, 200) + 2 (p − (170, 105))`: the target lands at the page's
  center.

## How a picture is read

Each kind draws in its own pure color (a copy of the clean look with five roles added), so a pixel belongs to the kind
whose color it leans to, and its ink is how far it is from the white ground. The marks are read point by point, the axis
as its line with ticks and as its six labels, the series and the text whole. A label is judged by its own place, and the
six together by their average size, since one small digit's antialiasing alone moves its size by up to 0.4 px.

- A part's place is the center of its ink.
- Its width and height are √12 times the spread of its ink along x and y, which is the side for a filled box. They
  double when the part doubles, whatever its shape, and don't hang on one antialiased edge pixel.
- The axis line and the series also have a thickness: the median over their pixel columns of the ink in a column.

Text is snapped to whole pixel rows as it is laid out, so the same text at twice the size can sit 1 px off twice the small
one with nothing wrong. The text's and the axis's fractional places (60.5 and 176.875) are where a layout at either size
agrees. The series' rows sit where its columns may be kept per unit or per pixel and still land within 0.5 px.

That a right program can pass was checked by hand at the base, outside the suite: the chart written out at twice its
distances and sizes (points and text as their own kinds, the axis and the series as paths and texts) passes the check
with every part within 0.4 px, and so does the one whose series keeps its columns per pixel.

## The recorded bytes

`BASE_PIXELS` holds SHA-256 of the decoded RGBA rows, recorded at the base on an Apple M-series GPU under macOS. They
are that machine's pictures. Each test of criterion 2 first draws a page with no camera and none of the four kinds (a box
and a circle at fractional places) and compares it with its own recorded hash; where that differs, the test fails as
`INCONCLUSIVE`, never a pass. A later change to how the clean look, text or antialiasing draws makes the chart's hash
stale without being this issue's fault: compare with the merge base before disputing.

## Running it

```sh
DEEP_LEASE_WAIT=60 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -p deep-gpu-layer --bin deep-gpu
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5949 --testTimeout=600000 --reporter=verbose --silent=false
```

The suite runs `cargo build` for `deep-gpu` itself, or takes the binary `DEEP_BIN_DIR` holds. It needs macOS's Metal
device, no window and no screen. `BASE-FAILURE.txt` is the run at the base: criterion 1's two tests fail there, the rest
pass.
