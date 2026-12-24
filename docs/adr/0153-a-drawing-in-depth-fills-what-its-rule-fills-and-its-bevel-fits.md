# 0153: A drawing in depth fills what its rule fills, and its bevel fits

Status: accepted (#6326, found while drawing a road sign).

Extruded text lost strokes: "+" was missing, "f" and "t" had no crossbar, and "$" read "S". A bevel left holes in thin letters and took the whole far face off a box whose bevel was as wide as its corners were round. Decisions in `shade/outline.rs`, `geom.rs`, `builders.rs` and `builders/bevelled.rs` of `crates/deep-canvas-scene3d/src`, in `outline.rs` of `crates/deep-canvas/src` and in `outline_sources.rs` of `crates/deep-canvas-marks/src`.

- **Contours that cross or touch merge before anything is built.** A font draws "+" as two bars that cross. Each contour was resolved alone, and one whose middle lay inside another was dropped. Every side is now split where it meets another, and only the pieces with fill on one side stay. Giving each contour a solid of its own would be simpler, but it leaves walls inside the part, which glass shows and a path tracer counts.
- **Each glyph, path and SVG merges alone.** Letters that touch stay parts of their own, so a document can still give one letter its own material.
- **A line of a title is 1.3 times its size, not rounded.** Flat text rounds a line's height to whole pixels. A title's unit is the meter, so the same rounding put the lines of a small title on top of each other.
- **A side that the bevel eats up vanishes.** The far face was made by moving each corner in on its own, so a side shorter than the bevel turned round and the face folded over. Its two corners now meet in one, which moves on between the sides beside it.
- **The corner of a notch moves at most as far as a right angle's.** That is √2 times the width. Merged strokes meet at sharper angles than a font draws, and there the corner ran through the stroke behind it.
- **A bevel too wide for a part narrows.** A plain bar thinner than two bevels was refused, and any other thin shape got a broken face. Refusing them all would refuse whole titles: at 3% of the size, 17 of the body font's 94 printable characters are too thin somewhere. So each closed part takes the widest bevel it holds, to within 1/256 of what was asked, and in one title an "m" can have a narrower bevel than the "I" beside it.
- **A width holds when no two sides of the far face cross or touch.** Cutting the face into triangles and comparing areas is the plainer test, but it took 18 s for a grille of 20 by 20 bars, and this takes 2 ms. The test is made 0.4% wider than the bevel, so the face never ends in a line.
