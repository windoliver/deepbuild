# 0155: A look's hand and ruled paper join the finished frame

Status: accepted (#2439).

A look's `rules`, `margin`, `spine`, `grid` and hand-drawn `lines` now draw. These are the choices that took, in `crates/deep-canvas-drawn/src/hand.rs` and `crates/deep-canvas-marks/src/hand.rs`.

- **One step makes them, after the frame is built.** Each path that turns a 2D frame into pixels hands its finished draw list to the same step: the live window, `film2d`, a still, an export, a snapshot, the app's panel, the web player, and the app's 2D items over a 3D scene. A step in one renderer would leave the others flat, which is the fault the issue reported.
- **The step stays out of the frame's own operator.** `marks2d.frame` rebuilds only what an edit changed, and layout checks read its shapes. A stroke that wobbles inside it would move a check's reading of where a line lies, and a boil would rebuild every layer 8 times a second.
- **Points move along the path's length.** A point's offset comes from the document's seed, the item, the pass and the length drawn so far. A stroke that draws on keeps the part already drawn, and a camera scales the drawing without redrawing it.
- **Ruling is lines, not a texture.** Lines stay sharp at any zoom, reach the PDF as paths, and cost one mark for each kind. Lines closer than 4 px fade out by 2 px, because a page seen from far away would otherwise be a gray wash.
- **The paper joins only an opaque picture.** An export with alpha has no ground, so it has no ruling either. The paper is a layer named `#paper`, which no document can name.
- **The app's panel lays each page's lowest layer on its paper.** The hub hands the app each 2D layer as a picture with no ground, so a ruled page there had neither its color nor its rules. The lowest layer of a document now carries both, and a layer above it stays clear. It is the document's lowest layer, not the panel's: every session's page shares one panel in the hub, and the app draws each page alone, so a second page would lie on nothing. `Renderer::prepare` draws the hand and keeps the page, so a snapshot, the window and the panel take them from one place.
