# Acceptance tests for #5328: heightmap plates draw in the GPU layer

Written first, blind, from issue #5328, issue #969 (the heightmap plate's shape) and the base commit ded4ab3592, by a
job that never saw an implementation; none existed, and no other worktree, branch, pull request or stash was read. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- Issue #5328 and issue #969. #5328 has no `### Acceptance criteria` section, so `scripts/proof-change.mjs` reads no
  criteria from it; its two bullets are taken as the criteria, with IDs by that script's rule (the first eight hex
  digits of the SHA-256 of the text, trimmed, white space collapsed):
  - `#5328.9036921a` Set the terrain reader wherever the effects-source reader is set from the same assets, so an
    `erode` job's heightmap draws in the app as it does in `deep-show`.
  - `#5328.dd69aeaa` Add a test that draws a heightmap plate through that path.
- `node scripts/design-section.mjs --issue 969` answers BLOCKED (#969 is closed); the Builder plate: terrain lines and
  #969's As built note in `docs/canvas-primitives.md` were read instead.
- At the base, for names and shapes only: `crates/deep-gpu-layer/src/{calls.rs,effects/authored.rs,view3d_args.rs,
  live.rs,live/canonical.rs,view3d_reply.rs}`, `crates/deep-canvas-scene3d/src/{terrain.rs,builders.rs,build.rs}`,
  `crates/deep-show/src/query.rs`, and the suites `4681`, `1729`, `2014`, `2017-redraft-ac2` and `969`.

## Run it

```sh
npm ci
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5328 --no-file-parallelism --testTimeout=7200000
node node_modules/typescript/bin/tsc -p tests/acceptance/5328/tsconfig.json
```

`heightmap-draws.test.ts` builds `deep-gpu` with `cargo build --locked --bin deep-gpu` into this checkout's `target/`
and drives `deep-gpu run`; `own-test.test.ts` runs `cargo test --locked -p deep-gpu-layer heightmap`. Both draw on
the Metal device (off macOS they fail INCONCLUSIVE). The folder runs alone (`lane.json`).

## The fixture

A terrain `plate@1` 32 × 32 m at 1 m spacing (33 × 33 samples), unlit white over a black sky, seen through an
orthographic camera 40 m wide (8 px a metre, 320 × 240 px) from `[0, 54, 50]` toward `[0, 4, 0]`, 45° down. Its height
is `{heightmap: {sha256, range: [1, 7]}}`, a 16-bit greyscale PNG made by the test and named by its hash in the call's
`assets` (`{sha256: path}`) and in the document's `assets`. The map is four strips across x, constant along z: sample
columns 0–7, 8–15, 16–23 and 24–32 hold 5, 1, 7 and 3 m (codes 43,690, 0, 65,535 and 21,845).

Through this camera a point's height above the screen centre is (y − 4 − z) ÷ √2 m, so each strip's top edge in the
picture is its far edge, z = −16 m, at (h + 12) ÷ √2 m. The tests read the first lit row (red ≥ 128) in the pixel
column at each strip's middle (x = −12.5, −4.5, 3.5 and 12 m), turn it back into a height and hold it to the strip's
height within 0.4 m (two pixels at 45°).

- view3d: one frame, `targets: ['final']`, the session document read from `doc`.
- live: one session of the agent's payload, three frames captured; the last drawn frame is read.
- Planted twin: the same view3d call on a flat plate (`height: 3`) reads 3 m on every strip and fails strips 0, 1 and
  2 against the heightmap's heights; the heightmap plate with empty `assets` is refused or fails every strip. Both run
  at the base too, so they show the reading tells a drawn heightmap from a flat or missing one.

## Assumed surfaces

1. A refusal of the plate's height names `params/terrain/height` (terrain.rs's fault), in the view3d reply's own
   refusal or `issues`, or in the live session's `issues` or a revision's.
2. Criterion `#5328.dd69aeaa`: the added test's name contains `heightmap`, so `cargo test -p deep-gpu-layer heightmap`
   runs it; it must run at least one test and every one must pass.
