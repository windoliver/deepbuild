# 0150: A camera holds an item in a depth of its own

Status: accepted (#6000).

A held item keeps every pixel it has whatever stands before the camera, and still takes the scene's light where it is in the world.

- **It is one more pass of the main renderer.** `held_items.rs` draws after the scene, its see-through parts, its hidden views and depth of field, into the same sampled color, IDs and depth. The depth is cleared first. A renderer of its own would hold a second set of targets, shadow maps and probes for the same light.
- **Its layers never join the scene's.** `Scene::held` stands beside `Scene::layers`, in the camera's frame. Shadow maps, mirrors, probes, rays, the framing checks and the exports read `layers`, so each leaves held items out without asking. What makes a drawing ready (maps, operators, skins, fonts) reads `every_layer`.
- **The far end is the value the depth clears to.** The clip is the one a camera with the held near plane has, so an item held at the camera's own `fov` has the bytes it has as a plain item. A clip that ended at `depth[1]` would move every depth by a rounding. Clearing to the depth of `depth[1]` hides what lies past it with no change to a shader.
- **It leaves its depth where it covers.** After the pass, the resolved depth and IDs hold the held item's nearest sample. Labels, particles and drawn effects test that depth, so none of them shows through it.
- **Status shows through it.** A held item must not hide a failing part, so while a status outline shows, the pass keeps a copy of the scene's depth and the outline tests that.
- **Depth of field moved to the end of the geometry stage.** The view that draws the canvas and its snapshots orders passes by place, order and name. Depth of field stood in the effects stage at the order of the drawn surfaces and the ground grid, whose names sort first. They had read the sharp picture by then, and the blur was lost. Its new place also puts it before the held pass, so a held item stays sharp.
- **A module can read a whole document for its rules.** The core's rules go by an item's kind. `held` stands on an item of any kind and on a collection, so no rule of a kind sees them all, and an extension can't add one that does. `Registrar::document_rule` is that one addition to the core.
