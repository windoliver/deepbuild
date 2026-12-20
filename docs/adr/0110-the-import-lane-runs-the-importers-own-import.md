# 0110: the import lane runs the importer's own import

Decisions in `scripts/import-lane.mjs`, `scripts/import-oracle/runner.gd` and `crates/deep-show/src/formula/imported.rs`, from #141.

- **One warm process, one editor import a fixture.** The lane starts the importer once and speaks JSON lines to our runner script inside it. The importer's scene import, with its settings, runs only as its editor's headless import step, so for each fixture the runner writes the glTF and an import file with the mapped settings into a fresh project folder and runs that step as a child of the warm process. Reset frees the loaded scene and moves on to a new folder, so no import sees another's files.
- **Settings are read back from the import file the step rewrites.** The sidecar's names map to the importer's, `bones_kept_as_nodes` inverted, and per-animation key optimization and compression are the animation player's settings, written for the one player each import makes and reported for each of its animations.
- **Bones are posed from the importer's own samples.** At each imported key time the runner sets each bone's local pose from the importer's track sampling and composes global poses down the bone parents itself, since the importer updates skeleton globals only inside a running scene tree, which a headless script doesn't have while it answers.
- **Nodes are matched by name.** The fixtures' node names are unique, and the importer keeps them, so the runner maps each imported node or bone to its glTF index by name. Bone attachments and collision shapes it makes are not nodes of the file and are left out.
- **Our side is the CPU.** `deep-show`'s `imported` call reads the same file with our skeleton code and answers parents, skins, bind worlds and worlds at the asked times, with no GPU. Physics on our side is the file's own OMI extensions, read by the lane.
- **A body node keeps no mesh.** The importer drops the mesh of a node that also carries an OMI body, so `parity/io/import-settings.json` puts the crate's mesh on a child node.
- **A document fixture is exported, then imported (#436).** A fixture naming `document` and `export: {profile, gltf}` is
  exported by `deep-show run` through one output of that profile, its `assets` put in the run's evidence store; the GLB
  is unpacked to one glTF file with its buffer inline, so the importer, a `set` twin's patch and the cache key see the
  same text as for a glTF fixture. A twin's `planted` exports again with that planted program; the unplanted export
  stays our side, and its receipt the levels' truth.
- **Document comparisons judge the import against the document (#436).** `physics` matches each body of the export's
  collision world, by the item of the same ID, with the imported body's type and its shapes in the importer's terms;
  `collision` wants one shape on, above or below the item's render mesh, no material, at the mesh's pivot and the body's
  pose within 1e-4 m; `lods` wants one level group an item, with the receipt's triangles; `root_motion` wants every
  joint of an `in_place` clip to end within 1e-4 m of its first key in the ground plane.
- **What the runner reads for those (#436).** A collision shape's material is that of a mesh the importer hangs under
  the collision shape, which is where a collision node's own drawn geometry lands; a node that holds a body or collider
  loses its own mesh. A level group is the meshes named `<name>_LOD<k>` under one parent, in `k` order. A collision
  shape's parent, missing from the reply's nodes, is taken from the file.
