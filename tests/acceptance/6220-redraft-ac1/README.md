# Blind redraft for #6220: a piece that doesn't loop ends in the web player on the picture of its last flick

Redrafts only criterion `#6220.4236b23d`:

> In the web player, a 1 s piece whose 1 s clip slides a box, played to `ended`, holds the picture of its last flick,
> and so does a seek to `duration`. A planted player that stops at the span shows the box back at its own place and
> fails.

Written blind, from the criterion's text, the issue's one context sentence (a placement is active on the half-open
[start, start + span); the piece ends one flick past the last one its placements cover), and the docs and code at the
base commit `9f718da50f`. No other worktree, branch, pull request, issue, comment or earlier suite for #6220 was read.
The implementing agent doesn't edit these files (AGENTS.md, Proof).

**No test here has been run**: no build, test, browser or `tsc` (see Not run).

## What was read at the base

AGENTS.md; `docs/technical-design.md` (Wrong programs, Dogfooding, Clip, placement and marker);
`tests/acceptance/172/helpers.ts` (`exportOnce`, `webReceiptOf`, `play`, `Tab`, `stagesDoc`'s film shape);
`tests/acceptance/5392/helpers.ts` and `tests/acceptance/5392-redraft-5656/` (its README's dispute over the page's
image policy, `helpers.ts`, `lane.json`); `tests/acceptance/391/loops.test.ts` (a clip and placement's shape);
`tests/acceptance/5754-redraft-3/twins.json` and its `lines.json`; `scripts/twins-lint.mjs` and
`scripts/proof-runs.mjs` (twins); `crates/deep-show/src/export/web.rs` (the page policy, `img-src 'self'`);
`crates/deep-player/web/element.js` (`play`, `currentTime`, `duration`, `#seek`, `#tick`, `#end`, the `ended` event).

## The piece

`slidingBoxPiece` (`helpers.ts`): a film of 320 × 180 at 60 frames a second under an orthographic camera one unit a
pixel, a ground rect over the whole frame, and a 40 × 60 box across the middle row whose own place is x = 20
(`at.pos[0]`). The clip `slide`, 1 s, moves its slot's `at/pos/0` linearly from 120 at 0 s to 240 at 1 s; the placement
`p` puts it on the box at 0 s, with no repeat and no extend. The transport's span is 1 s (the criterion's piece) or 2 s
(the planted test's). The three places are 100 px or more apart: own 20, first key 120, last key 240.

## The surface

`deep-show` built with the `full` features (#169's `useShow`), the piece shown and exported with `video.codec: web`
through `deep-show run` (#172's `exportOnce`), the folder served on 127.0.0.1 and opened in headless Google Chrome
with WebGPU (`CHROME_BIN`; #172's `play`), the bundle's real `<deep-player>`:

- **played to `ended`**: `currentTime = 0`, `play()`, and inside the `ended` listener, which the player calls in the
  task of its last draw, `canvas.toDataURL('image/png')`. No `ended` within 30 s fails, naming it.
- **sought to `duration`** and **to the last flick** (`duration − 1/705,600,000 s`): `currentTime = …` and
  `toDataURL` in the same script, so the same task as the seek's draw.

The page returns each data URL as a string; node decodes the base64, inflates and unfilters the PNG (`pictureOf`).
Nothing is decoded inside the page, whose `img-src 'self'` refuses a `data:` image. A picture with no pixel whose red,
green or blue is set answers `BLOCKED`, never a pass.

The box's left edge is the first pixel of the picture's middle row, from x = 2, whose colour is more than 40 from the
row's pixel at x = 1 (ground: the box never comes left of 20). Document x maps to canvas px by `canvas width / 320`;
"within a pixel" is one canvas pixel, or one document pixel when the canvas is larger.

## Criteria to tests

| ID | File | Test |
|---|---|---|
| `#6220.4236b23d` | `last-flick.test.ts` | The 1 s piece: `duration` is 1; one flick before `duration` the box's left edge is at the last key, 240, within a pixel; at `ended` and after a seek to `duration` the edge is where that last flick shows it, within a pixel. |
| `#6220.4236b23d` | `last-flick.test.ts` | Planted twin: a picture taken at exactly the placement's span has the box at its own x, 20, and the same judge (`heldFailures`) fails it with exactly the "back at its own place" line. |

Expected values come from the criterion and the document (duration 1 s, own x 20, last key 240). The only value taken
from the player is "the picture of its last flick", the same player's picture one flick before the span, and that
must itself sit at 240 within a pixel.

## Expected at the base, and at a fix

At the base (`9f718da50f`) the first test is expected to fail at its last assertion, `the piece ends on the picture of
its last flick`, with both lines (canvas px at a 320 px canvas):

```
played to ended: the box is back at its own place, its left edge at 20 px (its own x is 20 px), where the last flick shows it at 240 px
sought to duration: the box is back at its own place, its left edge at 20 px (its own x is 20 px), where the last flick shows it at 240 px
```

Read from `element.js` at the base, not from a run: `#tick` and `#seek` clamp the time to `duration` and draw
`frame(duration)`, where the half-open placement no longer covers the box. A picture that is neither place fails with
`…: the box's left edge is at <n> px, where the last flick shows it at <m> px (its own x is <own> px)`.

The planted test is expected to pass at the base and at a fix. At a fix both pass.

## The wrong program

The design keeps a planted wrong program as wrong lines in `twins/<twin>/lines.json`, each `find` matched in the file
as the change holds it. No such line could be written blind and honestly here: the base player already is the planted
one, so the lines that would make a fixed player stop at the span again are the fix's own lines, which this job never
sees (they may be in `crates/deep-player/web/element.js` or in the Rust core behind `frame`), and a `find` on a base
line would either go stale or miss the fix. So this folder has no `twins.json`. For the fix, the merge base is the
wrong program (design: Wrong programs), and the first test is written to fail on it as above.

The planted test shows the judge fails that picture by another real route, with no file of the player changed: the
same clip in a 2 s piece, sought in the real player to exactly 1 s, the end of the half-open placement. That is the
frame a player that stops at the span draws at the end of the 1 s piece: the box back at its own place.

## Not covered

- The planted test plays the unchanged player on a second document; it does not plant a wrong player. A lines twin
  against the fix's own lines needs a redraft that may see where the fix landed, or the merge-base run stands for it.
- The planted picture is a seek, not a play to `ended`; only the 1 s piece is played to `ended`.
- Pieces that loop, placements with repeat or extend, sound, exports other than web, and any timing.
- Whether the `ended` listener's `toDataURL` reads a drawn canvas if a fix fires `ended` in a task that draws nothing:
  that reads blank and answers `BLOCKED`, not a pass.
- Role colours: the reader assumes the look's `accent` and `ground` differ by more than 40 in some channel; if not,
  the test fails naming "no box", not a pass.

## Not run

No cargo build, no export, no Chrome, no vitest and no `tsc` was run. `node scripts/repo-rules.mjs` was run once in
the uninstalled checkout: it exits 1 on `INVALID deps` and `BLOCKED` lines of the checkout (no `node_modules`, no
built binaries, no player refs), with no `FAIL` line and no line naming this folder, so it proves nothing about it.
The document's shape (film profile, `rect@1`, clip, placement) follows suites at the
base but was not checked by `deep-show`.

## Run it

Needs `../169/`, `../172/`, `../5328/` and `../5392-redraft-5656/` beside this folder, Node 24, the pinned toolchain,
`npm ci` once, and Google Chrome whose headless WebGPU canvas reads back (the Mac; `CHROME_BIN` elsewhere). The folder
runs alone (`lane.json`). The same commands at the base and at a fix:

```sh
npm ci
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --no-file-parallelism --root tests/acceptance/6220-redraft-ac1 last-flick.test.ts --testTimeout=3600000 --hookTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/6220-redraft-ac1/tsconfig.json
```
