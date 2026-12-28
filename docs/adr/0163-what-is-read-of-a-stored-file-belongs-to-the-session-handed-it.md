# 0163: What is read of a stored file belongs to the session handed it

Decisions in `crates/deep-canvas-scene3d/src/memo.rs`, `crates/deep-canvas-loop/src/scene.rs` and `crates/deep-physics-rapier/src/shapes.rs`, from #1616.

- **A stored file is read on the first frame that draws it, and not again.** Every part of a made car read and decoded the car's whole file on every frame. That was nine tenths of the time it took to lay a frame out, and a sedan's exported page showed about five pictures a second.
- **What was read belongs to `Labels`, not to the process.** A window, an export and a page each hold one `Labels` from frame to frame. The shading service, a glTF clip, foot plants and a probe that sees another moment start a fresh one each time, and `Labels::reading` hands all of theirs the same files. Kept for the whole process, the file one document read would also draw another document that was never handed it, and a check of that second document would pass with its file missing.
- **A check keeps the files of the last input it was given.** `evaluate` gets the whole input on every call and holds nothing between them. So what it read is kept beside the names and sizes of the files that input handed over, and is dropped when either changes.
- **A shape cut from a mesh is kept for the process, by the mesh's own hash.** The mesh has to be read to work out that hash, so a missing file is refused before a kept shape can be found.
