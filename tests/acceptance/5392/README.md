# Acceptance tests for #5392: a heightmap plate plays in the web player

Written first, blind, from issue #5392, the docs and the base commit `5f4657f3b4`, by a job that never saw an
implementation. No other worktree, branch, pull request or stash was read. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- Issue #5392 (`gh issue view 5392`). Its criteria, with IDs by `scripts/proof-change.mjs`'s rule (the first eight hex
  digits of the SHA-256 of the trimmed text):
  - `#5392.a5601906` Set the terrain reader from the bundle's store, so a heightmap plate plays in the web player as it
    draws in the app.
  - `#5392.6c3aa6cd` Add a test that plays a bundle with a heightmap plate in the player.
- The issue links no design section. `docs/canvas-primitives.md`'s Builder plate: terrain lines and #969's As built
  note, and Export: web player; `crates/deep-player/README.md`.
- At the base, for names and shapes only: `crates/deep-player/src/{lib.rs,draw.rs,page.rs,play.rs}`,
  `crates/deep-player/web/element.js` (the canvas and its fitted rect), `crates/deep-show/src/export/web.rs` (every
  hash the document names goes into the bundle), and the suites `172/`, `169/`, `1490/`, `1042/` and `5328/`.

## The fixture

#5328's terrain plate, imported read-only from `../5328/helpers.ts`: a `plate@1` 32 × 32 m at 1 m spacing, unlit white
over a black sky, through an orthographic camera 40 m wide, 320 × 240 px. Its height is
`{heightmap: {sha256, range: [1, 7]}}`, a 16-bit greyscale PNG of four strips across x at 5, 1, 7 and 3 m, put in the
scenario's evidence store and named in the document's `assets`. Each strip's height is read back from the first lit
row of the picture in the strip's middle column, within 0.4 m (`readStrips`, `stripFailures`).

The document is presented with `deep show` and exported with `video.codec: web` through `deep-show run` (#172's
`exportOnce`), so the PNG reaches the bundle's store as the export puts every hash a document names. The bundle is
served and played in headless Chrome with WebGPU (#172's `play`). In one task of the page, the player is sought to 1.5 s
and then to 1 s. It must draw a frame on each seek: `probe().frames` goes up by two. Then its canvas is read with
`toDataURL`, the way #1042's suite reads it, and the picture is read as #5328 reads a frame.

If the canvas reads back with no pixel set, the test answers BLOCKED. That happens on the Spark, where Chrome's WebGPU runs
on SwiftShader and gives a test none of its canvas's pixels (`BASE-FAILURE.txt`). Run `plays.test.ts` where headless
Chrome reads back its WebGPU canvas, such as the Mac.

## Criteria to tests

| ID | File | Test |
|---|---|---|
| `#5392.a5601906` | `plays.test.ts` | The heightmap plate played in the web player: each strip stands at 5, 1, 7 and 3 m within 0.4 m. |
| `#5392.a5601906` | `plays.test.ts` | Planted twin: a flat 3 m plate played the same way reads 3 m on every strip and fails the heightmap's heights on strips 0, 1 and 2, so the reading tells a drawn heightmap from a flat one. A refused scene draws the look's ground or nothing, which fails every strip. |
| `#5392.6c3aa6cd` | `own-test.test.ts` | `cargo test --locked -p deep-player heightmap` exits 0, runs at least one test, and none fails. |
| `#5392.6c3aa6cd` | `own-test.test.ts` | Planted twin: a filter no test matches runs no test and the judge fails it. |

## Assumed surfaces

1. Criterion `#5392.6c3aa6cd`: the implementer's added test is a Rust test in crate `deep-player` whose name contains
   `heightmap`, so `cargo test --locked -p deep-player heightmap` runs it natively.
2. The web export bundles the player module the checkout lays from `refs/player/full` (#4076); a fix in the player
   reaches the bundle only through a new module on that ref and `web/dist/sets.json`.
3. The player's canvas is the one `canvas` inside `<deep-player>`, at the document's size, drawn fitted into its box.

## Run it

Needs Node 24, the pinned toolchain, `npm ci` once, Google Chrome with WebGPU, and on the Spark
`CHROME_BIN=/usr/bin/google-chrome DISPLAY=:10 DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus` with
`/var/tmp/prq/lplay/bindgen/bin` first on PATH.

```sh
npm ci
for f in own-test plays; do
  CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
    node node_modules/vitest/vitest.mjs run --no-file-parallelism --root tests/acceptance/5392 $f.test.ts --testTimeout=3600000 --hookTimeout=3600000
done
node node_modules/typescript/bin/tsc -p tests/acceptance/5392/tsconfig.json
rm -rf tests/acceptance/5392/node_modules
```

`plays.test.ts` builds `deep-show` (`--no-default-features --features full`) once in `beforeAll`, as #169's helpers
build it; `own-test.test.ts` runs cargo's tests of `deep-player`. The folder runs alone (`lane.json`).
`BASE-FAILURE.txt` has the run at the base.
