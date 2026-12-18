# #5739 acceptance tests, redraft b: the live exported player of Every Joule

Written blind from issue #5739, its linked Chrome reading (`docs/evidence/687/merged-browser.json` at `aa1a7a327c`),
`docs/canvas-primitives.md` ("Export: web player", "Export: playable page") and base `b15d8b1968`.

`live-player.test.ts` builds the checkout's `deep-show` (`cargo build --locked --bin deep-show`), checks that
`demo/every-joule/piece.json` is the reading's `document` (SHA-256 `f7948cac…25ff`), exports it with `video.codec: web`
and opens the bundle in headless Chrome with WebGPU at a 1440 x 1042 viewport.

- (A) After one trusted press of Play, it captures the player's canvas at up to 60 fps for 13.5 s, hashes each capture
  downsampled to 144 x 95, and counts picture changes inside the reading's five move windows (0.2-2, 2.42-3.6,
  5.1-6.17, 8.05-9.13 and 10.2-11.17 s of playhead), divided by the wall seconds between the first and last picture
  observed in each. It passes only above the issue's 4.31. No WebGPU, a failed capture, no change, or an observation
  that ends before the last move is INVALID; at or below 4.31 with the one-minute load above the CPU count it is
  INCONCLUSIVE. It prints the reading and the load. Its twin holds the page's animation frames to about 3 a second and
  must be judged FAIL or INCONCLUSIVE.
- (B) At five playhead times inside the moves (1.1, 3, 5.6, 8.6 and 10.7 s, each a seek while paused) the canvas must
  be the document's 960 x 632 pixels (the base player sizes it so), the page's visible text must hold the card's title,
  hint and its `Book · Height … J · Motion … J · Heat … J` readout, the accessible tree must hold a `data-deep-id` node
  for each of the document's controls labelled with its label, and `probe().camera` must equal, within 1e-6, the
  camera `cam` the app's own `eval` (`film: true`) gives at that time. After a trusted press of Play, the playhead
  must advance one second per wall second within 5%, and a trusted click on the book at the piece's pixel (456, 278)
  once the playhead passes 2.1 s (still between the first two moves) must record exactly one entry, `t_grav`, as the
  issue's reading records for that click. Its twin halves every canvas's size and must be rejected, naming the canvas.

Run it alone, after `npm ci` and `npm run build --workspaces`:

```
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/5739-redraft-b --testTimeout=600000
```

`CHROME_BIN` names another Chrome. `BASE-RUN.txt` records the base: built, but never run, since no test grant came in
two 60-minute waits, so nothing here is proven at the base yet.
