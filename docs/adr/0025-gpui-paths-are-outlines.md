# 0025: GPUI paths are outlines

Status: accepted (#3502). From gpui-pre 0.3.11 a GPUI path is an outline that GPUI fills by its winding at each pixel; before, it was a list of triangles drawn under multisampling. Since #4382 deep-shell draws in GPUI's place, and the code below moved into it. The decisions below are how the app's own crates hand their geometry to an outline.

## Marks

- **A mesh goes as its triangles, each a closed contour wound one way, filled by the nonzero rule.** `crates/deep-shell/src/ui/marks.rs`, `path`. Contours wound one way fill their union, so the edges two triangles share cancel and the outer edges take GPUI's own coverage. A triangle that encloses no area adds nothing, and a mesh with no other triangle gives no path.
- **A stroke's strip is painted to its fringe, and covers a pixel by its distance inside the edge.** `crates/deep-shell/src/ui/marks.rs`, `paint_strip`. Each corner of a strip holds its distance inside the nearer edge (#140, criterion 6): above 0 inside the stroke, 0 on its edge, below 0 past it. The distance runs evenly over a triangle, so `path_fs` in `ui.wgsl` reads it at a pixel's centre, in device pixels, and covers the pixel by that distance plus a half, held between 0 and 1. GPUI took the edge's coverage from its winding, and the strip was cut at its edge for that; deep-shell draws a path's triangles at one sample a pixel, so the cut edge was jagged and a thin stroke's weight moved by up to a third of a pixel (#458, criterion 7).
- **A strip reaches 1.25 px past the edge.** `crates/deep-shell/src/ui/marks.rs`, `FRINGE_PX`. The coverage reaches 0 half a pixel past it.
- **A mesh, a glyph's outline and a stroke's two ends have no distance to read.** Their corners count as wholly inside, and their edges are covered by samples, as the next decision says.
- **deep-shell covers every path's edge at four samples a pixel.** `crates/deep-shell/src/ui/path_atlas.rs`, `Paths`, `lay_out` and `encode`. Before a frame's passes, each path's triangles draw into a tile of their own in one coverage atlas at four samples a pixel, each sample keeping the most any of its triangles gives it, and the atlas resolves to one coverage a pixel; the frame then draws each path as a quad that reads its tile, in paint order with the rest. Two triangles that share an edge cover each sample once, so no seam shows and no pixel is painted twice, and a strip's overlapping corners no longer paint twice either (#5703). One atlas pass a frame, rather than a pass of its own for each path, keeps a frame of many paths in one main pass.

## Text

- **A large glyph is its outline's rings, filled.** `crates/deep-shell/src/ui/label.rs`, `rings` and `outline`. A glyph past the atlas's size was triangles with an edge band for coverage; it is now the rings of its outline, and the band is gone, since the path's own samples cover an outline's edge.
