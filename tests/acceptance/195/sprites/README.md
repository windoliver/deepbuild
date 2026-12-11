# #195 acceptance tests, part S: sprites, checks and the drawing job

Blind acceptance tests for windoliver/deepbuild#195 ("pixel@1: tiles and sprites drawn on a grid in a small palette,
packed into an atlas, with checks that keep them pixel art"), part S of three (J: the atlas and transition jobs, S:
sprites, checks and the drawing job, T: text and pictures). Written at base `fe5c2e690b` from the issue, the design and
the base commit alone; no implementation of #195 was seen.

## What was read

- The issue's body (`gh issue view 195`) and `node scripts/design-section.mjs --issue 195`: Scenes, physics and the
  canvas core; Pack: pixel@1 drawing on a grid; Asset job: pixel kinds; Check input: pixel kinds; Generation job;
  Mark set: atlas tiles.
- `AGENTS.md` (Proof) and the owner's surface brief for this job.
- For surfaces only, at the base: `tests/acceptance/969/` (registering `packages/jobs/asset-tools/index.ts` through a
  Proxy `deep`, spawning a tool from its `run.dir`), `tests/acceptance/125/jobs/helpers.ts` (`openWorld`, the loopback
  provider, `rule: false`, `job`, `stored`, `deep`), `tests/acceptance/125/checks/` (check functions called directly),
  `tests/acceptance/3569/helpers.ts` (installing asset-tools in a real hub), `tests/acceptance/161/helpers.ts` (its
  RGBA PNG encoder and decoder, imported), `packages/jobs/meshgen/` (the drawing kind's `frame.<i>` outputs and the
  provider's `frame_<i>` files), `packages/hub/src/jobs.ts` (a failed output check answers `{status: 'failed', check,
  reason}` and keeps nothing; the `job.paid` ask is an `authority` ask) and `packages/extension-host/src/job-kinds.ts`
  (a qualification fixture's params and inputs, through the public entry's `paramsOf`, `fixtureInputs`,
  `encodedInputs`).

## Criteria to tests

IDs are `#195.` plus the first 8 hex of SHA-256 of each checkbox's text, as the brief gives them.

| AC | ID | Test (file: title) | Planted twin |
|---|---|---|---|
| AC1 | `#195.536be21b` | `ac1-drawing.test.ts`: `AC1 #195.536be21b a drawing with pixel {cell: 16, palette: 16 fixture colors} answers frames of palette colors with alpha 0 or 255 where the provider's third frame has anti-aliased edges, which fail pixel.grid with pixel.soft_alpha at its first soft pixel and are never kept` | `AC1 #195.536be21b planted drawing_unsnapped answers the provider's frames as delivered, and the run fails pixel.grid with pixel.soft_alpha naming the third frame and its first soft pixel, keeping no frame` |
| AC4 | `#195.07f1a349` | `ac4-frames.test.ts`: `AC4 #195.07f1a349 the 4-frame walk passes sprite.frames and pixel.grid, and the same walk whose third frame drops 3 px fails sprite.frames with sprite.drift naming frame 3` | twin fixtures: the walk whose third frame drops 3 px (same test), and `AC4 #195.07f1a349 the walk whose fourth frame's shirt is a color outside the palette fails pixel.grid with pixel.off_palette naming frame 4 and its first pixel off` |
| AC5 | `#195.0fb61206` | `ac5-procedural.test.ts`: `AC5 #195.0fb61206 sprite.procedural with seed 195 gives the same bytes twice, matches its determinism fixture seed-195, and its 4-frame strip passes pixel.grid in dawn16`; `AC5 #195.0fb61206 on a hub with no standing rule sprite.procedural is done with no ask and no provider call, while the drawing job for the same sprite is held on a spend ask` | `AC5 #195.0fb61206 planted procedural_reads_clock gives two different results for seed 195 and fails its determinism fixture seed-195` |
| AC7 | `#195.b7455caa` | `ac7-loop.test.ts`: `AC7 #195.b7455caa sprite.frames with loop passes the 6-frame walk whose change from frame 6 to frame 1 equals the median change between neighbours` | twin fixtures: `AC7 #195.b7455caa planted walk-wrap-snaps, ... fails sprite.frames naming the wrap`; `AC7 #195.b7455caa planted walk-half-cycle, ... fails sprite.frames naming the half cycle` |

`twins.json` maps each ID to its planted switch (`drawing_unsnapped` through `DEEP_HUB_PLANT`, as #125's `gen-*`
plants are; `procedural_reads_clock` through `DEEP_195_PLANT`) or its twin fixtures, which the test files build.

## What each test holds

- **AC1** (real hub): `openWorld` from 125 starts a hub with meshgen and a standing rule, then `deep install
  packages/jobs/asset-tools` installs asset-tools beside it. The loopback provider delivers four 32 × 32 frames of a
  green disc in `#4f9a4a`, a color of the 16-color fixture palette: frames 1, 2 and 4 hard-edged in that color, frame
  3 (`frame_2`, `frame.2`) supersampled 4 × 4 with partial alpha at its edge and every third interior pixel shifted
  to (77, 157, 72), off the palette. Its first soft pixel, reading row by row, is (12, 5), before any pixel off the
  palette. `gridHolds` on the recorded frames must return a `pixel.soft_alpha` line naming `frame.2` (or `frame 3`)
  and `(12, 5)`. The drawing `{prompt, frames: 4, size: [32, 32], pixel: {cell: 16, palette: [16 colors]}}` must be
  done, with every stored `frame.<i>` 32 × 32, every alpha 0 or 255 and every opaque pixel a palette color, and the
  delivered frame 3's hash absent from the evidence store. Under `drawing_unsnapped` the same run must not be done,
  must fail at `check: 'pixel.grid'` with a reason naming `pixel.soft_alpha`, the frame and `(12, 5)`, and keep none
  of the delivered frames.
- **AC4** (functions): a 16 px walker (head, shirt, boots in an 8-color fixture palette) whose boots alternate, its
  box (5, 2, 10, 12) the same in every frame. It must pass `framesHold` (drift 1) and `gridHolds` (cell 16). Frame 3
  dropped 3 px must fail with a `sprite.drift` line naming `frame 3` and no line naming frame 1 or 2 (frame 4 may be
  named: it rises 3 px back). Frame 4's shirt in `#3a4467`, one step off the palette's `#3a4466`, must fail
  `gridHolds` with a `pixel.off_palette` line naming the asset `walk`, `frame 4` and its first off pixel `(5, 5)`, and
  no line naming frames 1 to 3.
- **AC5**: the tool `deep-sprite@1.0.0`, found by registering `packages/jobs/asset-tools/index.ts`, is run from its
  folder with `{kind: creature, cell: 16, palette: dawn16, frames: 4, seed: 195}` twice; both runs must give one
  SHA-256, a 64 × 16 strip with opaque pixels in every frame that `gridHolds(…, 'dawn16', 16)` passes, and the
  kind's qualification fixture `seed-195`, run as the hub runs it, must give its expected bytes. On a hub with no
  standing rule (125's `openWorld({rule: false})` plus asset-tools), `deep_job` runs `sprite.procedural` to `done`
  with no `ask.created` and no request to the provider, and then the drawing for the same sprite (`frames: 4, size:
  [16, 16], pixel: {cell: 16, palette: dawn16}`) is `held` on an ask whose event is an `authority` ask, with still no
  request to the provider. Under `procedural_reads_clock` two runs give different bytes and `seed-195` differs.
- **AC7** (functions, `{loop: true}`): a 16 px stepper (body (2, 2) to (13, 9), a 4 × 4 boot under it) whose boot
  sits at x offsets 0, 1, 2, 3, 2, 1: every neighbour change is 8 positions, the median 8, the wrap 8, and frames 4
  to 6 differ from 1 to 3 by 24, 8, 8 positions, over the noise floor 2; it must pass. `walk-wrap-snaps` (offsets 0
  to 5) keeps the neighbour changes at 8 and snaps back at 32, four times the median; it must fail with a
  `sprite.drift` line matching `wrap` and none matching `half cycle`. `walk-half-cycle` (offsets 0, 1, 2, 0, 1, 2,
  frame 5 with one body pixel in `#c9d4dd`) has changes 8, 8, 16, 9, 9 (median 9, floor 2), frames 4 to 6 within 0,
  1, 0 of frames 1 to 3, and a wrap of 16 inside [4.5, 18]; it must fail with a line matching `half cycle` and none
  matching `wrap`. Every box stays (2, 2, 13, 13), so drift never fires.

## Run them

```
npm ci
npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/195/sprites --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

`ac4-frames.test.ts` and `ac7-loop.test.ts` need only `packages/jobs/asset-tools/check/pixel.mjs`; the first and last
tests of `ac5-procedural.test.ts` need only the asset-tools plug-in's code. `ac1-drawing.test.ts` and the hub test of
AC5 need `packages/cli/dist/main.js` (built by `npm run build --workspaces`) and start real hubs; without the CLI
they read BLOCKED, never PASS. No test here draws, so none needs the Metal device.

`tsconfig.json` turns off `noUnusedLocals` and `noUnusedParameters`: at the base, `tests/acceptance/125/jobs/gltf.ts`
(`u32`) and `helpers.ts` (`stage`), which this suite imports, fail them, and so does 125's own suite. This folder's
files pass both when checked with them on.

## Surfaces this suite invented beyond the brief (mine)

- The drawing kind with `pixel` keeps meshgen's output names `frame.0` … `frame.<n-1>` and the provider's files
  `frame_<i>` *(mine)*; a `pixel.grid` line names the frame as its output name `frame.2` or as `frame 3`, counting
  from 1 *(chosen)*.
- A failed run's reply carries `check: 'pixel.grid'` and the check's messages in `reason`, as the base hub answers a
  failed output check; nothing is in the evidence store under a delivered frame's hash.
- The fixture `seed-195`'s `expect.sprite` is text (compared as UTF-8, as the base hub compares) or `{base64}`, the
  form fixture inputs already take *(chosen)*; it is run with the kind's schema defaults (`paramsOf`) and
  `fixtureInputs`, as the hub's qualification runs it, and must name `sprite`.
- The tool reads `{params, inputs: {}}` and is run with `DEEP_TARGET_TRIPLE` set, as 969 runs its tool.
- asset-tools is installed after meshgen in the same hub *(chosen)*.
- The spend ask is told by `data.kind === 'authority'` on its `ask.created` event, the base `job.paid` ask's shape.
- `framesHold` names the wrap with the word `wrap` and the half cycle with `half cycle` *(chosen)*.

## Readings where the issue leaves a choice

- "naming the frame" for a drawing (AC1): the output name or the 1-based number, either *(chosen)*.
- "fails its determinism fixture" (AC5): the planted tool's bytes for `seed-195`'s params differ from the bytes the
  fixture expects; the unplanted tool's match them *(chosen)*. The hub runs no plant at install (its sandbox passes
  only `PATH`, `HOME` and `DEEP_TARGET_TRIPLE`), so the fixture is run here.
- "a walk whose last frame snaps back to frame 1" (AC7): a walk that moves on every frame and jumps back to frame 1 at
  the wrap, four times the median change *(chosen)*.
- "a recorded model result at the source boundary" (AC1): the frames the loopback provider delivers, which the
  snapping tool never keeps *(chosen)*.
