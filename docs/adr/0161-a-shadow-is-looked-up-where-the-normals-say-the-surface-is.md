# 0161: A shadow is looked up where the normals say the surface is

Status: accepted (#6313).

A smooth-shaded solid is drawn as flat faces, and its normals describe a rounded surface that lies above them. On the third level of #425's rock, two metres across, the two are up to 24 mm apart. A shadow map holds the faces. So a point on one face, moved out by a texel and a half of the map, a few millimetres, could still lie behind its own neighbour. The solid then threw a shadow on itself: a black streak with dots beside it, along the line where its own shadow starts.

Decisions in `facet.wgsl`, `round.wgsl`, `local_lit.wgsl`, `tiles.wgsl`, `scene3d.wgsl` and `path.wgsl` in `crates/deep-scene3d-render/src`, and in `folds.rs` and `lod.rs` in `crates/deep-canvas-scene3d/src`.

## Where the lookup starts

- **At the middle of the samples the face covers in the pixel** (`middle_of_the_covered_samples`). At four samples a pixel a face can cover one sample and miss the pixel's centre. The centre's point then lies past the face's edge, inside the next face of a valley, and far off where the face is seen edge-on. The middle of the covered samples is always a point of the face. WebGPU fixes where the four samples are.
- **At the pixel's centre in a pass with one sample** (`ONE_SAMPLE`). A see-through solid is drawn with four samples, or with one once glass stands beside it, and its shadow must be the same.
- **Lifted along the face's own plane by the gap to the rounded surface (`facet_gap`).** Each vertex passes its height along its own normal, measured from the eye. Between the vertices that height runs above the face, and the difference is the gap. It is exact for a ball.
- **By the whole gap only on a face turned from the light.** It takes the whole gap at edge-on and beyond, and less and less up to a fifth of straight on, 11.5° (`FACET_GRAZES`). Elsewhere it is one shadow texel at most. Lifting every face by its whole gap shrank the shadow of a bar on the ball beside it. Up to a tenth, the fourth level of #425's rock kept one or two dots at 28 and 34 m.
- **And past the crease: 2 × the sine of the angle between the face and its normal × a texel (`NEIGHBOUR_TURNS`).** The map holds the neighbour in steps of a texel, and the more the two faces turn, the more of it reaches over the point.
- **Not where the corners lean like a hard edge** (`as_round_as_its_normals_say`). A mesh can share its normals over a sharp edge: a box with eight corners does, and so does a coin once the simplifier has taken its bevel away. Such normals say round where the surface is not, and the lift let light creep over the edge onto the side turned from it. The shader knows the mean of the squared sine between a face and its corners' normals. Up to 0.15 of it, about 23°, both lifts are whole, and from 0.3 on, 33°, there are none. A ball of twelve segments is under the first and takes both lifts whole. A ball of eight lies between the two and keeps a tenth of its dark spots. A ball of six is above the second and keeps them all.
- **Terrain has no gap.** Its normals come from the height map and are finer than its faces, so the height between them says nothing about a rounded surface.
- **A flat face stays where it is**, and so does a point a ray hits, which has no neighbours on the screen to measure from. Their pictures keep their bytes.
- **The texel and a half along the normal stays** (#1297). A bias by the normal's slope draws hatched stripes on the faces that graze the sun, because a face is steeper to the light than its normal says.

What each start does, on the rock of #425 at the level its size asks for against its finest form, on a ball of eight segments under a lamp in the shared map, on the shadow the finest rock throws into its own hollows, on ribbons 3 cm wide and 2 cm off a wall seen from 24 m, and on a grooved wall in a picture of 64 × 48:

| The lookup starts at | Rock at 4.5, 7, 9, 12, 16, 22 and 30 m: pixels too dark (levels of 255) | Ball: pixels too dark | Hollows' shadow at 4.5, 7 and 12 m | The ribbons' shadow, 1,050 in a picture four times as large | The grooves' shadow, against a picture eight times as large |
| --- | --- | --- | --- | --- | --- |
| the pixel's centre, as before | 28, 19, 12, 15, 16, 18, 14 (up to 98) | 3,883 (143) | 40.2, 14.3, 4.3 | 1,183 | 103% |
| the first sample the face covers, lifted by the gap | 3, 0, 0, 0, 0, 1, 0 (15) | 40 (15) | 38.4, 13.9, 4.5 | 1,739 | 98% |
| the same, and half a texel | 0 at each | 5 (8) | 26.0, 9.5, 3.0 | 1,665 | 99% |
| the same, and 2 × the sine × a texel instead | 3, 0, 0, 0, 0, 0, 0 (8) | 1 (5) | 37.5, 13.5, 4.4 | 1,732 | 99% |
| the pixel's centre, a pixel from the face at most, with that lift | 2, 2, 3, 0, 3, 3, 3 (39) | 1 (5) | 37.0, 13.3, 4.1 | 1,174 | 103% |
| the same, and farther out the longer the way back to the face | 2, 0, 0, 0, 0, 0, 0 (8) | 1 (5) | 36.8, 13.1, 3.9 | 1,156 | 12% |
| the middle of the samples the face covers, with that lift | 2, 0, 0, 0, 0, 0, 0 (8) | 1 (5) | 37.0, 13.2, 4.1 | 1,054 | 98% |
| **the same, and not where the corners lean like a hard edge** | **2, 0, 0, 0, 0, 0, 0 (8)** | **355 (43)** | **37.0, 13.2, 4.1** | **1,054** | **98%** |

- The first covered sample is what a `centroid` input gives on an Apple GPU. It lies right beside whatever covers the rest of the pixel, and there that thing's shadow is, so thin shadows came out too strong.
- The pixel's centre, moved farther out the longer the way back to the face, left the thin shadows right and put white dots into dark grooves.
- An earlier version still moved the centre by a pixel and a half times the sine along the normal. It let light through a roof 2 cm thick onto the pipe under it, thinned the shadows in small hollows, and put dark dots on a ball that stands on a floor under a low sun. The tests hold a pipe under a thin roof for this reason.

And light on the sides turned from it, in pixels that a flat box or the finest coin leaves dark:

| | Box with eight shared corners, three views | The same in a final | A bevelled coin's first level |
| --- | --- | --- | --- |
| As before | 29, 64, 96 | 0, 0, 0 | 780 |
| Every face lifted by the whole gap | 1,685, 3,048, 1,924 | 1,616, 2,959, 1,624 | 5,732 |
| **Now** | **10, 49, 96** | **0, 0, 0** | **1,498** |

## A coarse level

- **Its folded faces are mended where the level is read or made** (`laid_flat` in `folds.rs`). The simplifier can fold one face over, so that it faces away from the sun while its normals face it. Such a step throws a real shadow onto the faces beside it. On one rock it was 5 mm high and its shadow 11 mm long: one pixel at 14 m and one at 25 m. Nothing the normals say takes that away. The edge the folded face shares with its neighbour is laid the other way across the two, if that brings both closer to their normals and leaves neither folded.
- **Folded means: at all three corners the face leans away from the normals, and by 0.4 (of a cosine) more than any face of the finest level does there.** So a hard edge of the finest level stays, and so does every fold that is in the file's own finest mesh. On twelve shapes no gear, step or plate changed. A rock had one to six edges turned a level, a wall of 81 × 81 points up to 49. The turned faces lie no farther from the finest mesh than the level's own error says.
- **It is lifted no farther than its own error**, or a texel where that is more: the surface it stands for lies no farther off. The record carries that error (`off_the_finest` in `mask_code.rs`).
- **Otherwise a level drawn alone is looked up as any solid is.** An earlier version looked it up nearer to the light by its error, a pixel at most. That took no more dots away than the mending does, and it took the shadow of whatever stands nearer than that. The ribbons lost their shadow in the one frame in which the wall behind them changed its level.
- **In a blend of two bands (#425) both halves are looked up nearer to the light, by the larger error of the two and half a pixel at most** (`facet_under_its_other_half`), for each stands in what the other casts. The lookup moves as the other half comes in: the whole way once that half has a quarter of the pixels, and not at all where the blend starts or ends, so no shadow jumps there. Two halves of one shape take none. A box or a dot counts for nothing: it stands so far outside its mesh that a pixel doesn't help. A blend toward a proxy far off its mesh still shows dots: 1,321 pixels on a rock whose proxy is 4.6 pixels off, where there were 4,681. A whole pixel would leave 646, and would take the shadow of whatever stands nearer than that in the middle of the blend.
- **What casts the shadow stays as it was.** Moving the caster instead took the dots away as well, and each way of moving it took something else: see the table. A wall a meter from the camera and 60 m long has its middle at 30 m, so a caster has no single pixel to be moved by. The place that is being shaded has one.
- **The finest level, terrain and a flat face stay as they were.** Nothing was simplified there, or (#2017) the tiles must meet, or the face has no gap.
- **Where the light picks another level than the camera, that level still casts from inside its surface, along its normals** (#425). It stands out of the drawn surface by up to its error whichever way the light comes. A normal of no length moves nothing: such a vertex used to drop out of the map, and the shadow with it.
- **The light picks that level where the solid is nearest** (`shadow_levels` in `lod.rs`). It used to ask the shadow map that holds the solid's middle. Beside the camera the map is much finer, and there the level's error showed: in a shed 60 m long, seen from inside one end, a sunlit patch vanished from the floor. A solid whose middle no map holds still casts as it is drawn. A railing behind the camera is one, and its shadow falls into the picture close by.
- **A path-traced final casts from what it shows.** It draws no shadow map, so the size of one no longer picks its geometry. Before, a leveled solid's shadow in a final changed with the sun's `cascades` and `shadow_far`, and a leveled glass solid counted as one that casts none.

What each choice does on #425's rock, on five bumpy rocks under three suns at eight distances, in that shed, and to the shadow of those ribbons. The rows but the last were measured with the version before of the lookup. A dot is a pixel that only the coarse level darkens, by more than 5% of the full light:

| A coarse level | #425's rock at 14, 18 and 25 m: dots | Five rocks, 120 views: dots (pixels of full light) | Five rocks: own shadow lost, of 486 | #425's rock at 4.5 m: its hollows' shadow kept | The shed, sun on its wall and on its roof: pixels its coarse level gets wrong | The ribbons' shadow on a coarse wall |
| --- | --- | --- | --- | --- | --- | --- |
| casts as it is drawn, and is looked up as any solid is | 0, 2, 0 | 63 (4.5) | 64 | 63% | 0, 7 | 1,161 |
| casts from inside its surface, by its error | 0, 0, 0 | 0 | 198 | 0% | 307, 18,093 | 1,161 |
| casts from past itself along the light, by its error | 0, 0, 0 | 55 | 64 | 63% | 686, 7 | 1,161 |
| the same, by a pixel at most where it is nearest | 0, 0, 0 | 55 | 64 | 63% | 2, 7 | 1,161 |
| casts as it is drawn, and is looked up nearer to the light, by its error and a pixel at most | 0, 0, 0 | 55 | 64 | 63% | 0, 7 | 27 |
| **casts and is looked up as any solid is, its folded faces mended** | **0, 0, 0** | **32 (2.2)** | **61** | **63%** | **0, 7** | **1,174** |

## What a shadow map draws, and when it is drawn again

- **The copy that casts is never drawn as a see-through solid.** A half-transparent mesh was drawn twice, and so too dense, wherever its light picked another level.
- **A cutout lets light through where the picture shows nothing of it** (`cut_out` in `side_passes.wgsl`). Both passes compare the same number with the material's own cutoff: the alpha of its color, or the alpha its effect writes, times its item's opacity and its picture's alpha. Before, three kinds of cutout cast too much. One that had begun to fade cast whole. One with an effect lost the holes of its picture, even when the effect only set the roughness. And one whose effect writes an alpha was measured against 0.5 without its opacity, so it still cast after it had faded away.
- **What an effect cuts away or moves is missing or moved in every shadow, a see-through part's and a colored one included** (`shadow_cut` in `casters.rs`, `moved_out` in `op_vertex.wgsl`). Those two used to cast whole and from where the part stands at rest. A hole that an effect cuts inside a loop was missing from every shadow, for only the steps outside its loops were searched for one. On a part a skeleton poses, the colored shadow reads the part's place before the pose, as its picture does (`bound_out` in `op_bound.wgsl`).
- **An effect's alpha cuts holes only in a part whose material is opaque or a cutout** (`op_lets_light_through` in `op.wgsl`). The alpha of a blended part, or of glass, says how much light it stops and not where it is missing. The record says which of the two a part is (`ALPHA_CUTS_NOTHING` in `mask_code.rs`), because the renderer draws an opaque part as a blended one once it fades, and its shadow must not change by that. A cutout of glass is cut where its picture is.
- **A kept map's key names everything the map draws, and nothing it doesn't** (`hash_drawn` in `local.rs`). It left out whether a caster is the light's own copy and how far inside its surface it is drawn, whether the cutaway reaches it, a cutout's edge, opacity and picture, the time where an effect's tint of a colored shadow reads it, the arrays that an effect's cuts, offset or tint read, the camera where a hole or an offset follows it, the document's seed, and the seed a swaying plant leans by. Nor did it look inside an effect's loops: the effect crate's own walk finds what is read there now (`reads_behind` in `check/hit.rs` in `crates/deep-canvas-effects/src`). So a film kept the shadow of the frame before when only one of these changed, and a frame drawn alone did not. It also listed every light's copy in the scene, so a mesh that moved far off had the nearest map drawn again.

## A lamp's wide filter

- **Each sample is compared with the depth the face has there** (`lamp_depth_slope`). `soft: {method: pcf}` reads up to six texels across. A lamp's texels are wide, and a face it grazes changes depth by more than the bias between two of them, so a flat floor was hatched and a ball had rings. The sun keeps one depth for the whole filter: its texels are small, and its lookup is moved along the light for a flat face. The slope reaches the filter through `cast_slope`, which only a lamp sets, so the sun's filter is as it was.

## A final's shadow ray

- **It leaves from the rounded surface where the face is turned from the light and its normal is not** (`rise` in `path.wgsl`). It used to leave from under such a face and end at the next one, so the lit side of every ball ended in a stair. Beside that line a ball of 32 segments was up to 7.1% of the full light darker than a round one under a sun, and a ball of 16 up to 11.2%. Now it is 0.5% and 2.2%.
- **Its height has the two limits the live lookup has**: a coarse level's own error, and none where the corners lean like a hard edge.
- **It is aimed again at the same spot of the lamp.** Kept in its old direction from its new start, the ray passes beside that spot, and a ceiling the lamp is set in blocked it. Under such a lamp the ball of 16 was 9.5% too dark, 6.1% with the old direction, and is 1.0% now.
- **The height is measured at the hit, from its three corners.** Each corner's normal stands on a plane, and the point moves up to the mean of the three, weighted as the normals are. A flat face has no such height, so its pictures keep their bytes.
- **Hair, fog and the place where light leaves skin start as before.** A strand's light is worked out through the whole strand, fog has no faces, and skin is lit there by the face's own normal.

## What stays

- **A thing nearer to a face turned from the light than that face's gap throws no shadow on it.** The gap says how far the drawn face is from the surface it stands for, and nothing tells the two apart inside it. A trellis 2 cm off a tower of 48 sides, whose rounded surface stands up to 6 mm out, shades it about 5% less than before.
- **A coarse level whose bevel is gone is lit a little farther over the edge than before**, by up to its own error: see the coin.
- **Thin bars lose shadow where the light picks a coarser level of them**, which lies inside their surface: of a railing's, 83%, 63% and 36% is left at 3, 12 and 30 m, the same as before.
- An opaque part whose effect writes an alpha under 0.5 casts nothing, though its picture is solid (#446).
- Live ray shadows, which nothing turns on by default, start as before and keep the stair.
- Under a lamp's wide filter a thin pole's shadow splits into two or three lines, as before.
