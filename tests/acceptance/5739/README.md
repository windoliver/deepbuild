# Acceptance tests for #5739: the exported player's live pictures during camera moves

Written blind from issue #5739, the reading file it links (`merged-browser.json` at `aa1a7a327c`), the design's "Export: web player" and the base commit `b15d8b1968`.

## Run

```sh
npm ci --prefer-offline --no-audit --no-fund
DEEP_LEASE_WAIT=60 scripts/lease cargo build --locked --bin deep-show
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/5739 --testTimeout=600000
```

It needs Google Chrome with WebGPU in headless mode. One `deep-show run` exports `demo/every-joule/piece.json` for the web and draws the app's own pictures of it at 15 times, and a small server on 127.0.0.1 serves the bundle.

## What it asks

| The issue's sentence | Test | Wrong page it rejects |
|---|---|---|
| "The five windows in the Chrome readings yielded 4.31 changed pictures per second" | above 4.31, by the issue's method: one press of Play, 13.5 s, 1440 × 1042, the canvas captured at up to 60 fps, changes between 144 × 95 hashes inside the five windows over the observed seconds inside them | frames that arrive about three times a second |
| "Keep the visible text, resolution, input behavior and camera timing intact" | the canvas holds 960 x 632 pixels while it plays; at 1, 3, 5.6, 8.6 and 10.7 s the step, title, readout and control names are the document's, the picture is nearer the app's at that time than the app's a tenth of a second either side, and the caption is nearer the app's there than at the other four times; a picture paused in a move is nearer the one a seek there shows than a tenth of a second is; the playhead keeps within 0.5 s of the wall clock; one trusted press of the slider while it plays leaves one `drop` entry of 0.02 | a canvas of half the pixels a side |

`changesInside` sums as the issue's reading file does: 20 changes over 4.6454 s gives its 4.31. A window with fewer than two pictures counts no change over its whole length, so a gap never raises the rate.

At or below 4.31 with a one-minute load above the CPU count, the reading is `INCONCLUSIVE` and fails. No picture change is `INVALID` and fails. No WebGPU adapter is `BLOCKED` and fails.

Expected values are the issue's or the document's. `probe().camera` is the viewer's own view, which the shots don't move, so the camera is judged by the pictures, against the app's on the same machine. No picture is committed. The suite doesn't judge how sharp the drawn glyphs are beyond the canvas's size and the nearest caption.

## Runs

None yet, at the base or anywhere. On 2026-12-17 the build request waited from 09:54 and the test request from 10:05 to the job's 30-minute limit at 10:22 without a grant, at one-minute loads of 64 to 234 on 18 CPUs. So neither twin has been seen to fail its judge, and no reading was taken. The typecheck passes: `node node_modules/typescript/bin/tsc -p tests/acceptance/5739/tsconfig.json`.
