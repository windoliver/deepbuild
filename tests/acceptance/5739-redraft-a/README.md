# #5739 acceptance tests, redraft a

Written from issue #5739, its linked Chrome reading (`docs/evidence/687/merged-browser.json` at `aa1a7a327c`), `docs/canvas-primitives.md` ("Export: web player", "Export: playable page") and base `b15d8b1968`. It never saw an implementation.

`live-player.test.ts` builds `deep-show` (`cargo build --locked --bin deep-show`), exports `demo/every-joule/piece.json` with `node demo/build.mjs` into a temp folder, serves the bundle on 127.0.0.1 and drives it in headless Chrome with WebGPU at 1440 x 1042.

- The issue's reading: press Play once, read the canvas's `captureStream(60)` for 13.5 s, hash each picture downsampled to 144 x 95, count the changes inside the five move windows (0.2–2, 2.42–3.6, 5.1–6.17, 8.05–9.13, 10.2–11.17 s of playhead) and divide by the seconds observed inside them. It passes only above 4.31. No WebGPU, a failed capture or no change is `INVALID`; at or below 4.31 with the one-minute load above the CPU count it fails as `INCONCLUSIVE`. Its twin slows `requestAnimationFrame` to about 3 a second and must not be judged faster.
- What the change keeps: with frames slowed to about 4 a second, at five playhead times inside the moves the canvas is the document's `size` in pixels, and the probe's camera, the accessible tree and the page's text equal `base-player.json` (the `#5739 kept:` line test 3 printed at `b15d8b1968`); while playing the playhead advances 1 s a second of wall time within 10%, and a trusted key on the prediction choice adds an input entry. Its twin draws the canvas at half size and must be rejected naming the canvas.

Run it alone, with Google Chrome at its default path or `CHROME_BIN`:

```
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/5739-redraft-a --testTimeout=600000
```

Not yet run: no build grant came for `deep-show` or the workspace packages within this job's 30 minutes, so there is no `BASE-RUN.txt`, and `base-player.json` still holds no reading of the base player. Until a run at `b15d8b1968` fills its `seen` from the `#5739 kept:` line the third test prints, that test fails for a missing reading, not for a kept property.
