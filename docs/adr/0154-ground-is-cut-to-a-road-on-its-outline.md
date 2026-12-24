# 0154: Ground is cut to a road on its outline

Decisions in `crates/deep-canvas-scene3d/src/road/` and `crates/deep-canvas/src/heights.rs` (issue #5991).

A road and the ground under it are two items that share a surface. A 1 m plate can't follow a 7 m road by its samples alone: a cell half under the road slopes from the road's height to the hill's, so it rises over the road's edge or falls away from it.

- **The plate keeps its samples and gains the road's outline.** Samples under the road take its height less the skin. The two triangles of a cell the outline crosses are split along it, so the ground stops at the road's edge and meets it there. A plate that meets no road is byte for byte what it was. A tile that holds a split cell draws at full detail.
- **The ground hangs a 5 cm hem along a road.** The road's edge is one long line and the ground's is many short ones, so rounding leaves cracks thinner than a pixel, and the sky shows through them. The hem stands behind each crack in the ground's own color.
- **The split is kept beside the samples, never among them.** Its points come after the samples in the mesh and are listed apart on the row, so whoever reads a plate's samples by row and column still can.
- **Every reader takes one surface.** Drawing, picks, `rest_on`, tracks, cover and the geometry audit read the same cut ground from one place. A height-field shape can't hold a split cell, so a body on met ground stands on a `mesh` shape built `from` the plate.
- **A plate is keyed on what it reads.** Its key holds the keys of the road pieces that cross it or change a sample of it, not the road's params, so an edit 10 km away doesn't rebuild it.
- **Segments are cut at the curve's own spans.** A cut at an even share of the length would move every segment when one point moves. A cut at a share of the spans moves nothing but the segments that hold the point. When a segment would then pass its length, the cut falls on the nearest half, quarter or finer share that keeps to it.
- **A road's audit solids go straight down.** Each top triangle is a prism 0.3 m deep. Two parts that meet share an upright plane, so they overlap by nothing in a bank or on a grade, where solids square to the surface would cross.
- **A junction's underside copies its paving, 0.3 m lower.** A plain cover from corner to corner rises through the asphalt where a junction lies on a grade; it casts a shadow there and would lift a wheel.
- **A road marks its own parts.** One item holds lines with tags and lines without, so one mark on the item would be wrong for some of it. The marks come from the build: a part is `documented` only when each line it is made of gave its width.
