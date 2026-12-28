# 0045: What the glTF import reads of a primitive, and what it refuses

Status: accepted (#1994).

## Strips and fans become lists where a primitive's indices are read

`crates/deep-canvas-scene3d/src/gltf/topology.rs`, `triangles`; `crates/deep-canvas-scene3d/src/gltf.rs`, `mesh`, `primitive`.

A strip's triangle k is its indices k, k + 1 + k mod 2 and k + 2 − k mod 2, and a fan's is k + 1, k + 2 and 0, the orders glTF gives, so every triangle keeps the file's winding. `mesh` (one node) and `primitive` (a scene) both call it after the indices are held to the positions, so a primitive with no indices is converted the same way. The shading check's reader, `primitives`, is unchanged: it still answers `mode` for a strip or a fan.

## Lines and points are listed, and a mesh of nothing else is refused

`topology.rs`, `left_out`, `mode_unread`; `gltf.rs`, `Imported::dropped_primitives`.

- Mode 0 is `mode/points`. Modes 1, 2 and 3 (lines, a line loop, a line strip) are `mode/lines`. A mode past 6 is refused, since glTF has none.
- `dropped_primitives` holds one `(<mesh>/<index>, input)` for each such primitive of a mesh the scene uses, in mesh and index order, once however many nodes use the mesh.
- A mesh with primitives and no triangles among them is refused with `mode_unread`, naming its first primitive, in `import` and in `mesh`.
- `deep-gpu`'s `view3d` puts the entries in `imports[].dropped` after the material entries, as `{primitive, input}`, and adds one `{item, what, primitive}` to `receipt.warnings` for each (`crates/deep-gpu-layer/src/textures.rs`, `imports`, `listed`).

## A refusal's code is read from the fault's text

`gltf.rs`, `code`.

A fault is text that starts with the path of the field at fault. `mode_unread` and `node_two_parents` follow that path in the text, as #2044 wrote the second, and `code` answers the one a fault carries, else `out_of_range`. The callers that refuse an item (`scene/scattered.rs`, `asset_scene` and `asset_mesh`; `textures.rs`, `imports`) refuse under it. A fault with a field for its code was not taken: `Fault` is the text every reader of the file returns, and callers in four other crates read it.

## An accessor with no bytes

`gltf.rs`, `numbers_in`; `topology.rs`, `read_by_import`.

- **Zeros.** An accessor with no buffer view reads as zeros. Its rows times its element's bytes may not pass `MAX_BYTES`, 64 MB, the largest asset read: a file's own bytes back no more rows than that, so an accessor that names no bytes gets no more. One past it is refused, naming the rows, the limit and the accessor.
- **Sparse.** The block's indices and values are each read through their buffer view and held to it as any accessor's rows are (#2044), then written over the rows read. An index at or past the accessor's count is refused, naming the index, the count and the accessor.
- **An extension's data.** A primitive that carries any extension, with an accessor that has neither a buffer view nor a sparse block, is refused, naming the primitive and its extensions: the extension holds what the accessor names, and zeros would draw a mesh the file doesn't hold. The refusal's code stays `out_of_range`. The design gives `extension_required` to a file that lists the extension as required, which #435 builds; this file may not list it.

## A nearest map

`crates/deep-canvas-scene3d/src/light.rs`, `MapSlot::nearest`, `map_slot`; `crates/deep-scene3d-render/src/maps.rs`, `sampler`.

The import writes `filter` on every map: `nearest` where the sampler's magFilter is 9728, else `linear`. Only the magnification filter is kept, as the design says; minification and mips stay linear. A nearest map's sampler has an anisotropy of 1 whatever its `filter_taps`, since wgpu refuses a sampler with more unless all three filters are linear. `map_slot` refuses a `filter` that is neither word at its field.
