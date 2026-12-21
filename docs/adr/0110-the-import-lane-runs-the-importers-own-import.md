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
  stays our side, and its receipt the levels' truth. Its `gltf`, when given,
  names the exported file, which exists only in the run; the settings sidecar sits beside that path, as for a glTF fixture.
- **Document comparisons judge the import against the document (#436).** `physics` matches each body of the export's
  collision world, by the item of the same ID, with the imported body's type and its shapes in the importer's terms;
  `collision` wants one shape on, above or below the item's render mesh, no material, at the mesh's pivot and the body's
  pose within 1e-4 m; `lods` wants one level group an item, with the receipt's triangles; `root_motion` wants every
  joint of an `in_place` clip to end within 1e-4 m of its first key in the ground plane.
- **What the runner reads for those (#436).** A collision shape's material is that of a mesh the importer hangs under
  the collision shape, which is where a collision node's own drawn geometry lands; a node that holds a body or collider
  loses its own mesh. A level group is the meshes named `<name>_LOD<k>` under one parent, in `k` order. A collision
  shape's parent, missing from the reply's nodes, is taken from the file.
- **A fixture's profile picks its importer (#436).** `godot`, or no profile, is the lane's own importer and runner
  script. Any other free profile goes to the private runner (`DEEP_PRIVATE_RUNNER`, else `~/.deepbuild/private-runner`),
  or the folder and variable an acceptance manifest given as `--manifest` names under `runners.private`,
  started from its `serve.mjs` once a run and stopped by its PID: `GET /report` lists its tools, and the file goes to
  `POST /<name of the profile row's check.tool>` with the row's `import` options. A missing runner, or a runner without
  that tool, is a BLOCKED row and one ask naming it; a profile whose check waits for a decision is asked for its missing runner or
  tool the same way, and with both in place is BLOCKED with no ask and never imports, since the decision is asked where
  the claim is judged. The importer's reply is the row's `oracle.evidence`.
- **Settings come from the sidecar, else from the profile (#436).** The lane's own importer takes the sidecar beside the
  file when there is one, else the profile's `import`; the private runner's tool always takes the profile's `import`.
  Each option sent must come back as applied, and per-animation options are compared only when sent. A clip compared
  with no bake rate is compared at the importer's own key times.
- **File comparisons judge the import against the file (#436).** `lods` wants each group of `<name>_LOD<k>` mesh nodes
  in the file to import as one level group with the file's triangles, and fails a level node that draws no mesh;
  `materials` wants the materials the import made to be the ones the file's meshes draw with; `log` fails any line
  holding `Error`, `ERROR` or `Traceback`; `loop` wants each clip whose name ends in `-loop`, `_loop`, `-cycle` or
  `_cycle` to import looping, found under its name or with that suffix stripped. A file holding nothing a comparison
  judges makes it INVALID, never a PASS.
- **Placement is read in the reply's frame (#436).** Both replies give each node's world matrix and each mesh node's
  bounds in a frame whose up is +Y: the runner script's is the importer's own, the private runner's is glTF's. The
  importer's forward axis in that frame is the profile's `front` turned by the least rotation taking its `up` to +Y,
  and a fixture's `expect`, in the document's frame and metres, is placed by the turn about +Y taking +Z to that axis
  and scaled by the profile's `units`. `units` measures the item's height over its mesh bounds, `front` the angle of its
  `expect.front` under its world matrix from that axis, `pivot` its origin from `expect.pivot_m`, and `sockets` each
  socket node's form, position and turn about up; each comparison carries what it `measured`.
- **The import log is plain text (#436).** The runner script strips terminal escapes and control characters other than
  newline and tab from the editor import's output, since the reply is one JSON line and the importer leaves them raw.
- **Names are matched as the importer cleans them (#436).** The importer turns `/` and `:` in a bone name, and every
  character a scene node can't hold in a node name, into `_`, so the runner also maps each file name through those
  same two cleanings; an exported item's bones, named `<item>#<path>`, map to their glTF indices again.
