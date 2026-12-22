# 0132: A final draws colored glass, patterns and stretched highlights

Status: accepted (#6284).

A final and the real-time frame read one material, so they have to agree on what it looks like. The path tracer had no place for three of a material's fields. These are the choices that adding them took, in `crates/deep-scene3d-render/src/path*`.

- **Glass takes its color where light goes in.** A pass through a part crosses two faces, and the real-time lobe multiplies by the base color once. So a path takes the color at the face it enters and none where it leaves. Taking the square root at each face would read the pattern or map at two places, and would give the wrong color to a path that ends inside. Reflection off the glass stays uncolored.
- **A far pattern is its mean.** A pattern is a function of a point, with no mip levels to read. Its detail fades to its mean tone and roughness while the hit's footprint grows from one of its largest cells to two. `PATTERN_MEANS` in `path/uses.rs` holds the means, and a test compares them with the patterns themselves.
- **The stretched lobe is the one the raster draws, with its own sampler.** It has two widths, one along the brushed direction and one across it. The path draws a visible normal of that lobe and reports its pdf.
- **The light a stretched metal's single scatter loses comes back as one gain for the view.** A round metal gives it back as a second, broad lobe (ADR 0112, "A rough metal keeps a visible-normal draw"). Under a stretched highlight that broad lobe shows as a round glow: a ball at roughness 0.4 and strength 0.9 spreads its highlight 1.7 times as long as wide, where the real-time frame reads 3.1 and a walk over the facets, with every bounce followed, 2.9. The gain leaves the shape alone (3.1) and gives back the light to within 2% of the walk's total.
- **The energy tables are read at one width.** They're made for round lobes. A stretched one reads them at the power mean of its two widths (exponent 1.7), at the angle the lobe itself sees. Over 1,920 cases that is off by 1.4% for a white metal and 0.5% for the base under a stretched dielectric, both root mean square.
- **A bent coat has its own frame.** An operator's `coat_normal` turns directions into that frame for the coat's lobe alone, so the base keeps its normal.
- **Stretched glass stays out.** Glass keeps a round highlight (#3143), and the receipt lists the part under `drawn_without`.
- **Each feature is a constant in the program.** As in ADR 0128, code that no part of the scene uses still slows every ray. `Uses` in `path/uses.rs` reads the scene's parts and switches off what none of them asks for, so white glass, plain colors and round highlights compile to the program they had.
