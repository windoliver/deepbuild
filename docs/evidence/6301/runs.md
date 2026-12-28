# #6301 runs

Apple Silicon Mac, 18 cores, 2026-12-23 (PST), load 30 to 72, in one granted build turn. Base is main `0f03ae920f`; the change is `881b816c08`.

## The blind suite, `tests/acceptance/6301/`

Each file ran once on the change. AC1 and AC3 also ran once on the base.

| Run | AC1 `957a48e8` | AC2 `991226fe` | AC3 `7497f1aa` |
| --- | --- | --- | --- |
| Base | FAIL, 2 of 2 | not run: it compares with the base | FAIL |
| Change | PASS, 2 of 2 | PASS | PASS |

What the base said:

- AC1: `asset.validate ACCESSOR_JOINTS_INDEX_DUPLICATE at /meshes/0/primitives/0/attributes/JOINTS_0` and `asset.validate ACCESSOR_WEIGHTS_NON_NORMALIZED at /meshes/0/primitives/0/attributes/WEIGHTS_0`, once a vertex. Its second test fails on the base because the base has no `import_keeps_repeated_joint` plant.
- AC3: `the post with its repeat in JOINTS_1 was refused skin_influences at /meshes/0/primitives/0/attributes/WEIGHTS_1: WEIGHTS_1 gives vertex 0 of primitive 0/0 5 influences, past the 4 a skinned vertex may carry`, and the same with the repeat in `JOINTS_0`.

On the change, the planted `import_keeps_repeated_joint` export is `failed` and names `ACCESSOR_JOINTS_INDEX_DUPLICATE`.

## The unit tests

| Tests | Base | Change |
| --- | --- | --- |
| `five_joint_slots_that_name_one_joint_twice_import_as_four_influences` | FAIL: 5 influences, past the 4 | PASS |
| `four_joint_slots_that_name_one_joint_twice_draw_with_the_slots_the_file_holds` | FAIL: `max_influences` 4, not 3 | PASS |
| `deep-canvas-scene3d`, `gltf::` and `skinning::` | not run | 28 of 28 |
| `deep-show`, `export::gltf` | not run | 19 of 19 |

## The older tests on the limit

Files that name more than four different joints are still refused, naming the count. Each ran once on the change.

| Suite | Result |
| --- | --- |
| `tests/acceptance/1995-redraft-ac2-b/` | 1 of 1 |
| `tests/acceptance/1995-redraft-ac2/` | 2 of 2 |
| `tests/acceptance/526/import/`, `ac3-limits` and `ac8-conformance` | 4 of 4 |

## The walking person of #526

87,078 vertices, 527 of which name a joint twice. Drawn at 640 × 360, every third frame of 171.

| Check | Base | Change |
| --- | --- | --- |
| glTF export | refused, 1,054 errors | exported, 0 errors |
| 57 frames, `final` and `linear` | - | the same 114 hashes as the base |
| The exported file, drawn | nothing to draw | 57 of 57 `final` the same as the original's; 2 of 57 `linear` differ, by 0.00006 in one value each |
| With 619 vertices filling five slots with four joints | refused, nothing drawn | 19 of 19 `final` the same as the original's; 1 of 19 `linear` differs |
| A model whose 8-bit weights sum to 254 of 255 | refused, `ACCESSOR_WEIGHTS_NON_NORMALIZED` | exported, 0 errors |

Adding the weights in the file, as an importer that joins every repeat would, also changes 2 of the 57 `linear` frames. So the import keeps the file's slots where it can draw them.

## Again, with main `77230de7ec` merged in

Main brought new material and light shading and its own web player, so the player's `game2d` and `full` sets are rebuilt from the merged code. Each ran once on the merge `ea7691ae76`, 2026-12-23, in one granted build turn.

| Tests | Result |
| --- | --- |
| AC1 `957a48e8` | 2 of 2 |
| AC2 `991226fe`, its frames against `77230de7ec`'s renderer | 1 of 1 |
| AC3 `7497f1aa` | 1 of 1 |
| `deep-canvas-scene3d`, `gltf::` and `skinning::` | 28 of 28 |
| `deep-show`, `export::gltf` | 19 of 19 |

The older tests on the limit and the walking person weren't run again: main changed none of the importer's or the glTF export's files.

## The app, a browser and Blender, with main `0f880034dd` merged in

Built from `ceba5a35c9`, which carries the web player built from the same code, against main `0f880034dd` built the same way. 2026-12-23, load 85 to 230. The person is #526's; the five-slot person is a copy whose 619 vertices fill five slots with four joints.

| Check | Main | Change |
| --- | --- | --- |
| The five-slot person in the app | a placeholder that says `out_of_range at items/walker/params/sha256`, drawn off screen | walks in the app's own window, no reason given in any frame |
| The five-slot person as a web page | refused, `out_of_range` | exported; plays in Chrome 159 with no notice, 1.5 s of playing moves it 1.5 s on |
| That page's pictures against the normal person's page | - | the same bytes at 15 of 15 moments |
| glTF export of the five-slot person | refused at the import | exported, 0 errors and 0 warnings from the validator |
| glTF export of the person | refused, 1,054 errors: 527 `ACCESSOR_JOINTS_INDEX_DUPLICATE` and 527 `ACCESSOR_WEIGHTS_NON_NORMALIZED` | exported, 0 errors, the same bytes as before the merge |

Each file opened in Blender 5.3, at 12 moments of the walk, against the positions its own joints and weights give:

| File | Vertices that repeat a joint | Furthest point from its place | Most points over 1 mm out |
| --- | --- | --- | --- |
| The original | 527 | 20.5 mm | 127 |
| Its export | 0 | 0.0017 mm | 0 |
| The five-slot person's export | 0 | 0.0017 mm | 0 |

The tests, each once on `ceba5a35c9`, 2026-12-24:

| Tests | Result |
| --- | --- |
| AC1 `957a48e8` | 2 of 2 |
| AC2 `991226fe`, its frames against `0f880034dd`'s renderer | 1 of 1 |
| AC3 `7497f1aa` | 1 of 1 |
| `deep-canvas-scene3d`, `gltf::` and `skinning::` | 28 of 28 |
| `deep-show`, `export::gltf` | 19 of 19 |
| The person's 57 frames, `final` and `linear`, against main's build | the same 114 hashes |
| Its export, drawn | 57 of 57 `final` the same as the original's; 2 of 57 `linear` differ, as before the merge |

The older tests on the limit started again on `ceba5a35c9` but never ran: their builds waited past their own time limits. Their 7 of 7 above stands, since the importer, the glTF export and those tests are the same files on `881b816c08` and `ceba5a35c9`.

The window's part of the film is 111 frames out of 689 captured over 22 laps of the walk, each within 17 ms of its moment, since a loaded Mac doesn't capture every frame of one lap.

## Again, with main `12c2ce857f` merged in

Main brought its own web player and changes to the final's sky, motion, logic and physics, and none to the importer or the glTF export. The player's `game2d` and `full` sets are rebuilt from the merged code. Each check ran once on `bb450eac40`, 2026-12-24, in one granted turn, load 230 to 510.

| Check | Result |
| --- | --- |
| AC1 `957a48e8` | 2 of 2 |
| AC2 `991226fe`, its frames against `12c2ce857f`'s renderer | 1 of 1 |
| AC3 `7497f1aa` | 1 of 1 |
| `deep-canvas-scene3d`, `gltf::` and `skinning::` | 28 of 28 |
| `deep-show`, `export::gltf` | 19 of 19 |
| The person's 57 frames, `final` and `linear`, against main's build | the same 114 hashes |
| Its glTF export | the same bytes as on `ceba5a35c9` |
| That export, drawn | 57 of 57 `final` the same as the original's; the same 2 of 57 `linear` differ |
| The five-slot person as a web page, in Chrome 159 | plays with no notice; the same bytes as the normal person's page at 15 of 15 moments |
| That page with main's player put in its place | blank at 15 of 15 moments |

`conformance-lint`, `slots-check`, `crate-copies`, `doc-links`, `public-text`, `player-sets` and `player-shaders` pass. The film wasn't recorded again.
