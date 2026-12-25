# 0120: A pass touches only the tiles it draws

Status: accepted (GPU audit of 2026-12-21, [measurements](../../reports/package-story-gpu-2026-12-21.md)).

On Apple's GPUs a pass that clears a big target and draws a small mark costs as much as redrawing the whole target. A pass that loads the target and draws only inside a rect touches only that rect's tiles; [0080](0080-a-gpu-time-is-read-on-a-frame-that-holds-something.md) had found the same of what a pass writes back. After that, the number of passes sets the cost.

- **Items that stay apart share their passes.** `crates/deep-groups-render/src/groups/levels.rs` gives each item the rect it `holds` and puts it one level above the highest item whose rect it meets. A level is one drawing of marks, one pass of fills and one composite. Items that overlap land on different levels, so they still draw in order.
- **A fill that reads coverage beyond its own pixel says how far.** `reads_past` in `crates/deep-effects-render/src/drawn/media.rs` grows the rect an item holds, so no neighbour's marks are ever in reach. Ink and wash read further today. A new fill that does too needs its reach there; without it, two close items can bleed into each other.
- **Some items still draw alone.** An item takes the old path when it needs a blurred copy of its coverage, a resist, linear light or another scope's effect. A level holds at most one item under a soft mask, because a drawing keeps a whole canvas of coverage for every mask it opens.
- **A shared target opens with what it held and each rect is wiped first.** The strip renderer's `Part` carries two rects: the one it wipes and owns, and the one its marks may paint.
- **The window draws only what touches the damage.** `Renderer::draw` in `crates/deep-shell/src/ui/render.rs` leaves out a primitive whose visible rect misses every damaged rect. Images and chrome effects always stay: the image pass uploads and lets go of textures, and an effect reads what is around it.
- **Text over a live 3D view uploads only its inked rows.** `Overlay` in `crates/deep-app/src/scene_view/painter.rs` cuts the picture into strips where rows with ink are at least 32 rows apart. Each strip keeps a clear pixel on every side, so its edges sample as the whole picture's did. If the strips cover more than half the picture, the picture goes up whole.
