# 0161: A shadow is looked up where the normals say the surface is

Status: accepted (#6313).

A smooth-shaded solid is drawn as flat faces, and its normals describe a rounded surface that lies above them. On the third level of #425's rock, two metres across, the two are up to 24 mm apart. A shadow map holds the faces. So a point on one face, moved out by a texel and a half of the map, a few millimetres, could still lie behind its own neighbour. The solid then threw a shadow on itself: a black streak with dots beside it, along the line where its own shadow starts.

Decisions in `facet.wgsl`, `local_lit.wgsl`, `tiles.wgsl`, `scene3d.wgsl`, `sun_plane.wgsl`, `path.wgsl`, `cascades.rs` and `shadow.rs` in `crates/deep-scene3d-render/src`, and in `rounding.rs`, `folds.rs` and `lod.rs` in `crates/deep-canvas-scene3d/src`.

## Where the lookup starts

- **At the middle of the samples the face covers in the pixel** (`middle_of_the_covered_samples`). At four samples a pixel a face can cover one sample and miss the pixel's centre. The centre's point then lies past the face's edge, inside the next face of a valley, and far off where the face is seen edge-on. The middle of the covered samples is always a point of the face. WebGPU fixes where the four samples are.
- **At the pixel's centre in a pass with one sample** (`ONE_SAMPLE`). A see-through solid is drawn with four samples, or with one once glass stands beside it, and its shadow must be the same.
- **Lifted along the face's own plane by the gap to the rounded surface (`facet_gap`).** Each vertex passes its height along its own normal, measured from the eye. Between the vertices that height runs above the face, and the difference is the gap. It is exact for a ball.
- **By the whole gap only on a face turned from the light.** It takes the whole gap at edge-on and beyond, and less and less up to a fifth of straight on, 11.5° (`FACET_GRAZES`). Elsewhere it is one shadow texel at most. Lifting every face by its whole gap shrank the shadow of a bar on the ball beside it. Up to a tenth, the fourth level of #425's rock kept one or two dots at 28 and 34 m.
- **And past the crease: 2 × the sine of the angle between the face and its normal × a texel (`NEIGHBOUR_TURNS`).** The map holds the neighbour in steps of a texel, and the more the two faces turn, the more of it reaches over the point.
- **Not on a face with a corner on an edge** (`sharp_corners` in `rounding.rs`). A mesh can share its normals over an edge: a box with eight corners does, and so does a coin once the simplifier has taken its bevel away. Such normals say round where the surface is not, and the lift let light creep over the edge onto the side turned from it. Each corner is judged where the mesh is made ready for the GPU, and a face with one such corner is looked up without either lift, live and in a final. A corner is on an edge where one of these holds:
  - A face leans more than 41° from the corner's normal. Two faces at a right angle lean 45°, a column of five sides 36° and a ball of 20 faces 37°.
  - A flat face leans more than 4° there. The edge turns the corner's normal, and the flat side beside it has no part in that. A face counts as flat where it bends eight times less than something else that meets the corner, such as a narrow bevel. It also counts as flat where another of its corners stands straight, within half a degree, to every face that meets it. That finds a side drawn in cells, of which only the outermost touch the edge.
  - On a coarse level, an edge's two normals say it bulges more than one and a half times what the level's error and the finest mesh's own bulges there allow. This is a level whose bevel is gone. The first rule can't tell there: it would take the lift from 16% to 48% of the faces of a rock's fifth level.
- **The corners are judged over the whole solid** (`RoundedAs` in `rounding.rs`). A coarse level, each part of a mesh that is split by material, and each primitive of a file's node are drawn as meshes of their own. By itself a flat side whose bevel has another material looks like a piece of a ball, so each takes its marks from the whole. The two sides of a seam count as one corner, also where a file's normals differ by a rounding error. The marks are made when a mesh first goes to the GPU, and what they were read from is let go then.
- **The corners are judged and not the pixel.** An earlier version read the mean lean of the three corners in each pixel. A flat side can have corners inside it that stand straight, and in the middle of such a side the mean was small and the light came back.
- **Terrain has neither lift.** Its normals come from the height map and are finer than its faces, so the height between them says nothing about a rounded surface. All its corners count as lying on an edge.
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
| **the same, and not on a face with a corner on an edge** | **3, 0, 0, 0, 0, 0, 0 (17)** | **1 (5)** | **37.0, 13.2, 4.1** | **1,054** | **98%** |

- The first covered sample is what a `centroid` input gives on an Apple GPU. It lies right beside whatever covers the rest of the pixel, and there that thing's shadow is, so thin shadows came out too strong.
- The pixel's centre, moved farther out the longer the way back to the face, left the thin shadows right and put white dots into dark grooves.
- An earlier version still moved the centre by a pixel and a half times the sine along the normal. It let light through a roof 2 cm thick onto the pipe under it, thinned the shadows in small hollows, and put dark dots on a ball that stands on a floor under a low sun. The tests hold a pipe under a thin roof for this reason.

And light on the sides turned from the sun, in pixels that a flat box or the finest coin leaves dark. The second box has four quads a side and a sun 5° behind the side seen. The third has a 2 cm bevel, its normals averaged by the angle of each face's corner as modelling programs do, and the same sun:

| | Box with eight shared corners, three views | Box of four quads a side | Bevelled box | A bevelled coin's first level |
| --- | --- | --- | --- | --- |
| As before, live | 0, 13, 74 | 131 | 204 | 592 |
| As before, in a final | 0, 0, 0 | 0 | 4 | |
| Every face lifted by the whole gap | 958, 2,811, 1,691 | 5,332 | 5,650 | 4,717 |
| The same in a final | 1,328, 3,248, 1,510 | 5,906 | 5,447 | |
| Not where the pixel's mean lean is large | 0, 13, 74 | 616 | 5,432 | 1,251 |
| The same in a final | 0, 0, 0 | 1,205 | 5,385 | |
| **Now, live** | **0, 13, 74** | **131** | **203** | **589** |
| **Now, in a final** | **0, 0, 0** | **0** | **4** | |

## A coarse level

- **Its folded faces are mended where the level is read or made** (`laid_flat` in `folds.rs`). The simplifier can fold one face over, so that it faces away from the sun while its normals face it. Such a step throws a real shadow onto the faces beside it. On one rock it was 5 mm high and its shadow 11 mm long: one pixel at 14 m and one at 25 m. Nothing the normals say takes that away. The edge the folded face shares with its neighbour is laid the other way across the two, if that brings both closer to their normals and leaves neither folded.
- **Folded means: at all three corners the face leans away from the normals, and by 0.4 (of a cosine) more than any face of the finest level does there.** So a hard edge of the finest level stays, and so does every fold that is in the file's own finest mesh. On twelve shapes no gear, step or plate changed. A rock had one to six edges turned a level, a wall of 81 × 81 points up to 49. The turned faces lie no farther from the finest mesh than the level's own error says.
- **Otherwise a level drawn alone is looked up as any solid is.** An earlier version lifted it by its own error at most. Now that the corners on edges are marked, that limit changed no pixel of a coin, a drum, a box, a rock or a ball at any level, live or in a final, and it is gone. Another version looked a level up nearer to the light by its error, a pixel at most. That took no more dots away than the mending does, and it took the shadow of whatever stands nearer than that. The ribbons lost their shadow in the one frame in which the wall behind them changed its level.
- **In a blend of two levels (#425) both halves are looked up nearer to the light, by the larger error of the two and half a pixel at most** (`facet_under_its_other_half`), for each stands in what the other casts. The lookup moves as the other half comes in: the whole way once that half has a quarter of the pixels, and not at all where the blend starts or ends. A blend toward a proxy far off its mesh still shows dots: 491 pixels on a rock whose proxy is 4.6 pixels off, where there were 4,681. A whole pixel would leave 646, and would take the shadow of whatever stands nearer than that in the middle of the blend.
- **Only where the two halves are different meshes** (`beside_another_level` in `lod.rs`). A half that blends into a box, a dot or a proxy made of the same level is looked up as it is alone. A box or a dot stands so far outside its mesh that a pixel doesn't help. The record says how far off the finest mesh the two halves are (`beside_the_tables` in `mask_code.rs`), and nothing for any other solid.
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

## How far the sun's maps reach

- **The last map goes on whenever the sun names no `shadow_far`** (`last_goes_on_past_its_end` in `cascades.rs`, `cascade_holds` in `sun_plane.wgsl`). Such a sun ends its maps at the farthest thing that casts, and its shadow faded over the last tenth before that end. On a floor that casts nothing the shadow stopped there, in a straight line across it. On a wall behind everything else it was always in that last tenth: the shadow of a box 80 cm before the wall let 28% of the light through, 37% at most. The sun's rays are parallel, so a point past the end still has its place in the last map. Only its depth lies behind the map's own end, and it is compared as if it lay there. A sun that names a `shadow_far` keeps its end and its fade.
- **Not only where something receives a shadow and casts none**, as an earlier version did. A level whose light takes another level casts none itself, so the shadow on the wall would have come and gone as the camera moved.
- **The end counts every element of a large array** (`farthest_culled_element` in `shadow.rs`). The GPU picks the elements of an array of more than 256 parts, and the end left them out. 300 posts on a floor that casts none threw no shadow at all.
- **A flat view's one map holds each casting mesh as far as it can shade what the view shows** (`in_view.rs` in `crates/deep-scene3d-render/src/shadow`). The map was fitted around a cube of one meter in place of each mesh, so a bar 8 m long kept 18 of the 3,704 pixels of its shadow. The cube still counts, so a picture whose meshes lie inside it keeps its bytes. The sun's rays are parallel, so what can shade a point stands at the same place across the light as the point does. The meshes are therefore cut to the strip the view shows, across the light, and count at any depth along it. Without that cut a mesh floor 400 m wide stretched the map over all of itself, and in a picture of 960 × 540 the shadows of the small things on it were off by more than a tenth of the light in 28,162 pixels. With it 1,183 differ, all on the shadows' edges: the map's texels are 9 mm wide there, where the things without the floor get 4 mm, and a pixel is 12.5 mm. The strip moves in steps of an eighth of the view, so the map stays the same while the camera moves a little.
- **A scene without any material keeps the map it had.** Its shadow is a filter of the effects module (#380) that reads one map fitted around the whole scene, and that map has faults of its own, listed under "What stays". Giving it the maps of a scene with materials would change what a shipped effect reads.

## A final's shadow ray

- **It leaves from the rounded surface where the face is turned from the light and its normal is not** (`rise` in `path.wgsl`). It used to leave from under such a face and end at the next one, so the lit side of every ball ended in a stair. Beside that line a ball of 32 segments was up to 7.1% of the full light darker than a round one under a sun, and a ball of 16 up to 11.2%. Now it is 0.5% and 2.2%.
- **There is no height on a face with a corner on an edge**, as in the live lookup.
- **It is aimed again at the same spot of the lamp.** Kept in its old direction from its new start, the ray passes beside that spot, and a ceiling the lamp is set in blocked it. Under such a lamp the ball of 16 was 9.5% too dark, 6.1% with the old direction, and is 1.0% now.
- **The height is measured at the hit, from its three corners.** Each corner's normal stands on a plane, and the point moves up to the mean of the three, weighted as the normals are. A flat face has no such height, so its pictures keep their bytes.
- **Hair, fog and the place where light leaves skin start as before.** A strand's light is worked out through the whole strand, fog has no faces, and skin is lit there by the face's own normal.

## What stays

- **A thing nearer to a face turned from the light than that face's gap throws no shadow on it.** The gap says how far the drawn face is from the surface it stands for, and nothing tells the two apart inside it. A trellis 2 cm off a tower of 48 sides, whose rounded surface stands up to 6 mm out, shades it with 58% to 86% of its true shadow under a sun, where it was 72% to 99%. Under a lamp, whose texels are wider than those 2 cm, 0% to 34% was left and nothing is.
- **In a blend, a thing nearer than half a pixel throws no shadow on either half.** In a frame of such a blend a net 2 cm off a wall lost 719 pixels of full light of its shadow, and loses 1,953 now. The same wall without the net had 790 pixels of dots, and has 14.
- **A solid whose corners lie on no edge is lit as the round one its normals describe.** A column of six sides, with one quad a side and its normals shared over all of them, gets light on a side the sun has just passed, where it was dark.
- **A round side keeps the stair it had where a hard edge leans all its corners.** Of 43,200 pixels 367 are dark on a cone's lit side, where there were 361; on a folded curtain 10,915 and 9,243, where there were 10,569 and 8,700; on a ball of six segments 4,722, where there were 4,623; and on a capsule of eight sides 1,402, where there were 1,372.
- **A level whose own error is a large part of the solid can still be lit past an edge**: its normals may bulge one and a half times as far as that error. Up to 10,248 pixels of a drum with a 3 cm bevel, 264 of a box and 6,634 of a coin are lighter on a coarse level than on the finest mesh. It was 10,252, 264 and 7,233.
- **Thin bars lose shadow where the light picks a coarser level of them**, which lies inside their surface: of a railing's, 83%, 63% and 36% is left at 3, 12 and 30 m, the same as before.
- An opaque part whose effect writes an alpha under 0.5 casts nothing, though its picture is solid (#446).
- Live ray shadows, which nothing turns on by default, start as before and keep the stair.
- Under a lamp's wide filter a thin pole's shadow splits into two or three lines, as before.
- **In a scene without any material** the one map is fitted around a cube of one meter for each solid. So the shadow of a mesh larger than that is cut, a mesh floor well under the ground plane has a dark band that nothing casts, and on a box floor of 100 m the shadows of small things blur and on one of 400 m they vanish. A round solid also has faint dots on itself and a ragged edge where its own shadow starts. All of it is as before.
