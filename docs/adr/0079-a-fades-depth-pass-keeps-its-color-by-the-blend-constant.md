# 0079: A fade's depth pass keeps its color by the blend constant, and the web player says what its GPU refused

Status: accepted (#4744).

## The depth pass

- **A fade's depth pass writes its color through a blend that keeps what is there.** `KEPT_BY_CONSTANT` in `crates/deep-scene3d-render/src/clear.rs`: source times the blend constant plus the target. The geometry pass never sets a blend constant, and WebGPU and wgpu start every pass at 0, so the color target is unchanged and the pass writes only depth, as it did with its color write mask empty.
- **Why not an empty write mask or a zero source factor.** Either tells Apple's GPU compiler, through the pipeline's fragment key, that the fragment's color is dead. In Chrome on Apple silicon (Tint's MSL), the compiler then crashes in its dead-code pass (`MTLCompilerService`, `llvm::PHINode::removeIncomingValue`) on the shading the depth pass runs, and the pipeline fails with `XPC_ERROR_CONNECTION_INTERRUPTED`. A material operator's pipelines make their fade pair eagerly, so every operator failed there; a faded solid failed the same way. The blend constant is dynamic state, so the compiler keeps the color, and the pipeline builds.
- **Why not a depth-only entry.** The depth pass must discard exactly what the color pass discards: the cutaway, the cap, back faces, a mask's alpha with its maps, a band's mask and an operator's alpha. Running the same entry keeps that true by construction; a second entry would have to be kept in step by hand.
- **The per-pixel pass keeps its empty mask.** `oit_fs` writes the fragment lists from its own code, so its color isn't dead and it builds.

## The player's GPU errors

- **The web player listens to its device's uncaptured errors itself.** `crates/deep-player/src/gpu.rs` installs its own handler after the renderer's device is made, keeps each error's kind and text, and fires `deep-gpu-raised` on the window. The renderer's own handler, which the native app reads, has no reader in the player.
- **Each error the browser raises is named once.** The element reads them on that event and in `probe()`: `probe().raised` gains `{gpu: <kind>, error: <first line>}` for each distinct one, and the page shows one notice of kind `gpu_error` over the canvas naming the first. A pipeline that fails to build is an `internal` error there, so a black canvas never goes unexplained.
