# #528 blind acceptance tests, part face

Written blind from issue #528, the design sections it links (`node scripts/design-section.mjs --issue 528`), its oracle page, the owner's blind brief for this part, `AGENTS.md` and the base commit `a98f272d5d6e012480139cb519aba0a00769452d`. No implementation of #528 was read.

## What was read

- Issue #528: the criteria AC2 and AC3, their expected values, and the scope's stacking order (the placements on a weight, then the viseme bake's part added and scaled by its influence, then the weight's channel by its blend, then at most one driver).
- The design sections Skinned playback, Asset: meshes and Asset: morph targets, and for names only Placement: only (`only` and `except` take target names and `mouth`), The order of one evaluation (a path takes one writer; a second is refused naming both), Occurrence list (`viseme {shape: A to H | X, line}`) and puppet@1's visemes.
- The oracle page for #528: AC3 has no upstream test; AC2's refusal shares MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT with the Khronos glTF Validator's mesh folder. The visemes are ours.
- At the base, for surfaces only: `crates/deep-canvas-media/src/analysis/model.rs` (the visemes bake: A to H from phonemes, X at each line's end, times in flicks), `crates/deep-show/src/bake.rs` (`visemes_call` rows `{t, shape, line}`), `crates/deep-canvas-motion/src/program.rs` (the refusal code `second_writer`), and the helpers of `tests/acceptance/527/placements`, `526/gpu`, `526/evaluation`, `435/import` and `1988`, which this suite imports read only.

## Criteria, tests and twins

| Criterion | ID | Tests | Planted twins |
| --- | --- | --- | --- |
| AC2 visemes A to H and X on a face; a mesh whose primitives with targets disagree is refused | `#528.102a1901` | `ac2-visemes.test.ts`: `AC2 #528.102a1901 60 ms after each occurrence and until the next, the occurrence's mouth target reads 1 and every other mouth target 0 within 1e-6; …`; `AC2 #528.102a1901 a mesh lower_face whose primitives with targets have 2 and 1, beside one with none, is refused by the probe with MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT, naming the mesh; …` | `viseme_others_held`, `unequal_targets_admitted` |
| AC3 an idle clip, a smile channel and a viseme bake stacked on one face | `#528.284eab51` | `ac3-stack.test.ts`: `AC3 #528.284eab51 the document passes check with no second_writer refusal, and at 50 sampled times every target reads its idle clip value plus its viseme part times the influence 0.75 plus its channel within 1e-6; …`; `AC3 #528.284eab51 with except: [mouth] on the idle, each mapped mouth target reads its viseme part alone within 1e-6 at the same 50 times; …` | `weights_second_writer`, `visemes_ignore_influence`, `except_mouth_ignored` |

`twins.json` lists the twins by criterion. Each runs inside its criterion's test as `deep-gpu run --planted <name>` and must fail that test's own check, naming what the criterion says:

- `viseme_others_held`: an occurrence raises its target but leaves the other mouth targets where they were; it fails naming mouth_A, still at 1 after the B.
- `unequal_targets_admitted`: the import admits a mesh whose primitives with targets disagree on how many; it fails naming lower_face.
- `weights_second_writer`: check counts the idle clip's weights and the smile channel as two writers and refuses the document; it fails naming second_writer.
- `visemes_ignore_influence`: the viseme part is added unscaled; it fails naming mouth_A, 0.25 high after the first A.
- `except_mouth_ignored`: `except: [mouth]` masks no target; it fails naming mouth_A, which keeps the idle clip's value.

## The face

`face.ts` builds the face in code as a .glb: one node `face` with one mesh `face`, one primitive (a 24-vertex box with POSITION, NORMAL and indices) and eleven targets, each moving two vertices by its own POSITION delta, named in the mesh's `extras.targetNames`: `blink`, `smile`, and `mouth_A` to `mouth_H` and `mouth_X`. Its one clip, `idle`, keys every weight LINEAR at 0, 1, 2, 3 and 4 s: blink 0, 0, 1, 0, 0 (a blink to 1 at 2 s), smile 0.1, 0.2, 0.3, 0.2, 0.1, and each mouth target 0.04 × ((key + target index) mod 5), so every mouth target holds a value the mask must remove. The refusal's twin of the file adds a mesh `lower_face` (mesh 1, on its own node) with three primitives: one with no targets, one with two and one with one. Checked while writing with the pinned Khronos glTF Validator 2.0.0-dev.3.10 (the release `tests/acceptance/125/probe-redraft-b` and `526/import` pin): the face has no errors and no warnings (14 BUFFER_VIEW_TARGET_MISSING hints); the twin has exactly two errors, MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT at `/meshes/1/primitives/1/targets` and `/meshes/1/primitives/2/targets`.

## How each test reads its criterion

- Every reading is `items/face/weights`, each target's evaluated weight, from one `deep-gpu run` of `view3d` with `evaluate`, or the probe entry of `{call: "probe"}`. References are computed in f64 from the same .glb the program reads (its f32 keys read back).
- The face's item is `mesh.asset@1` with `params.visemes: {map: {A: "mouth_A", …, H: "mouth_H", X: "mouth_X"}}`, `fade` left at its default of 60 ms. Its occurrence list is the document's `occurrences["face.visemes"]`, rows `{t, kind: "viseme", shape, line: "line_1"}` with `t` in flicks, sorted, as a narration's viseme bake writes them.
- AC2: the occurrences A, B, C, D, E, F, G, H, X, C, A, X, 150 ms apart from 100 ms, with no clip or channel on the face. At 100 fps for 2 s, at the frame 60 ms after each occurrence and the frame before the next, the occurrence's target must read 1 and every other mouth target 0, within 1e-6. The probe must refuse the file with lower_face with MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT as its code and a `what` that names lower_face (or mesh 1).
- AC3: the idle placed from 0 s, a document channel `smile` on `items/face/params/weights/smile` holding 0.6 with `blend: "add"`, and 18 occurrences of A to H, each 1 ms after a frame at 16 fps and at least two frames apart, then an X at 3.501 s. Frames 1 to 50 (t = n ÷ 16 s, 62.5 ms to 3.125 s) are drawn, so each sampled time is at least 61.5 ms after its latest occurrence and before the next: there the viseme part is 1 on the occurrence's target and 0 on every other mouth target, by AC2's rule. With `influence: 0.75`, the document must be drawn, not refused (check passes, so no `second_writer`), and every one of the eleven targets must read idle(t) + part × 0.75 + channel within 1e-6. With `except: ["mouth"]` on the idle and the influence left at 1, each of the nine mouth targets must read its viseme part alone.

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/528/face --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Each file builds `deep-gpu` through `scripts/lease` and runs it; the `view3d` runs draw on the machine's Metal device and read INCONCLUSIVE elsewhere. `lane.json` runs the suite alone with both files slow. `BASE-FAILURE.txt` records the base run: not run, since the deep-gpu build was still compiling when the hour for testing ended, with what did run and what the base is expected to print.

## Surfaces invented here

Beyond the issue, the design and the brief:

- The face's target names `blink`, `smile` and `mouth_A` to `mouth_X`, and the line ID `line_1` on each occurrence row.
- A mesh named by its refusal: `what` holds the mesh's name, `lower_face`, or `mesh 1` / `meshes/1`; the refusal's top-level `code` must be MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT, the code the issue's scope names.
- "Passes check" is read as the `view3d` reply drawing the frames, not answering a `code`, as `tests/acceptance/527/placements` reads refusals at check; a refusal's code and reason are printed in the failure.
- The channel's constant 0.6 is two keys of 0.6 at 0 s and 4 s.
- The planted names above.

## Where the issue leaves a value open

- X's own target at an X occurrence: the criterion maps X to a target and says each occurrence's target reads 1, while the scope says X adds nothing. The test asserts what both readings share, every A to H target at 0 after an X, and leaves `mouth_X` unread there. AC3 samples no time after its X.
- The viseme part before the first occurrence and inside a fade are left unread: AC2 reads 60 ms after each occurrence and later; AC3 samples only after a fade has ended.
- "Its viseme part alone" with an influence other than 1 could mean the part scaled or unscaled; the masked document leaves the influence at its default of 1, where both agree.
