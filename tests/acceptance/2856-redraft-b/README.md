# Blind redraft of #2856's first criterion

| ID | Criterion | File |
| --- | --- | --- |
| `#2856.4a55999e` (AC1) | A throw from the core's frame call at step 300 stops the play, with one `stopped` notice | `stopped.test.ts` |

## What I read

Issue #2856's text; the design sections Export: web player, Seam and backend, and Dogfooding; `AGENTS.md`,
`GLOSSARY.md` and ADR 0001. At the base (main at `82944da9d0`): `crates/deep-player/web/element.js`, `frame`, `draw` and
`probe` in `crates/deep-player/src/page.rs` and `play.rs`, `crates/deep-show/src/export.rs`, the index page and the
planted elements in `crates/deep-show/src/export/web.rs`, and `scripts/wait-ratchet.mjs`. For the world, the helpers of
#172 and #169; for form, `322-redraft-a`, `5739-redraft-b` and lines a search printed of other suites that drive a page.

This job's session showed it the titles of recent commits and an index of notes about other issues before it started.
None names #2856, and nothing here uses them.

## The world

`tests/acceptance/172/helpers.ts`, imported and unchanged: `deep-show` built from the checkout, the lab with its
600-step track exported by `deep-show run` with `video.codec: web`, the bundle served over HTTP, and headless Chrome with
WebGPU.

Once the player is ready, one script in the page:

- wraps `requestAnimationFrame` and counts each call;
- replaces `Player.prototype.frame` of the module `deep-player-glue`, which the index page's import map names and
  `element.js` calls. Below 5 s the call goes through. From 5 s on the core is taken to step 300 and the call throws
  `the shim refuses this frame`, so a display frame that skips steps still throws with the core at step 300. The message
  holds no digit, so only the player can name the step;
- calls `play()` from the start.

A world that isn't set up is `BLOCKED:`. That covers an export or a player that isn't ready, a shim that never threw in
120 s or threw at another step, and a counter that saw no callback while the piece played.

## What each test drives and reads

| Test | Drives | Reads |
| --- | --- | --- |
| The untouched export | `play()` into the shim | In the display frame after the throw: `paused` is true, and the page shows one `[data-deep-notice="stopped"]` holding 300 and the shim's message. From then on, for 5 s: 0 calls of `requestAnimationFrame`. At the end: no `ended`, and `probe()`'s `stopped` holds 300 |
| The planted player | The same, on the export with `planted: web_plays_on_failure` | The same judgement, which has to fail naming step 300 |

## The wrong program

`web_plays_on_failure`, the product's own plant, catches the failure and plays on. The judgement fails on it with:

```
the player planted web_plays_on_failure, its core's frame call thrown at step 300: paused by the next display frame: expected false to be true
```

The test requires `step 300: paused by the next display frame` in it. The run doesn't print the message, so the rest is
worked out from the judgement's own text and the matcher; `BASE-RUN.txt` has the readings behind it: `paused` false, no `stopped` notice, another callback asked for,
`probe()`'s `stopped` null.

By the issue's account, nothing in the program before #2856's work catches the throw, so `paused` stays false and the
criterion's test would fail on the same line. This job did not run that program.

## Readings I chose

- "By the next display frame" is the first animation callback the browser runs after the throw, asked for by the shim
  through the browser's own function, so it isn't counted.
- "In the 5 s after" starts at that display frame. The first callback the page asks for ends the watch early, since the
  verdict is then known.
- "Shows" is an element marked `data-deep-notice` with its kind as the value (the mark #172's README names) that
  `checkVisibility()` says is drawn.
- "Naming step 300" is the number 300 in the notice's text, and in `probe()`'s `stopped` written as JSON. The issue
  gives neither a wording nor a shape.
- `ended` is read once, at the end of the watch, which covers the display frame before it.
- That the canvas keeps its last frame is in the issue's scope and not in this criterion, so nothing here reads it.

## How to run

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/2856-redraft-b/tsconfig.json
node scripts/throttle.mjs test --wait 240 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2856-redraft-b --no-file-parallelism --testTimeout=1800000 --hookTimeout=1800000 --silent=false
```

`BASE-RUN.txt` holds the last result on the base.
