# Blind redraft of #969 criterion 7 (a): the eroded terrain beside the same terrain before erosion

Criterion `#969.4a3cb579`, verbatim:

> Shown to you: screenshots of the eroded terrain with its river network, relaxed slopes and gullies, beside the same
> terrain before erosion, taken by the check run from the renderer's own output, are attached to the PR and shown to
> you in the session. Whether they look right is one taste call, recorded; without it the run stays INCONCLUSIVE, never
> PASS, and no criterion above reads a picture to judge it

Written blind at the base commit 64f0bcbf9c, which holds the first draft in `tests/acceptance/969/` and no erode job.
The first draft's `ac7-taste.test.ts` is disputed; this folder doesn't edit it.

## What was read

- `AGENTS.md` (Proof); issue #969 (Scope, Fields, the seven criteria, Proof).
- `node scripts/design-section.mjs --issue 969`: Asset job: modeling, simulation and render kinds (the `erode` line);
  Builder plate: terrain (`height: field | heightmap {sha256 (16-bit PNG), range: [m, m]}`).
- At the base: `tests/acceptance/969/{README.md,helpers.ts,ac7-taste.test.ts,BASE-FAILURE.txt}`,
  `tests/acceptance/2014/helpers.ts` (`useShow`, `run`, `scenarioOf`, `scene`), the camera and sky items of
  `tests/acceptance/1051/helpers.ts`, `crates/deep-canvas-scene3d/src/scene.rs` (a 3D frame reads the camera item the
  document's top-level `camera` names, and is refused `ref_unresolved` at `camera` without it),
  `crates/deep-canvas-scene3d/src/terrain.rs` and `builders.rs` (a plate's `height` at the base: a number, an expression
  over `position`, `{wave}` or `{noise}`; no `heightmap` form yet), `crates/deep-show/src/{main.rs,frames.rs,extended.rs}`
  (`eval` with `pixels`, `snapshots[0].sha256`, `assets` by `sha256`), `scripts/taste.mjs` (a record's `maker`).

## What the test does

`taste.test.ts`, one test, on real components only: `deep-show` built by cargo, the asset-tools plug-in's erode tool,
and the renderer's own frames.

1. Draws a 257 × 257 terrain plate (256 m at 1 m, the first draft's `RIDGES` field) through `deep-show run`: a scene3d
   document whose top-level `camera` names a `camera@1` item, lit by a sky and a sun, and `eval` with `pixels: true`. The
   frame is `snapshots[0].sha256` in the scenario's evidence store; it is written to
   `docs/evidence/969/969-redraft-ac7a/before.png`.
2. Runs the erode job through the first draft's helper (`erode` in `tests/acceptance/969/helpers.ts`: the asset-tools
   plug-in registers the kind `erode` and one tool, run by Node), all three stages, seed 969, on the same plate.
3. Puts the job's `height` output (the 16-bit heightmap) in the evidence store and draws the same plate, camera and light
   with `height: {heightmap: {sha256, range}}`, the range the receipt gives, the PNG named in the document's `assets`;
   that frame is `after.png`.
4. Requires the two frames to differ, prints both hashes, then reads the call from
   `tests/acceptance/969-redraft-ac7a/TASTE.json`. No file: INCONCLUSIVE, never PASS. A call on other frames than this
   run's: INCONCLUSIVE. A call that says `looks_wrong`: FAIL. `looks_right` on exactly this run's frames: PASS.

The record, which this job doesn't write:

```json
{ "issue": 969, "criterion": "#969.4a3cb579", "verdict": "looks_right" | "looks_wrong",
  "maker": {"person": "..."} | {"agent": {"model": "...", "session": "..."}},
  "screenshots": {"before.png": "<sha256>", "after.png": "<sha256>"}, "note": "..." }
```

`maker` is the form `scripts/taste.mjs` reads. No other criterion's test reads these frames.

## What the base does

The before frame is drawn and written (a probe of the same document, in `BASE-FAILURE.txt`, shows a real lit picture of the ridges, not a blank). The test then
stops at the erode job: the asset-tools plug-in registers no kind `erode`. See `BASE-FAILURE.txt`.

## How it runs

```sh
npm ci --ignore-scripts
PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/969-redraft-ac7a --testTimeout=3600000
```

`CARGO_TARGET_DIR`, when set, is where the build lands. The folder runs alone (`lane.json`): it builds deep-show,
draws on the GPU and writes `docs/evidence/969/969-redraft-ac7a/`. Every process is the helpers' own; nothing leaves
127.0.0.1; no model is called.
