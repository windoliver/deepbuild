# 0090: active edges on static meshes and heightfields

Status: accepted (#4037). The design states the fields under Shape and the clamp under World and backend `physics.world@1` (`docs/canvas-primitives.md`); the decisions below are the ones written nowhere else.

## Where the flags come from

- **An edge is a pair of corners, matched by their f32 bits, in the shape's frame as the engine built it.** `crates/deep-physics-rapier/src/active_edges.rs`, `edges`. A mesh's triangles come from the engine's mesh, a heightfield's from its cells, each wound to face up. Two triangles share an edge only where their corners are the same numbers, so the flags never depend on a tolerance.
- **One face: active. Three or more: active. Two: active when the turn between their normals is convex past `active_edge_angle_deg`.** The turn is the angle between the two normals, in pinned math (`deep_canvas::ops`), signed by whether the second face's far corner lies under the first face's plane. A boundary edge has nothing to clamp to, and a non-manifold one no single neighbour, so both keep the engine's normal.
- **With `enhanced_internal_edge_removal`, a static body's mesh and heightfield uses are one set of triangles in the body's frame.** `Edges::of`. A use that turns it off is its own set. Each triangle keeps its own shape's angle.
- **The `active_edges` call reports a shape on its own, in its own frame.** The flags across shapes are a body's, and the call answers per shape.

## How a contact is clamped

- **In the world's contact hook, not in the engine.** `Edges::clamp`, run by `Hooks` before the belts' hook. The engine has its own internal-edge fix, but its edge normals live in a field only the engine's crate can write, with no angle of ours; patching the vendored engine would move the carried-crate digest, which is in every bake's key, so every bake record would change. The hook changes only worlds with a static mesh or heightfield.
- **A contact on a clamped triangle whose normal leans furthest towards an inactive edge takes the face's normal.** The lean of an edge is the normal's part along the in-plane direction out of the triangle across that edge. A contact more than 120° from the face comes from behind it and is left alone. Each solver contact's distance is taken again along the new normal, keeping its skin.
- **A collider under the hook is never under the engine's contact reuse.** The engine finds a hooked pair's contacts at every step (#2317), so a mesh's contacts are found fresh at each step.
- **A mesh is built from its triangles in one order.** `canonical`: each triangle turned to start at its least index, which keeps its winding, then the triangles sorted by index; the vertex list stays as written. A shuffled triangle list builds the same engine mesh, so its bakes are the same bits. Leaving vertices in place keeps each triangle's corners in the order a mesh already written that way gives them, so ray hits on such a mesh keep their merge-base bits (#4363).
- **The planted `active_edges_unclamped` is #2238's untreated seam.** Interior edges left untreated means both treatments off: no clamp under the hook and meshes and heightfields built without the engine's own internal-edge fix. With either still on, a cube on the 20-triangle floor glides and a twin proves nothing, so `active_edges_unclamped` and `seam_edges_untreated` plant the same thing. The flags it reports are the same as the real program's.
