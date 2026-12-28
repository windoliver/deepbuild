# Acceptance test for #5472: view draws instance@1 elements and mesh.asset@1 meshes as eval does

Written first and blind, from issue #5472, the design sections it links and base commit `2f4303fcdd`, by a job that
never saw an implementation, any other worktree, branch, stash or pull request. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5472: `deep-show run`'s `view` of a panel draws a blank frame for a document whose 3D items are only
  `instance@1` elements or `mesh.asset@1` meshes, where `eval` with `pixels: true` draws them. Its table names four
  documents (one visible `ball@1` and a camera; #5327's `plate@1` terrain and a camera; water as `instance@1` `atoms`
  of hidden `ball@1` prototypes plus `instance@1` `bonds` of a hidden `lathe@1`; three chairs as one `mesh.asset@1`
  with a camera, a sky and a sun), each shown on a 1280 × 720 panel. Its one criterion and its suggestion: check a
  known foreground region as well as equality, so two blank pictures can't agree by accident; hide a visible item as a
  control.
- `node scripts/design-section.mjs --issue 5472`: Render-back, Instance `instance@1`, Asset: meshes.
- At the base, for surfaces only: `crates/deep-show/src/input.rs` (`fn view`, `fn view_at`: the panel's revision
  drawn at the document's own size, `{snapshot: {sha256, w, h}}`), `crates/deep-show/src/over3d.rs` (`view3d`),
  `crates/deep-show/src/frames.rs` (`eval`'s `snapshots`), `crates/deep-show/src/main.rs` (the `view` and `eval` calls,
  how `planted` is read), `crates/deep-show/src/probe.rs` (a document requiring scene3d draws in 3D);
  `packages/jobs/import/molecule/` and `packages/jobs/import/scene/` (each tool answers one JSON line on stdin with its
  outputs in base64); `tests/acceptance/169/helpers.ts` (`runShow`, `scenarioOf`, `present`, `presented`),
  `tests/acceptance/501/helpers.ts` (`decodePng`, the evidence store), `tests/acceptance/5327/` (the plate, `useShow`
  through `scripts/lease`, `lane.json`, `twins.json`), `tests/acceptance/517-redraft-ac9/` (how the chairs and water of
  the issue's table were made) and `tests/acceptance/1216/ac9-taste.test.ts` (a `view` call's reply).

The test imports `../169/helpers.ts`, `../501/helpers.ts`, `../5327/helpers.ts` and `../517-redraft-ac9/fixtures.ts`
read-only.

## Run it

```sh
npm ci --ignore-scripts
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_TARGET_DIR=target CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5472 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/5472/tsconfig.json
```

The file brings `deep-show` up to date through `scripts/lease cargo build --locked --bin deep-show --no-default-features
--features full` (`../5327/helpers.ts`'s `useShow`) and copies it to a temporary folder. Each document is one `deep-show
run` with five calls; the pictures need this Mac's Metal GPU, and where a reply carries no picture the test stops
`BLOCKED:` with the reply, never passing. Nothing leaves the machine; no model is called. The folder runs alone
(`lane.json`).

## The documents

Each is shown with `deep show` from your shell on the scenario's `main` panel, 1280 × 720 (`../169/helpers.ts`'s
`scenarioOf`). The subject is the item or items the document is about.

| Name | Document | Subject |
| --- | --- | --- |
| the ball | Written here: 1280 × 720, `requires: {modules: {scene3d: '^1'}}`, a `ball@1` of radius 1 m at the origin and a perspective `camera@1` orbiting it (azimuth 30°, elevation 20°, 6 m, 40° field of view) | `ball` |
| the #5327 plate | `../5327/helpers.ts`'s `sawtoothPlateDoc()` as it comes (640 × 480), given an ID | `ground` |
| the imported water molecule | `molecule-import@1.0.0` (`packages/jobs/import/molecule/molecule.mjs`, run as a child process with `{params: {from: "molecule"}, inputs: {file}}`) on `../517-redraft-ac9/fixtures.ts`'s `waterXyz()`; its `fragment` with `layers` and each item's `layer` removed (`deep show` refuses a payload naming a layer) and its ID set; the evidence store holds every output, its look among them | `atoms`, `bonds` |
| the imported chairs | `scene-import@1.0.0` (`packages/jobs/import/scene/scene.mjs`, run the same way) on `chairsUsda()`; `chairsDocument(<the mesh's SHA-256>)` from the same file, with a `sky@1` added (the molecule fragment's sky values) since the issue's chairs carry a sky; the evidence store holds the mesh | `chairs` |

The tools are run directly, as the hub's supervisor would hand them one line, not through a hub: the outputs are the
tools' own bytes, and no hub is needed to show them.

## The check

One `deep-show run` per document, with calls in this order: `deep show` of the document, `deep show` of the same
document with its subject items set `visible: false` (a second document on its own panel), `{call: "view", panel:
"main"}`, then `eval {t: 0, pixels: true}` of each document. The view is at t = 0 (`fn view`), as both evals are. The
three pictures are read from the scenario's evidence store and decoded to RGBA.

- **The subject's pixels** are those where eval's picture of the document differs from eval's picture of it with the
  subject hidden: the known foreground, measured on the renderer that draws them. It must cover at least 1% of the
  frame (9,216 px at 1280 × 720, 3,072 at 640 × 480), so a blank picture never counts as drawn.
- **The same picture:** the view is eval's size and every pixel, all four channels, is equal. A difference is reported
  in two parts: on the subject's pixels, naming the subject's items and counting how many of those pixels the view
  draws as the frame without them; and elsewhere.

A failure names the document, its items and both pictures' SHA-256.

## Criterion to test

The ID is `scripts/proof-change.mjs`'s rule over the criterion's text: the first 8 hex digits of SHA-256 of the text,
trimmed, white space collapsed.

| ID | File | Test | What it asserts |
| --- | --- | --- | --- |
| `#5472.09392e30` | `view-matches-eval.test.ts` | `for the ball, the #5327 plate, the imported water molecule and the imported chairs, view of the panel at t 0 is the same picture as eval with pixels at t 0, and eval draws each document's subject` | For each of the four documents: both shows presented, both evals evaluated, each reply carrying a picture; eval draws the subject on at least 1% of the frame; the view's picture equals eval's, pixel for pixel |
| `#5472.09392e30` | `view-matches-eval.test.ts` | `the planted view_skips_instances leaves the water molecule's instance@1 elements out of the view and fails, naming atoms` | The same check on the water under the scenario's `planted: "view_skips_instances"` reports that the view differs where eval draws `atoms` |

## The planted wrong program

`twins.json` names `view_skips_instances`, read through the scenario's `planted` (`crates/deep-show/src/main.rs`): a
`view` that leaves out every `instance@1` item's elements and otherwise draws as the right one does, with `eval`
unchanged. The implementation provides it. At the base the name is unknown, so `deep-show run` refuses the scenario and
the planted test fails there too.

## Run at the base

`BASE-FAILURE.txt` holds the suite's one run at the base. Both tests fail, as the issue reports:

- The ball and the #5327 plate pass: the view is eval's picture, pixel for pixel, as the issue's table says.
- The water molecule: eval draws `atoms` and `bonds` on 64,898 px. The view is blank (`f689c496…`, the issue's own
  hash for the water's blank view) and differs at 59,503 of those px. It also differs at 856,702 px elsewhere, since
  the blank view doesn't draw the sky either.
- The three chairs: eval draws `chairs` on 271,213 px, and the view, the same blank frame, differs at every one of
  them.
- The planted test: the base knows no `view_skips_instances`, so `deep-show run` refuses the scenario (`bad_input`).

The hidden-subject control behaves at the base as the check needs: for every document, eval's picture with the subject
hidden differs from the picture with it on at least 1% of the frame.

## Surfaces this job invented (mine; an implementation that needs others disputes them by blind redraft)

- The plant's name, `view_skips_instances`, and what it does.
- The ball document: its radius, camera and IDs.
- The chairs document's sky (`top`, `low`, `ambient_top`, `ambient_low` as the molecule import's fragment writes them).
- The control: the same document with its subject items `visible: false`, shown as a second document on the scenario's
  second panel; the subject per document (`ball`, `ground`, `atoms` and `bonds`, `chairs`).
- The 1% floor for the subject's pixels.
- The document IDs `01JB5472D00000000000000001` to `…04`, and `…09` for the control.
- Running the import tools as child processes with `{params, inputs: {file}}` rather than through a hub.

## Not asserted, because the criterion doesn't say so

Benzene (the issue mentions it beside water, not as a row of its table), the view at other times or sizes, the view's
`lens`, `core` and `set_digest`, which pipelines either path uses, and how long either takes.
