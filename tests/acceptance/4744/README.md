# Acceptance tests for #4744: a 3D material operator in the web player on Apple silicon

These were written first and blind. The job saw only issue #4744 as given to it (title, What happens, Effect,
Expected and the owner's comment), the design and base commit `4746e2084`. No implementation existed, and no other
branch, worktree or PR was read. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to
a blind redraft of this job (design: Dogfooding).

## What was read

- The issue as given: the bundle whose `material@1` names a `gpu.material@1` operator loads, reports ready, `probe()`
  says `backend: webgpu`, `frames: 1`, `raised: []`, and the canvas stays black; the console shows Chrome's
  `RenderPipelineMTL` error and an invalid render pipeline; the same scene with no operator draws; an operator with no
  inputs and one `const@1` step (`base_color: [0.2, 0.6, 0.9]`) fails the same way; `view3d` draws the same
  documents; the owner's comment that the bundle draws on Chrome's SwiftShader adapter.
- The design, `docs/canvas-primitives.md`: Export: web player (`video.codec: web`, `<deep-player>`, `ready`, `probe()`,
  the index page and its notices), Operator output (`base_color`, linear) and the operator's steps. AGENTS.md and
  GLOSSARY.md.
- The base, for surfaces only: `crates/deep-player/web/element.js` (`probe()` and its `raised`, `backend`, `frames`;
  notices marked `data-deep-notice`), `crates/deep-player/src/page.rs` (`look_of`: a document that names no look plays
  in the shipped clean look), `crates/deep-gpu-layer/src/view3d/parse.rs` (an inline look, `targets: ["final"]`),
  `crates/deep-gpu-layer/src/golden.rs` (`final` names `<sha>.png`). For form: `tests/acceptance/4653/`,
  `tests/acceptance/1217/` and `tests/acceptance/1042/`. Their helpers are copied into `helpers.ts` here, cut to what
  these tests use; nothing is imported across folders.

## Run them

```sh
npm ci
NODE_OPTIONS=--conditions=development CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test -- node node_modules/vitest/vitest.mjs run tests/acceptance/4744 --configLoader runner --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4744/tsconfig.json
```

Run from the checkout's root on an Apple silicon Mac with Google Chrome installed (or `CHROME_BIN` set) and `cargo` on
PATH (`/opt/homebrew/opt/rustup/bin` is added when it exists). Each file builds `deep-gpu` and `deep-show` once,
through `scripts/throttle.mjs build`, and copies them out of the target folder; a build that fails fails each test.
Each test writes into its own temporary folders and deletes them, starts its own bundle server and its own headless
Chrome with a fresh profile, and stops both by PID. Off Apple silicon a test fails with `INCONCLUSIVE:`; with no Chrome,
or no WebGPU adapter in it, with `BLOCKED:`. Never a pass. `lane.json` runs the folder alone, since it draws on the
shared GPU, and marks both files slow for their builds.

## The fixture

One 256 × 256 scene: an orthographic camera along −Z at 100 px/m, a dark sky with a little ambient light, a sun
shining along −Z onto the camera-facing face (no shadow), and one `mark.box@1` 1.28 × 1.28 × 0.1 m whose front face
fills the middle half of the frame. With the operator, its `material@1` is white with `op: "tint"`, and `tint` is the
issue's operator: `gpu.material@1` with no inputs and one step `c: const@1 {value: [0.2, 0.6, 0.9], type: vec3}`,
written to `base_color`. Without it, the material's own `base_color` is [0.9, 0.3, 0.1]. The document names no look,
so the web player draws it in the shipped clean look; `view3d` is given that same look file
(`crates/deep-canvas-marks/looks/clean.json`) inline.

The web side: `deep-show run` presents the document (`deep_show`) and exports it with `video: {codec: "web"}`; the
bundle's folder is served over HTTP from a child process; its `index.html` is opened in headless Chrome with
`--enable-unsafe-webgpu` at 800 × 800 CSS px, device scale 1; the test waits for `<deep-player>`'s `ready`, then for
`probe().frames ≥ 1`, then reads the player's canvas as the page shows it (`Page.captureScreenshot` clipped to the
canvas's box). The reference: `deep-gpu run` with one `view3d` call on the same scene, one frame, `targets: ["final"]`.

## Criteria to tests

The issue's Expected paragraph holds two numbered criteria. Each ID is the first 8 hex digits of SHA-256 of its text
without its number, trimmed and white space collapsed.

| Criterion | Test | Judged |
|---|---|---|
| AC1 `#4744.7b157d80`: "A web bundle with a 3D material operator draws in Chrome on Apple silicon as `view3d` draws it." | `operator-draws.test.ts`: `a box whose material names a gpu.material@1 operator …` | view3d's picture of the box is blue over green over red (the operator's colour, lit); the mean of the web canvas's middle 30% × 30% is view3d's within 12 codes a channel |
| the same: its control | `operator-draws.test.ts`: `the same box with a plain material and no operator …` | view3d's box is red over green over blue; the web canvas's middle is view3d's within 12 codes a channel |
| AC2 `#4744.c5b0c875`: "Until it does, a pipeline the browser fails to build shows on the page and in `probe()` instead of a black canvas." | `failed-pipeline.test.ts`: `when Chrome fails to build the player's render pipelines …` | the plant reached at least one pipeline; the page shows at least one `data-deep-notice`; `probe().raised` has at least one entry |
| AC2's planted twin | `failed-pipeline.test.ts`: `the planted twin: the same bundle with every pipeline built …` | `probe().backend` names WebGPU and the player has drawn a frame; the page shows no notice and `probe().raised` is `[]` |

The wrong program for AC1 is the base on this Mac: the operator's pipeline fails in Apple's compiler, the canvas is
black, and the box's middle reads near black against view3d's blue. The control passes at the base, as the issue says
the scene without the operator draws; it proves the comparison sees a drawn box, and keeps a fix from breaking plain
materials. The wrong program for AC2 is the base: a pipeline fails and nothing is shown or raised. Its twin passes at
the base and fails a player that shows a notice or raises whether or not anything failed.

**Run at the base.** The suite as of `5edc5e0cc` ran once at `4746e2084` on December 4, 2026, on this Apple silicon
Mac in headless Chrome 158 under a test grant: 2 failed, 2 passed. AC1's operator box read (0, 0, 0) on the canvas
against view3d's (137, 217, 255), with Chrome's `RenderPipelineMTL` `XPC_ERROR_CONNECTION_INTERRUPTED` in the
console; AC2's planted failure reached the browser and the page showed no notice, `probe().raised` `[]`. The AC1
control and AC2's twin passed. `BASE-FAILURE.txt` holds the run.

## How AC2 makes a pipeline fail without this Mac's compiler

No planted mechanism in the design or the base makes the web player's pipeline fail, and the bug itself can't be the
trigger: once AC1 is met, the operator's pipeline builds, and the owner's SwiftShader run shows the failure is this
Mac's alone. So the test makes the browser fail to build a pipeline at the boundary this project doesn't own, the
browser's WebGPU: a script installed before the page's own (`Page.addScriptToEvaluateOnNewDocument`) wraps
`GPUDevice.prototype.createRenderPipeline` and `createRenderPipelineAsync` so that every render pipeline with a
fragment stage is asked for with a fragment entry point its module doesn't have. Chrome then fails to build it, as it
fails the operator's pipeline on this Mac: the call returns an invalid pipeline and a validation error (or the async
call rejects), and every use of it is invalid. The script changes nothing else, and records each pipeline it broke, so
the test proves the plant reached the browser. It breaks the operator-free box's pipelines, so the test doesn't hang
on whether AC1 is met. A failure the browser reports as an internal error, as Apple's compiler's crash may be, is not
made here; no surface the issue names makes one on demand.

## Readings where the issue and design leave a choice

- **"As `view3d` draws it."** The design compares the player with the app by evaluated data and never by pixel hash,
  since it draws through another backend and shader compiler. So the comparison is of the box's colour, the mean of
  its middle, within 12 of 255 codes a channel, not of bytes. The colour order (blue over green over red for the
  operator's [0.2, 0.6, 0.9] under white light) is checked on view3d's picture, so a reference that drew the box in
  the material's own white would fail.
- **Ready or not.** The issue's player reports ready. AC2 doesn't say whether a fixed player that fails a pipeline is
  ready, so its test takes a player that is ready or one that shows a notice before it is.
- **What the notice says** isn't given, so the test asks only that one shows and that `probe().raised` holds an
  entry, and the twin that neither happens when nothing failed.
- **When.** The test reads up to 20 s after the player is ready for a raised entry with a frame drawn, since the
  browser reports a pipeline's failure asynchronously.

## Not asserted, because no criterion says so

The console's text, the MTLCompilerService crash reports, the SwiftShader adapter, shadows on or off, and the
player's look beyond what `view3d` draws with the same look.
