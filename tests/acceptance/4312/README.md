# Acceptance tests for #4312: a no-shot 2D document's png_seq export draws through its camera

Written blind from issue #4312 ("Canonical 2D still ignores a camera@1 pan in a document with no shots"), the design
and the base commit `51a747be4` ("Merge pull request #4693"), by a job that never saw an implementation. No other
worktree, branch, PR, stash or plan was read. The implementing agent doesn't edit these files (AGENTS.md, Proof).

**Not run.** The deep-show build didn't finish within 30 minutes on a loaded machine, so it was stopped and no test ran.
`BASE-FAILURE.txt` gives, per test, the first assertion it meets at the base, read from the base's code. The type
check passes and `vitest list` collects the 2 tests.

The issue has no checkbox criteria, so the tests carry no criterion ID. The one criterion they prove is: a png_seq frame
of a no-shot 2D document draws its items through its orthographic camera at that time.

## What was read

- The issue's text. It links no design section (`node scripts/design-section.mjs --issue 4312`).
- `docs/canvas-primitives.md`: Camera `camera@1` (the core evaluates the camera, so a 2D build keeps a film's pans),
  Shot, and the document envelope's note that a camera's view width applies to the frame at `size`.
- The orthographic 2D mapping: a world point lands at `(p − target) × (frame width ÷ view_width) + frame center`.
- At the base, for surfaces only: `crates/deep-show/src/export.rs` (`export_drawn`, `printed_frame`) and
  `crates/deep-show/src/frames.rs` (`canonical_rgba`). The suites `904/`, `501/` and `169/` are used through their
  helpers.

## The tests (`camera.test.ts`)

1. **The lamp at 3 s.** #904's `lampDoc`, the issue's repro, exported as png_seq stills at 0 s and 3 s, 1200 × 630.
   At 0 s the camera is the identity, so the pixel at (10, 10) is the ground and the block covers (250, 200). At 3 s
   the camera's target x is 20,000, so no pixel of the frame may differ from the ground.
2. **A modest pan.** A 200 × 100 figure. Its orthographic camera has target [100, 50] and `view_width` 100, so k = 2.
   A 10 × 10 accent block sits at [90, 40]. The target x is held at 100, then 115 from 1 s. By the formula the block
   fills pixels [80, 30) to [100, 50) at 0 s and [50, 30) to [70, 50) at 1 s, 400 pixels each, everything else ground.
   An export that draws nothing fails this test.

## Run them

Put the pinned Rust toolchain first on PATH, give the tree its own target folder, and run `npm ci` once in a fresh
worktree:

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
npm ci
NO_COLOR=1 CARGO_TARGET_DIR=target/acceptance-4312 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/4312 camera.test.ts --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/4312/tsconfig.json
```

The file builds `deep-show` (`full`) once in `beforeAll`, through #169's `useShow`. Temp folders are removed after
each test. `lane.json` says the folder runs alone.

## Readings where the issue leaves a choice

- "Its items at their unpanned places" is read as any pixel other than the ground in the panned frame.
- The ground is read from the frame itself, at a pixel no item covers, so the look's ground color isn't hard-coded.
- Test 2 also checks the camera's scale (view width 100 on a 200-wide frame), since the formula includes it.
