# 0105: a frame draws the same bytes each time

Status: accepted (#5607). The design states the rule under Determinism class and `export.fidelity` (`docs/canvas-primitives.md`): a frame is the same however it is reached, and an export draws each one twice and compares the hashes. The decisions below are why a 3D frame once broke it, and what an export says when one does.

## A see-through part shades each triangle alone

- **The GPU may shade two triangles that share vertices as one 2 × 2 block of pixels.** A screen-space derivative taken there is the difference between the two triangles' own values, not one triangle's slope. The shading takes such a derivative of the normal, to widen a highlight where a surface curves (geometric specular antialiasing).
- **Whether it does can change from one draw to the next.** On an Apple M5 Max the film of #4891 drew its frame 1550 in two ways, the odd one in 2 to 4% of its draws while the Mac was busy. The two differ only along the seam between two triangles of a glass jar's back wall, in a part of the seam that starts at the edge of a 32-pixel tile, by one step of a 16-bit color value.
- **Reading the pixel's barycentric coordinates stops it**, as a rule of the shading itself and not of timing. `own_triangle` in `crates/deep-scene3d-render/src/clear.rs` adds that input to the fragment entries that blend over a one-sample target, the only mesh passes where triangles were shaded together: elsewhere a `discard` or a written depth already keeps them apart. Counted on 28,668 pairs of pixels across an edge, 24,781 were shaded together with no such input and 3,035 with it, as many as with no vertex shared at all.
- **The triangle's index, the sample's index and the sample mask don't stop it**: each left the same 24,781 pairs. Vertices that aren't shared do, at up to six times the vertices.
- **A device without barycentric coordinates draws as before**: the web player, and an adapter that lacks `SHADER_BARYCENTRICS`. The input is added to the shader's text because a shader that names it doesn't compile there. It stands as an argument of its own: naga 30.0.1 drops it from a struct when it writes Metal.
- **A test can't wait for the odd draw, so it draws the jar both ways**: a jar must give the same bytes whether or not its triangles share vertices (`tests/glass_jars_unshared_5607.rs`).

## World text reads its glyph from the glyph's own corner

- **A glyph's place on the atlas page depends on what was drawn before it**, so a frame reached by a seek and by play holds the same glyph at two places. The bilinear weights came from coordinates that include that place, and rounded differently.
- **The fragment's place is counted from the glyph's own corner, in 1/256 of a texel**, the step the sampler filters by, and the corner is added after. The corner is a whole number of texels, so the weights are the same wherever the glyph sits.

## An export reads the record of failed buffers

- **An export draws outside a view, so nothing read the record of [0092](0092-a-failed-command-buffer-reads-through-a-carried-hal-patch.md) for it.** It now reads it after each frame's draw and hash and once after the last hash, in the first pass and in the second, and stops as `gpu_failed` with the failed buffer's label. A digest comes back a frame late, so the export keeps each frame's last submission and names the frame whose work failed.
- **The read comes before the comparison of hashes**, so a failed second draw says `gpu_failed` and not `export.fidelity`.

## A refusal says what differs

- **The comparison stays exact and the export still stops.** The issue gains `differs`, how many pixels of the two draws differ and the box that holds them, and `third`, which of the two a third draw repeats. They are evidence for whoever looks, and no third draw makes an export pass.
- **`differs` is null when the first draw's picture is gone**: without `readback` the export keeps only its hash, so the pixels are there only if the third draw repeats the first.
