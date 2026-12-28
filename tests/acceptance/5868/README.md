# Acceptance tests for #5868: the app's 3D view draws a document that names no look in the session's look, as render-back does

Written first and blind. The job read issue #5868 (its opening, `Runs on:`, Scope and two acceptance criteria), the
design sections it links and the base commit `acee732048` (main). It never saw an implementation, a plan for one or
another agent's notes, and read no other worktree, branch, pull request or session. The implementing agent doesn't edit
these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job (design: Dogfooding). The test files carry
no comments (AGENTS.md), so what they would say is here.

The suite reuses two earlier suites by import and copies nothing from them:
- From #3517's `helpers.ts`: the app's window through `deep-app --canvas`, a hub in a temporary home, `deep show --snap`
  as render-back's frame, `canvas.drawn`, the GPU lease, the PNG reader, the pixel hash, and the brick look and its box
  (`3517/fixtures/brick.look.json` and `look-box.json`).
- From #3807's `helpers.ts`: `windowAgainstRenderBack`, which compares the window's capture with render-back's frame.

## Files

| File | Criterion | What it runs |
|---|---|---|
| `ac1-overlays-in-the-session-look.test.ts` | `#5868.26815fa8` | One hub session that shows the brick-look box, then `overlays.json`, then `role-box.json`. The app paints `overlays.json`, as shipped and under its plant |
| `ac2-paint-role-in-the-session-look.test.ts` | `#5868.0fca3096` | The same session. The app paints `role-box.json`, as shipped and under its plant |
| `helpers.ts` | | The criterion tags, the doc IDs and panels, the one session (`oneSessionAfterTheLook`), and one app run compared with render-back's frame (`paintedAfterTheLook`) |
| `fixtures/overlays.json` | | 320 × 240, still, no look: #3807's red box and blue post on a grey ground under a pale sky. It has an `overlay.view@1` from above, bordered in `ink`, and an `overlay.frame@1` that pins a 48 × 32 px `frame@1` (an `ink` ground with an `accent` block) to the box's top corner |
| `fixtures/role-box.json` | | 320 × 240, still, no look: #3517's look box without its `look` and `assets`, so a box filled with `{"role": "accent"}` |
| `lane.json` | | The folder runs alone (`shared: the GPU`) |

## What was read

- The issue, live (`gh issue view 5868`).
- `docs/canvas-primitives.md` (`node scripts/design-section.mjs --issue 5868`): Render-back ("a 3D snapshot draws in the
  look its document names, or in the session's roles when it names none"). Also Draw path: GPUI or the GPU layer (a 3D
  writer layer's view draws its revision as render-back draws it).
- `tests/acceptance/3807/` (README, `helpers.ts`, `ac2-inset.test.ts`, `ac3-arrange-overlays.test.ts`, the overlay
  fixtures) and `tests/acceptance/3517/` (`helpers.ts`, the brick look and its box, `ac3-look-shots.test.ts` for how the
  look is put in the evidence store).
- At the base, for surfaces only and never for an expected value:
  - `crates/deep-show/src/scene3d/look.rs`: `take_look` makes a shown document's look the session's, and `look3` falls
    back to the session's roles for a document that names none.
  - `crates/deep-show/src/hub.rs`, where `take_look` is called on each shown document.
  - `packages/hub/src/canvas.ts` (`WorldFile`).
  - `crates/deep-app/src/canvas_fixture.rs` (`DEEP_CANVAS_PLANT`).
  - `scripts/proof-change.mjs` (`criterionId`).

The brick look's `ink` is `#22252b` and its `accent` is brick `#7a1f1f`. These are the two colors the issue measured in
render-back after the earlier look. The app drew the same places in the clean look's `#1b1d22` and graphite.

## The surface under test

- **One hub session** is one `deep hub run` in a temporary home (#3517's `hubShowing`). Its world file places three
  documents: the brick-look box on panel `look` at `[320, 0, 320, 240]`, beside the window, and the two look-less
  documents on panels `overlays` and `paint` at `[0, 0, 320, 240]`. The brick look's bytes go into the evidence store.
  `deep show --snap` shows the three in order: the brick-look box, then `overlays.json`, then `role-box.json`. Each
  reply's first snapshot is render-back's frame of that revision in that session. Both criteria use this same order, so
  each file starts its own session with the same three steps.
- **The app** *(chosen)* is `deep-app --canvas` in a `canvas-fixture` build. It gets two presented revisions from the
  hub's `canvas.drawn`, in show order: the brick-look box first, then the look-less document under test. The window is
  320 × 240 pt. The brick-look box's panel lies beside the window, so the window shows only the document under test.
  The app is still handed the earlier revision, as the real app is when the session shows it. That leaves the work free
  to have the app learn the session's look from what it was handed before, or from what the hub puts in the presented
  revision. Both are in Scope.
- **"Painted … equal by pixel hash to render-back's frame"** uses #3807's reading. The window is captured 6 s into the
  run and compared with render-back's frame at the slot's size (SHA-256 of width, height and RGBA bytes). Overlays and
  a frame's 2D items may be drawn by GPUI over the slot (Draw path), so the window holds what is painted. A failure also
  says whether the layer was painted from a slot or what the panel painted in its place.

## Planted programs *(chosen: the names, and what each does)*

Each is selected by `DEEP_CANVAS_PLANT=<name>`, read only in a `canvas-fixture` build
(`crates/deep-app/src/canvas_fixture.rs`), like #3517's and #3807's plants. Each is the shipped program except for the
one thing it names.

| Name | The wrong program | Criterion |
|---|---|---|
| `overlays_in_the_clean_look` | For a document that names no look, the view draws its view overlays' borders and its overlay frames' 2D items in the shipped clean look's roles, whatever look the session holds. Its 3D frame and everything else are unchanged. It paints from a slot and reports no reason | 1 |
| `paint_roles_in_the_clean_look` | For a document that names no look, the view resolves its 3D items' paint roles (`paint.fill.role`) in the shipped clean look's roles, whatever look the session holds. Its overlays and everything else are unchanged. It paints from a slot and reports no reason | 2 |

Each plant test expects exactly one finding, a frame that `differs` from render-back's with the layer painted. Both
plants assume the work makes the app follow the session's look, as render-back does at the base. If the work instead
changes the design so render-back draws such a document in the shipped look (the Scope's other branch), each plant is
the shipped program and its test can't fail. In that case the criterion's twin goes to a redraft.

## What the base should do (not run here)

This was read from the issue and the base's code. Nothing ran on this machine (see Run them).
- **AC1**: the app draws `overlays.json` in the clean look, and render-back draws it in the brick look's roles. The
  first test should fail with a `differs` finding in the overlay border's and the tag's pixels, as the issue measured
  (824 px and 1584 px at its size). The plant test fails at the base because the base has no such plant. Under an
  unknown `DEEP_CANVAS_PLANT` the base draws as shipped, which matches the plant, so that test may pass there.
- **AC2**: the issue says "the same applies to a 3D item's paint role", so the first test should fail at the base with
  the box in the clean look's accent against brick. The plant test reads as AC1's does.

## Run them

They need a Mac of a reference model (`scripts/benchmark.mjs`) with Metal, under the GPU lease. From the checkout's root:

```sh
npm ci                                                     # once, if node_modules is missing
node scripts/throttle.mjs build --wait 60 -- npm run build --workspaces --if-present
node node_modules/typescript/bin/tsc -p tests/acceptance/5868/tsconfig.json
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5868 \
  --no-file-parallelism --silent=false --reporter=verbose --testTimeout=3600000
```

To run one file, add its name after `--root tests/acceptance/5868` (for example
`ac1-overlays-in-the-session-look.test.ts`). Each file builds the app's `canvas-fixture` build, `deep-show` and
`deep-hook` once (#3517's `useApp` and `hubShowing`) into the checkout's own `target/`. Each test starts its own hub
under `/tmp/dh3517-*` with `HOME` there and stops it by PID. The app's window opens for about 8 s a test. Proof lines
print as `PROOF #3807 …` (#3807's `windowAgainstRenderBack`), and the window's capture and render-back's frame are kept
under `$TMPDIR/deep-3807-proof/`. Nothing in them is personal.

## Legs that read BLOCKED or INCONCLUSIVE

These come from #3517's helpers:
- **Off macOS**: `BLOCKED`, as a skip whose note says so.
- **On a Mac that isn't a reference model**: `INCONCLUSIVE`.
- **GPU lease held by another live process for ten minutes**: `BLOCKED`.
- **A window that draws no frame**: `BLOCKED`.
- **A blank render-back snapshot**: `BLOCKED`.
- **No built CLI, or a hub that doesn't start**: `BLOCKED`.

A run whose tests all skip exits 0 and proves nothing.

## Not tested, and why

- **The design-change branch of the Scope** (render-back draws a look-less document in the shipped look): both criteria
  only ask that the app equals render-back. The tests pass under either branch, and only the plants assume the first.
- **2D items of a 3D layer other than an overlay frame's**: the Scope names "its 2D items", but no criterion does.
