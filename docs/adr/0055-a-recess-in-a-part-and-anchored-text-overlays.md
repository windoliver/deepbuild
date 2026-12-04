# 0055: A recess in a part, and anchored text overlays

Status: accepted (#2511).

## What it governs

`crates/deep-canvas-scene3d/src/recess.rs` (`Recess`, `cut`, `opened`, `lining`, `floor`), `crates/deep-canvas-scene3d/src/inset.rs` (`drawn_density`, `proxy_auto`), `src/inset/schema.rs` (`schema`), `src/placing.rs` (`against`), `crates/deep-canvas-scene3d/src/scene.rs` (`placed`), `src/scene/leader.rs` (`read`, `inside`), `src/scene/texts.rs` (`laid`, `SIZES`, `FONTS`), `crates/deep-canvas-scene3d/src/views.rs` (`placed`) and `src/overlay.rs` (`End`, `leader_picture`).

## Decisions

- **A recess is cut into the part's own mesh.** `recess::cut` replaces the owner solid's mesh for the frame: each of its triangles that lies flat on the face's plane, from 0.2 mm proud of it down to the recess depth, is clipped against the opening at its own height, and four walls and a floor in the part's own material are appended. The opening is the window grown by `bezel` at the face and by nothing at the depth, so the walls lean out. The content's window quad then sits on the floor as a flush one sits on a face. A cut in geometry was taken over a cut in shading because the `depth` target, shadows and ambient occlusion read geometry.
- **What a recess can't cut is refused at `recess`**: an owner with no built mesh, or whose mesh carries typed attributes, a sway, a cycle, a terrain's normals or a horizon. A cut owner draws without its levels of detail, and its tangents are made again from its texture coordinates.
- **The cuts run after every inset's face is read**, so two insets on one part read the same face.
- **`px_per_unit: {"proxy": "auto"}` takes the density the frame draws the window at**: the frame's px per metre at the window's centre at t, raised to the next power of two, so the content is rastered again only when its drawn size doubles or halves. A window behind the camera takes the density a missing `px_per_unit` takes.
- **Every param of `inset@1` is in the `shading` class.** An inset builds no mesh of its own through a build node; the scene reads it each frame. Its sweep sets `view` beside the fixture's `content`, which the check admits and a draw refuses, since one inset holds content or a view.
- **One placement serves frame, text and controls overlays**: `scene::placed` reads `anchor` (a side word, or an item's point), `offset`, `margin`, `hide` and `leader`. With a leader the anchor that decides hiding is the leader's target; with none, an overlay anchored to an item's point hides while that point is outside the safe frame, an `overlay.frame@1` included, as the design's `hide: off_frame` default says. A `margin` that is no number at or above 0 is refused for every kind.
- **A text overlay with no `anchor` and no `below` keeps its place in the stack** from (12, 12) px, as readouts and a card's lines had it.
- **`role` sets the size**: `eyebrow` 11, `title` 18, `caption` 13, `readout` 13, `hint` 11 px; an explicit `size` wins, and a run's own `role` sets that run's. `font` is one of the bundled faces, `body`, `mono` or `math`. A run's text is filled as a template is.
- **`max_width` breaks lines at spaces**, a word longer than the width on a line of its own. Runs of several sizes share a baseline.
- **`below` names a text or controls overlay** and puts this one 4 px under it, their left edges aligned; it wins over `anchor`, and an overlay below a hidden one hides with it.
- **`overlay.controls@1` draws each named control's `label` as a line of text.** A press on a line isn't read yet; Tab and Enter reach every control as before.
- **A dashed leader runs 4 line widths on and 3 off; an arrow is a filled head 4 line widths and 3 px long.**
- **A view overlay with no `anchor` is `se`**, so the base's bottom right corner and an anchored rect are one rule (`placing::against`).
