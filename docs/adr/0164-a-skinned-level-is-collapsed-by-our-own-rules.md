# 0164: A skinned level is collapsed by our own rules

Decisions in `crates/deep-skin-simplify`, `packages/jobs/engine/simplify/skinned.mjs`, `packages/jobs/engine/check/skin.mjs` and `crates/deep-scene3d-render/src/skins.rs` (issue #289).

A far level of a character has to bend where the full one does. A simplifier that sees only the bind pose joins a forearm to an upper arm wherever the arm is straight, and the join webs when the elbow bends.

- **A skinned mesh takes DeepBuild's own collapse.** meshoptimizer can't refuse one edge and doesn't say which edges it collapsed, and the check has to replay them. Unskinned meshes still go through meshoptimizer, byte for byte as before.
- **One crate serves the tool, the check and the probe.** `deep-skin-simplify` runs natively in `deep-gpu` and as WebAssembly in the job. The check reads its own copy on its own input, so a tool that reports a kinder number disagrees with it.
- **Only edges the mesh has collapse, and onto a vertex it has.** Every level is then a prefix of one log over the input's vertices. A coarser level never undoes a finer one, and no level needs a vertex of its own.
- **The cost of a collapse counts the bends.** Beside the bind pose, each vertex carries the planes around it as they lie with each nearby joint turned. The joint rule alone doesn't stop a level from webbing: with it and no bends counted, the arm's elbow still missed by 15% of its length. A bend's distance counts half of one at rest: at full weight the bends took the triangles a face and a waist need.
- **A collapse that tilts a face off its normals waits.** The two rings of vertices along a joint's border can't merge, and where their outlines differ the silhouette steps in and out. The distance is too small for the cost to see, so the order of collapses adds the largest tilt between a moved face and the normals at its corners.
- **An `aware` level stops where its bend stops fitting.** When the level asked for would pass `error` posed, the job keeps the furthest one that doesn't, and the receipt holds the triangles it reached. `ignore` never backs off, so its failure names the joint that webs.
- **A seam moves as one.** Vertices at one place collapse together, each along its own edge, or not at all, so a texture seam or a material's border can't open. A chart never loses its last triangle.
- **The posed error starts from the bind error.** A level that is already wrong at rest can't look better by bending.
- **All of an item's levels draw from one pre-skin.** The skinner is keyed by the full mesh, and a level holds only its indices. Two levels in one frame, the camera's and the shadow's, skin the vertices once.
- **That pre-skin reads the full mesh's own vertices,** whichever level draws first. Tangents a file leaves out are derived from triangles, so a far level's few triangles would shade the near mesh wrong.
- **The level file holds levels alone.** Its first meshes are the levels in order, as an unskinned one's are, and the full mesh isn't among them. The skeleton and its clips stay, and a clip of morph weights plays on every level.
- **The check compares what bends a level, too.** Its joints, inverse binds, morph targets and morph clips have to be the input's, or a level measured right would still draw wrong.
- **A level is chosen by the larger of its two errors.** A character at rest draws the level it would need mid-stride, so nothing changes shape when it starts to move.
- **A `proxy` band on an item that bends is refused twice.** `deep_show` refuses it when a document or a patch is checked, so its writer hears of it; a render refuses it too, for a document no `deep_show` admitted. Both ask one rule in `lod.rs`.
- **A band other than `proxy` on a skinned item is still not read.** It wasn't before this issue, and a scene file's unskinned nodes would keep drawing beside it.
