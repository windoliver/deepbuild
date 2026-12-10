# Acceptance test for #1870's third criterion: the canvas panel of a box the draw refuses

Written blind for one criterion of issue #1870, by a job that saw only the issue body, the design sections it links
(Render-back, Liveness and recovery, in `docs/canvas-primitives.md`), `AGENTS.md` and base commit `f982cff48a`. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## Criterion

> The same document in the app's canvas panel draws the placeholder, and the window's reply names `out_of_range` for
> its layer. On the merge base the layer is absent with no issue.

"The same document" is the first criterion's: a one-box 3D document with no light, whose `mark.box@1` has
`size: "big"`.

| Criterion | Test |
| --- | --- |
| AC3: the placeholder in the canvas panel, and `out_of_range` named for its layer in the window's reply | `panel.test.ts` |

## What was read

- The issue body, and the two design sections `node scripts/design-section.mjs --issue 1870` prints.
- `crates/deep-show/src/main.rs` (`screen`, the scenario's `window`, `panels` and `docs`), `answer.rs` (the `screen`
  command's input: a scenario with `window` and `out`), `window.rs` (`draw`: the window's reply
  `{ok, width, height, replies, items}`; a 3D layer whose evaluation or draw fails is skipped with `continue`),
  `hub/bands.rs` (a document's layers on screen), `shared/minted.rs` and `shared/calls.rs` (a `docs` entry's
  `document` opened at revision 0).
- `crates/deep-gpu-layer/src/liveview.rs` (`placeholder_picture`, the placeholder a GPU view shows, never blank or flat).
- `tests/acceptance/1719/helpers.ts` (a stored document, the PNG reader, copied here), `tests/acceptance/378/helpers.ts`
  (`deep-show screen` driven by one scenario line).

## The scenario

`panel.test.ts` builds `deep-show` with `cargo build --locked --bin deep-show` (into `CARGO_TARGET_DIR`, else
`target/`) and sends `deep-show screen` one line: a 640 × 400 window, one canvas panel at `[40, 40, 480, 300]`, and one
document stored at revision 0 in that panel, its layer `main` written by the test agent's session. The document is the
first criterion's: a camera and one `mark.box@1`, `box`, whose `size` is `"big"`, and no light. There are no calls, so
the reply's `replies` is empty and everything else in it is the window's.

The test passes when both hold:

1. The window's reply, `replies` left out, names `out_of_range` for layer `main`: some object in it whose `layer` is
   `main`, or that is keyed `main`, holds the string `out_of_range`.
2. The panel draws something: inside the panel, 8 points in from its edges and below the agent's 18-point name tab, less
   than 98% of the pixels are the window's ground (read at the window's top left, outside the panel). 98% is the share
   at which Render-back calls a 3D snapshot blank.

A machine that isn't macOS, or whose `deep-show screen` answers `unsupported_platform`, reads INCONCLUSIVE, never a
pass. A build that fails is BLOCKED.

## How to run

```sh
npm ci --offline
npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/1870-redraft-ac3b/panel.test.ts --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1870-redraft-ac3b/tsconfig.json
```

The suite runs alone (`lane.json`): it builds `deep-show` and draws on the Metal device.

## The base

At `f982cff48a` the window draws, but the 3D layer is skipped (`window.rs` `draw`: the frame's evaluation or GPU draw
fails, and the layer is passed over with `continue`). The reply is `{"ok":true,"width":640,"height":400,"items":[]}`,
with no issue for layer `main`, and the panel is the window's ground, `#ffffff`, over all of its inside. The test fails
naming both. `BASE-FAILURE.txt` holds the run.
