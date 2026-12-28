# Acceptance tests for #1994, Oracle lane: the upstream models and files its Oracle page pins, run against our import

Written first, blind, from four sources:

- issue #1994;
- its Oracle page, `doneright/oracles/issues/1994.md` on branch `doneright` of `DeepBuildAI/deepbuild`;
- the upstream files that page pins, read from the vendor copies beside it;
- the #1994 suite's surface (`tests/acceptance/1994/README.md`, written by the same job) and base commit
  `6dd1099cf`.

The job never saw an implementation of #1994, and no other worktree, branch or pull request was read. #136's rule
applies: a linked test counts only when run against our output. So each case here is given to our import and the
assertion is on what our import answers. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

The page links upstream sources to criteria 1, 2, 3, 5 and 6. Criterion 4 has none (the page's "No upstream test"
table) and stays with `tests/acceptance/1994/`.

## Sources

| Criteria | Upstream, pinned | Files | Use | Here |
|---|---|---|---|---|
| 1 | glTF Asset Generator, `3d99767e9a67fbfe109f0d298c1e8d909bcac9db` | `Output/Positive/Mesh_PrimitiveMode`: models 04, 05, 11 and 12 | run on our code | `upstream-geometry.test.mjs`, first test |
| 2 | the same | the same folder: models 00 to 03 and 07 to 10 | run on our code | `upstream-replies.test.mjs`, first test |
| 3 | the same | `Output/Positive/Accessor_Sparse`: models 02 and 03 | run on our code | `upstream-geometry.test.mjs`, second test |
| 5 | the same | `Output/Positive/Texture_Sampler`: models 00 to 13 | run on our code | `upstream-replies.test.mjs`, second test |
| 5 | glTF Sample Assets, `edc7c9e67c639d230715049ee31f9a96a6babbbe` | `Models/TextureSettingsTest`: its five samplers | run on our code | the same test |
| 6 | glTF Validator, `602c54043ba66856b2e68c40fdf2bced975cdb8a` | `test/base/data/node/node_parent_override.gltf` and `node_loop.gltf`, with their stored reports | run on our code | `upstream-replies.test.mjs`, third test |

**Re-expressed, not copied.** No upstream file is in the checkout and none is fetched. Each case is written out in
its receiving test from the upstream file's own numbers: a model's `mode`, vertex positions and index values as its
buffer and its folder's README table hold them, a sparse block's indices and values, a sampler's four properties, a
node file's `children` lists. The test builds a .glb from those numbers with the #1994 suite's writer and gives it
to our import, and each case is named after its upstream file. What is left out of a model is what the case doesn't
turn on: its `asset.generator`, accessor and buffer view names, and for `Accessor_Sparse` and `Texture_Sampler` the
upstream textures (`BaseColor_A.png`, `BaseColor_B.png`, `BaseColor_Plane.png`) and their texture coordinates.

Licenses, as the vendor copies state them: `TextureSettingsTest` is CC-BY-4.0 (its `LICENSE.md`), and none of its
files or pixels is here, only its five samplers' numbers. The vendor copies of glTF Asset Generator and glTF Validator hold no license file;
nothing of theirs is copied but numbers, so no notice is carried.

## Run

```sh
node --test --test-concurrency=1 tests/acceptance/1994-oracle/upstream-geometry.test.mjs   # criteria 1 and 3, the reader
node --test --test-concurrency=1 tests/acceptance/1994-oracle/upstream-replies.test.mjs    # criteria 2, 5 and 6, deep-gpu on noop
```

`helpers.mjs` re-exports the #1994 suite's helpers (`../1994/helpers.mjs`), so both lanes build and ask the same
programs the same way: `upstream-geometry.test.mjs` builds the suite's reader over the library of
`deep-canvas-scene3d`, and `upstream-replies.test.mjs` builds `deep-gpu` and runs it with `--backend noop`. Neither
draws, so both run on a machine with no GPU. `lane.json` puts the folder in the alone block, reason `binary`.
`BASE-FAILURE.txt` holds the base run: all five tests fail there, each at its assertion, in about 9 s.

## The surface under test

The #1994 suite's (its README: The surface under test), with nothing added: `gltf::import` through the reader;
`view3d` on a `mesh.asset@1` that names the file's scene, its refusal code, the item's import report and each
material's `maps.base_color` with its `filter` and its `wrap`. `wrap` is the base's: one mode, or `[s, t]` where the
two differ.

## Criteria to tests

Each test carries the ID of the criterion its source is linked to.

| ID | Test | Upstream | Ours |
|---|---|---|---|
| `#1994.effb7a4f` | `upstream-geometry.test.mjs` (1) | Models 04 and 05 draw the quad's four corners (±0.5, ±0.5, 0) as a triangle strip and a triangle fan with no indices; 11 and 12 draw them by the indices 0, 3, 1, 2 and 0, 3, 2, 1 as unsigned ints. Each model's sample image is the whole quad, facing the viewer | Each file's node 0 imports with 2 triangles, each face normal within 1e-6 of +Z, over those four corners |
| `#1994.9d376ac6` | `upstream-replies.test.mjs` (1) | Models 00 and 07 are 1,024 points along an outline; 01 and 08 are its 4 segments as lines; 02 and 09 a line loop; 03 and 10 a line strip; the second of each pair by indices | Each file's only primitive is points or lines, so each `view3d` call is refused with `mode_unread`, naming the primitive 0/0 |
| `#1994.858fa8cd` | `upstream-geometry.test.mjs` (1) | Model 02: mesh B's POSITION accessor is mesh A's four positions with a sparse block that replaces rows 0 and 2 by (0.25, −0.5, 0) and (−0.25, 0.5, 0). Model 03: both meshes hold six positions, and mesh B's indices are A's 1, 0, 3, 1, 3, 2 with a sparse block that replaces entries 1 and 5 by 4 and 5 | Mesh A's node imports A's two triangles; mesh B's node imports the two triangles the replaced values make |
| `#1994.cf487e59` | `upstream-replies.test.mjs` (1) | `Texture_Sampler` sets one sampler property a model (wrapT, wrapS, magFilter, minFilter) and all four in model 13; `TextureSettingsTest`'s five samplers are linear with each pair of wraps | Each sampler on the #1994 suite's unlit checker quad: the map imports with `filter: "nearest"` where magFilter is 9728, with `linear` or no `filter` where it is 9729 or not set, and with the sampler's wraps |
| `#1994.60040ca1` | `upstream-replies.test.mjs` (1) | `node_parent_override.gltf`: nodes 0 and 1 both list node 2, and its report holds `NODE_PARENT_OVERRIDE`, "Value overrides parent of node 2". `node_loop.gltf`: node 0 lists 1, 1 lists 2 and 2 lists 0, and its report holds `NODE_LOOP` on each node | Each `view3d` call is refused with `node_two_parents`, naming node 2 for the first and node 0 for the second |

As in the #1994 suite, each test's judge first passes an answer a right import would give and fails planted wrong
ones (an import that skips the form, one that ignores the sparse block, one that admits the file, one that ignores
the filter, one that drops the wraps), so a judge that passes everything can't pass a file.

## Readings where the port leaves a choice

- **A scene for the validator's files.** Both hold `nodes` and no scene, and our import reads a scene. Each is given
  one of ours that reaches its nodes: `[0, 1]` for `node_parent_override.gltf`, its two nodes with no parent, and
  `[0]` for `node_loop.gltf`, where a walk from node 0 comes back to it. As upstream wrote them, with no scene, the
  base refuses both for the scene, which says nothing of the tree.
- **The modes the import leaves out.** The page says models 00 to 03 and 07 to 10 are "the modes the import must
  list as left out". Each of those files holds nothing but its one primitive, which criterion 2's second sentence
  and the design refuse with `mode_unread`; a line loop and a line strip are read as line primitives.
- **The points' outline.** Models 00 and 07 hold 1,024 points, 256 along each of the outline's four sides. The test
  works them out along the same four sides and doesn't copy the upstream buffer; the case turns on the mode.
- **Index types.** Upstream's indices are unsigned ints, and the cases keep that; models 13 to 15, the same
  triangles under three index types, are triangle lists the base reads and are left out.
- **Sample images.** Upstream's check of each model is an image to compare by eye. Nothing here draws: the cases
  hold what the import answers, and criterion 5's frame is the #1994 suite's.
- **minFilter.** The design keeps the file's magnification filter alone, so a model that sets only minFilter imports
  as linear.

## Not ported

`Mesh_PrimitiveMode` models 06 and 13 to 15 (triangle lists, which the base reads); `Accessor_Sparse` models 00 and
01 (animation samplers, which the import doesn't read); the sample images and thumbnails of every folder;
`TextureSettingsTest`'s meshes, textures and its single-sided and double-sided materials, which #423's suite holds
against the fetched model; the validator's other node files and its own Dart tests, which check its report and not
an import.

## What the implementer adds outside this folder

Nothing.
