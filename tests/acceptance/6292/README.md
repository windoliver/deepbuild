# Acceptance tests for #6292: a final that shows a plain sky, or the look's ground, against final.match

Written blind, before any implementation, from issue #6292 (its two acceptance criteria), the design sections `Export:
path-traced finals` and `Sky sky@1` of `docs/canvas-primitives.md`, ADR 0112 on path-traced finals and the base commit
`0f880034dd` ("Merge pull request #6325 …"). No other branch, worktree or pull request was read. The implementer never
edits these files; a dispute goes to this job's blind redraft (AGENTS.md, Proof).

## Criteria

| AC | ID | File | Tests | Planted twin |
| --- | --- | --- | --- | --- |
| 1 | `#6292.91a6acf7` | `ac1-plain-sky.test.ts` | the final's sky within 2 code values of the real-time frame's on 99% of its pixels, the ground at the light its ambient colors give, and final.match passing | `final_sky_shows_ambient` |
| 2 | `#6292.3936acd3` | `ac2-plain-ground.test.ts` | the final of a sign on the look's plain ground, with no sky, passes final.match | `final_light_1ev_bright` |

`twins.json` maps each criterion's ID to its planted program. The IDs are the first eight hex digits of the SHA-256 of the
criterion's text, as `scripts/proof-change.mjs` computes them.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/6292 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/6292/tsconfig.json
```

Each file builds `deep-gpu` with the test seam (`cargo build --locked -p deep-gpu-layer --bin deep-gpu --features
test-seam`) through `scripts/lease`. A build with no grant reads `INCONCLUSIVE:`. Off macOS, or on a Mac whose adapter
grants no `ray_query`, every test reads `BLOCKED:`. Nothing missing or unrun passes. `lane.json` runs the folder alone,
since it shares the GPU.

## Assumed surfaces

Everything is asked for through the base's `deep-gpu run`: a `view3d` call with `class: "export"`, and for a final
`export: {frames: "path_traced", path: {samples}, match: {iou: 0.99, exposure: 0.33}}`. The issue leaves three things open:

1. **The planted tracer of criterion 1** is `deep-gpu run --planted final_sky_shows_ambient`: the camera's own ray sees
   `ambient_top` and `ambient_low` where the scene ends, as the base's does, and nothing else differs. The base doesn't
   know the name.
2. **"Fails and names the sky"** is read as final.match's own failure, since the design says a failure names the frame, the
   item and the numbers: the refusal's `issues` hold a `{check: "final.match", frame, item, iou, ev}` whose `item` is the
   `sky@1` item's ID, here `evening_sky`, and whose `ev` is below −0.33. Other items may be listed beside it.
3. **A looser limit gives the picture.** With `match.exposure: 16` the planted final's frame is given, so the reading of
   the sky's pixels is seen to catch it too.

`final_light_1ev_bright` exists at the base.

## Fixtures

Both use one look, in `helpers.ts`: ground `#d9dde3`, no tone map, an exposure of scale 0.5, so a sky or a ground taken
without the exposure reads wrong.

- **The evening field (AC1), 160 × 240, 256 samples:** a matte ground of 0.5 under a sky from `low` [0.5, 0.9, 0.7] to
  `top` [0.9, 0.5, 0.2], with `ambient_top` and `ambient_low` both [0.1, 0.2, 0.4]. By the camera's geometry the field's
  far edge falls near row 170, so one row of mixed edge pixels is 0.6% of the sky.
- **The sign (AC2), 160 × 120, 64 samples:** a matte box face of 120 × 96 pixels, 60% of the frame, lit by one sun,
  square to an orthographic camera, with its edges on pixel edges. No sky.

## Readings

- **The sky:** the pixels the final's object-ID pass gives no item (or the sky's own ID). At most 1% of them may differ
  from the real-time frame's PNG by more than 2 in a channel.
- **The ground's light:** the mean of the final's `linear` over the field, at least 2 rows below its edge, within 1% of
  0.5 × the ambient color in each channel. A flat matte surface under light of one radiance from every side returns its
  albedo times that radiance, so the value needs no reading of the base; the 1% is ours, for the tracer's noise.
- **1 EV too bright:** final.match's number is the frame's mean log luminance, so a sign over 60% of the frame reads about
  0.6 EV, and 1 EV if only the items' pixels are compared. Both are over the limit; the test takes over 0.33, up to 1.1.

## At the base

**No test of this suite has run, at the base or anywhere.** The Mac gave no build grant in 20 minutes and no test grant in
18, inside this job's 30, so `deep-gpu` was never built and no fixture has been drawn. `BASE-FAILURE.txt` holds the
commands and what they printed. That is INCONCLUSIVE, not a pass.

What did run: `npm ci`; the type check, exit 0; `scripts/alone-lint.mjs` and `scripts/repo-rules.mjs`, with no finding in
this folder; and, in plain Node on made-up frames, the functions that judge AC1. They find nothing wrong with equal
frames, or with a sky 2 code values off beside one row of mixed edge pixels; they name `evening_sky` when it is 3 values
off or two rows are, and `field` when the ground takes the shown sky's light.

What the base's source says each test would meet, read and not observed:

- **AC1:** `sky_radiance` in `path.wgsl` reads the ambient colors for the camera's ray too, so the final's sky is darker
  than the real-time one, and final.match refuses it with `ev` near −2. The test fails there, on a refusal in place of a
  frame.
- **AC1's twin:** the base doesn't know `final_sky_shows_ambient`, so the run is expected to fail on the name.
- **AC2:** the traced color is 0 on the ground, which the real-time `linear` holds, so final.match refuses the final with
  `ev` near −4.
- **AC2's twin:** refused at the base as well, but as darker, near −3.4, so the test fails for want of a positive `ev`.

A first run also settles these assumptions about the base: that both documents draw; that both passes agree on each item's
silhouette, 0.99 or better, at these sizes; and that the traced `linear` is scene light before the exposure.
