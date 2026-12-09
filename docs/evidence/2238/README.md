# #2238: seams on flat floors, drawn from physics bakes

No app surface draws a physics bake in motion, so these pictures are drawings of real runs, not app screens. `pictures/scenes.ts` bakes the blind suite's own worlds (`tests/acceptance/2238/`) with two release builds of deep-physics:

- this branch, with and without each planted build;
- the merge base `154fa80ff2` ("before"), exported and built by the suite's own helper.

`pictures/render.mjs` draws the recorded states. macOS Quick Look turns each SVG into a PNG, and ffmpeg makes the video. The media sit on `refs/evidence/2238`, listed in `media.json`.

| File | Shows |
| --- | --- |
| `ac1-tiles.png` | A box at 5 m/s over 40 box tiles on one static body. After: 5 m/s at every step, height within 0.01 mm of the run over one 40 m box, 19.9999 m in 4 s. Before: it catches at step 19, at the edge between tiles 1 and 2 (1.78 m/s, 15.2 mm high), and is at x 3.33 m after 4 s. The planted `seam_separate_colliders` retraces the merge base step for step. `seam_compound_box_parts` is also off at step 19. |
| `ac2-mesh.png`, `ac2-heightfield.png` | The same box over a flat 160-triangle mesh and a 41 × 3 height field. After: both hold the bounds. Before, and under the planted `seam_edges_untreated`: off at step 13, then through the floor from step 114 (y −56.7 m at 4 s). |
| `ac3-raised-tile.png` | Tile 11 raised 0.30 m. After: the hit naming floor/11 lands at step 235 (1.958 s, within one step of 1.95 s), and the centre's farthest x is 9.7500 m. The planted `seam_up_normal_everywhere` rides over the tile and passes 9.78 m at step 235. Before: the box catches on the flat tiles near x 3.33 m and never reaches tile 11. |
| `ac4-seam-lint.png` | The check replies for the three lint worlds. After: two bodies raise one `physics.seam` (a warning) naming left/0 and right/0 and the edge (1, 0, −0.5) → (1, 0, 0.5); one body and the 5 cm step raise none. The planted `seam_lint_one_body` and the merge base raise none on the first world. |
| `ac5-names.png` | A ball dropped on the 17th tile. After: the floor is one compound, `contact_begin` names floor/16, and the ray's result names floor/16. The planted `seam_contacts_name_first_part` names floor/0. The merge base names floor/16 (separate colliders), but its ray result has no `uses`. |
| `ac6-hashes.png` | A world of one-use static bodies: 241 step hashes, byte-identical to the merge base's. |
| `seams.mp4` | Half speed. The merge base catching on the tiles, and falling through the mesh and the height field, beside this branch sliding clean. Then the raised tile stopping the box beside the planted build riding over it. Once stopped, the box drifts back from 9.75 m to 9.57 m by 4 s and never passes the tile. |

To redraw them, copy `pictures/scenes.ts` to `target/evidence-2238/gen.test.ts`, run it, then render:

```bash
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root target/evidence-2238 --testTimeout=7200000
node docs/evidence/2238/pictures/render.mjs target/evidence-2238/scenes.json "$PWD/target/evidence-2238/png"
```
