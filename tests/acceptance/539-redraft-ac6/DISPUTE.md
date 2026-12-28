# Dispute: #539 criterion 6, the first draft's taste document

**What fails.** `tests/acceptance/539/ac6-taste.test.ts` clicks where the base looked for a cell, not where the window
draws it. Its page is 224 × 224 u and its panel 1512 × 982 points. The window draws a page of another shape than its
panel from the panel's top left (`docs/adr/0042-a-reading-lens-on-text-in-an-inset.md`), and the first draft's own
approved pictures show the board there. The base's pointer counted from the panel's middle instead, so its click for cell
(7, 3) fell on another place than the cell it lit. With [#6311](https://github.com/windoliver/deepbuild/pull/6311) a
press reaches what the picture shows (`docs/adr/0166-a-flat-page-plays-in-the-panel-and-a-press-reaches-it.md`), and the
same click falls beside the board: "the click writes one pick entry for (7, 3): expected '[]'".

**How the redrafts were made.** Two jobs, each given only the issue's title and body, the design and a checkout of the
base `b3aa8e541e`, never the work, the diff, the first draft or this dispute, wrote a criterion 6 test from the
criterion alone: this folder and `tests/acceptance/539-redraft-ac6-2/`. Neither job ran its test. The base refused the
second one's first document at `present`, with `number_unsourced` on its 24 grid labels. That refusal's text alone went
back to its author, who marked the labels as names; nothing was said of the work.

**What they found on the work.** Both run through to the taste call, on the base and on the work, and draw the same
pictures there, byte for byte: each lays out a page of its panel's own shape, where the two mappings agree. The replies
hold (one pick entry for (7, 3), the focus on (3, 2), the ghost under the pointer), and the call on each one's pictures,
on the owner's delegation, is looks right (`TASTE.json` in each folder). Two redrafts that pass decide against the first
draft's test with no ask (design: Dogfooding).

**What runs.** `scripts/lanes-lists.mjs` maps the first draft's file to this folder and keeps it by hand. No test was
edited.
