# Blind redraft (b) of #969's criterion 7, `#969.4a3cb579`

Written blind at the base commit 64f0bcbf9c, which holds the first-draft suite `tests/acceptance/969/` and no
implementation of #969. The first draft's `ac7-taste.test.ts` is disputed; this folder is a second, independent test of
the same criterion. Nothing outside this folder was edited, and no other worktree, branch or pull request was read.

> Shown to you: screenshots of the eroded terrain with its river network, relaxed slopes and gullies, beside the same
> terrain before erosion, taken by the check run from the renderer's own output, are attached to the PR and shown to
> you in the session. Whether they look right is one taste call, recorded; without it the run stays INCONCLUSIVE,
> never PASS, and no criterion above reads a picture to judge it

## What was read

- `AGENTS.md` (Proof), issue #969 (Scope, Fields, the seven criteria, Proof).
- `node scripts/design-section.mjs --issue 969`: Asset job: modeling, simulation and render kinds (the `erode` line),
  Builder plate: terrain (`height: field | heightmap {sha256 (16-bit PNG), range: [m, m]}`).
- At the base: `tests/acceptance/969/` (its README's assumed surfaces and `helpers.ts`), `tests/acceptance/2014/helpers.ts`
  (`deep-show` build, `deep-show run`, scenes), `crates/deep-canvas-scene3d/src/{terrain.rs,frames.rs}` (the plate's
  height forms; a scene is drawn through the camera item its top-level `camera` names),
  `crates/deep-show/src/{main.rs,extended.rs}` (`eval` with `pixels`, assets by hash in the evidence store),
  `packages/jobs/asset-tools/nav/terrain.mjs` (the plug-in's reading of a plate's height expression), `scripts/taste.mjs`
  (a taste record's `maker`), `scripts/lanes-lists.mjs` (lane.json).

## What the test does

`ac7-before-after.test.ts`, one test:

1. Draws a mountain plate (256 m × 256 m at 1 m, 257 × 257 samples, a ridged massif over a tilted plain, its height an
   expression the plug-in's reader takes) under a perspective camera named by the document's top-level `camera`,
   through `deep-show run`: `deep_show`, then `eval` with `pixels: true`. The show must be presented (no error issue,
   no unknown kind) and the frame is the renderer's own PNG from the evidence store, by `snapshots[0].sha256`. It is
   written to `docs/evidence/969/969-redraft-ac7b/before.png`.
2. Runs the `erode` tool the asset-tools plug-in registers (reached as the first draft's `runTool` reaches it) on that
   plate's item with all three stages: fluvial, thermal and 60,000 seeded droplets.
3. Puts the eroded 16-bit heightmap in the evidence store and draws the same plate, camera and size again, its height
   now `{heightmap: {sha256, range}}` (the design's form, range from the receipt), the asset licensed in `assets`. The
   frame is written to `docs/evidence/969/969-redraft-ac7b/after.png`; it must differ from the frame before erosion.
4. Prints both paths and hashes, to be attached side by side to the PR and shown in the session.
5. Reads the one taste call from `TASTE.json` in this folder. No file, or a call on other pictures than this run's, is
   INCONCLUSIVE, never PASS; `looks_wrong` fails; `looks_right` on exactly these two frames passes.

No other criterion's test is touched or read for a picture; the pictures are judged only by the taste call.

## The taste call

This job writes no `TASTE.json`. After a run, record the call in `tests/acceptance/969-redraft-ac7b/TASTE.json`:

```json
{ "issue": 969, "criterion": "#969.4a3cb579", "verdict": "looks_right",
  "maker": { "person": "<who>" }, "when": "<ISO 8601 time>",
  "screenshots": { "before.png": "<sha256 the run printed>", "after.png": "<sha256 the run printed>" },
  "note": "<what was looked at>" }
```

`maker` is `{person}` or `{agent: {model, session, inputs}}`, as `scripts/taste.mjs` reads a record.

## On the base

At 64f0bcbf9c the frame before erosion is drawn (a probe and the test's own first step), and the test stops at the
erode job: the plug-in registers no `erode` kind. `BASE-FAILURE.txt` holds the run.

## Run it

```sh
npm ci --ignore-scripts
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/969-redraft-ac7b --testTimeout=3600000
```

The test builds `deep-show` with cargo (`--no-default-features --features full`, into `CARGO_TARGET_DIR` when set) and
draws on the machine's GPU, so the folder runs alone (`lane.json`).
