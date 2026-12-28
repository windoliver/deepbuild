# Acceptance tests for #2439: a look's paper lines and its hand-drawn strokes are drawn

Written from issue #2439, its design row in `docs/canvas-primitives.md` (Look `look@1`: ruled paper, hand-drawn lines and
the boil) and base commit `0f880034dd`, by a job that saw no implementation. The implementing agent doesn't edit these
files; a dispute goes to a blind redraft (AGENTS.md, Proof).

| File | What it proves |
|---|---|
| `paper.test.ts` | A still shows the rules, the margin, the spine and the grid where the row puts them, in the look's roles, under the layers; a 2D camera moves and scales them, and they repeat page by page |
| `hand.test.ts` | A pencil stroke strays from the exact one by at most its wobble; passes are separate strokes; a time draws one picture cold, sought or played; a stroke trimmed on keeps what it drew |
| `boil.test.ts` | A cycle of three drawings moves the stroke and repeats, the paper stays, and reduced motion holds the first drawing |
| `one-geometry.test.ts` | An exported frame is the still at its time, and `deep-gpu`'s `film2d` draws the same rules and stroke within anti-aliasing |
| `layout.test.ts` | `film.layout` passes a text over a drawn rule and still reports a real stroke across it |

Each file holds its planted wrong programs: a look, a film or a changed picture such a program would draw, judged by the
function that judges the real one.

## Choices

- Every picture is 480 × 270 px on a page of the same size, so a line at a whole px covers whole pixels and each pixel has
  one expected color. A pixel a line's edge crosses, or where two lines of different roles cross, isn't read.
- Colors come from the shipped `notebook_pencil` look's palette, within 8 code values; the margin's opacity is 0.5.
- The grid's line at 0 isn't read: the row doesn't say whether 0 is "inside the page".
- Ink is a pixel over half way from the ground to the ink color. A hand's reach has 1 px more for anti-aliasing.
- "Within anti-aliasing": a pixel lies within 24 code values of the range its 3 × 3 neighbors span in the other picture;
  40 pixels of the picture may miss it. The part of a trimmed stroke already drawn may gain or lose 8 pixels. A stroke
  flattened at another step missed by up to 20 and 3, one with another seed by over 1,900 and 600, in drawings
  made by a script from the row.

## Left out

The fade of lines under 4 px apart, `out_of_range` for a field outside its range, an export with alpha, `anchor: frame` as
a passing case (it is only the planted paper that ignores the camera), a stroke with no width of its own, the exact edge
of a fill under a hand's stroke, and data marks. The brief named five behaviors, and these are in the row beyond them.

## Running

```sh
node scripts/throttle.mjs test --wait 60 -- node_modules/.bin/vitest run --no-file-parallelism tests/acceptance/2439
```

`cargo` must be on PATH, and the pictures need macOS's Metal device. The suite was not run at
the base commit by the job that wrote it: no build or test grant came in its time box. `BASE-FAILURE.txt` says what is
expected there.
