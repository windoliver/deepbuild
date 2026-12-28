# #5739 acceptance tests, redraft b: the live exported player of Every Joule

Written blind from issue #5739, its linked Chrome reading (`docs/evidence/687/merged-browser.json` at `aa1a7a327c`),
`docs/canvas-primitives.md` ("Export: web player", "Export: playable page") and base `b15d8b1968`.

`live-player.test.ts` builds the checkout's `deep-show` (`cargo build --locked --bin deep-show`), checks that
`demo/every-joule/piece.json` is the reading's `document` (SHA-256 `f7948cac…25ff`), exports it with `video.codec: web`
and opens the bundle in headless Chrome with WebGPU at a 1440 x 1042 viewport.

- (A) After one trusted press of Play, it reads the player's canvas through its own `captureStream(60)` for 13.5 s,
  hashes each frame downsampled to 144 x 95 with the playhead read as it arrives, and counts picture changes inside the reading's
  five move windows (0.2-2, 2.42-3.6, 5.1-6.17, 8.05-9.13 and 10.2-11.17 s of playhead), divided by the wall seconds between the first and last picture
  observed in each. It passes only above the issue's 4.31. No WebGPU, a failed capture, no change, or an observation
  that ends before the last move is INVALID; at or below 4.31 with the one-minute load above the CPU count it is
  INCONCLUSIVE. It prints the reading and the load. Its twin holds the page's animation frames to about 3 a second and
  must be judged FAIL or INCONCLUSIVE.
- (B) At five playhead times inside the moves (1.1, 3, 5.6, 8.6 and 10.7 s, each a seek while paused) the canvas must
  be the document's 960 x 632 pixels (the base player sizes it so), the page's visible text must hold the card's title,
  hint and its `Book · Height … J · Motion … J · Heat … J` readout, the accessible tree must hold a `data-deep-id` node
  for each of the document's controls labelled with its label, and `probe().camera` must equal, within 1e-6, the pose
  of the document's camera item `cam` (its target and orbit), which is what the base player reports at every time.
  After a trusted press of Play, the playhead must advance one second per wall second within 5%, and a trusted click on the book at the piece's pixel (456, 278)
  once the playhead passes 2.1 s (still between the first two moves) must record exactly one entry, `t_grav`, as the
  issue's reading records for that click. Its twin halves every canvas's size and must be rejected, naming the canvas.

Run it alone, after `npm ci`, `scripts/lease npm run build --workspaces` and `scripts/lease cargo build --locked --bin
deep-show` (its `beforeAll` builds deep-show again with your own cargo settings, so it finds it built):

```
node scripts/throttle.mjs test --wait 240 -- npx vitest run tests/acceptance/5739-redraft-b --testTimeout=600000
```

`CHROME_BIN` names another Chrome. `BASE-RUN.txt` is the run at the base: all four pass. The live reading was 19.72
changed pictures per second at a one-minute load of 10.8 on 18 CPUs; the slowed twin read 2.76 (FAIL); the player kept
its 960 x 632 canvas, a pace of 0.993 and the one `t_grav` entry; the half-size twin was rejected on its canvas.
