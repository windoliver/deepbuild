# 0153: A shadow is looked up where the normals say the surface is

Status: accepted (#6313).

A smooth-shaded solid is drawn as flat faces, and its normals describe a rounded surface that lies above them. On the third level of #425's rock, two metres across, the two are up to 24 mm apart. A shadow map holds the faces. So a point on one face, moved out by a texel and a half of the map, a few millimetres, could still lie behind its own neighbour. The solid then threw a shadow on itself: a black streak with dots beside it, along the line where its own shadow starts.

Decisions in `facet.wgsl`, `local_lit.wgsl`, `tiles.wgsl`, `scene3d.wgsl` and `path.wgsl` in `crates/deep-scene3d-render/src`, and in `lod.rs` in `crates/deep-canvas-scene3d/src`.

## Where the lookup starts

- **At a point the face really covers.** At four samples a pixel a face can cover one sample and miss the pixel's centre. The centre's point then lies on the face's plane but past its edge, inside the next face of a valley. The vertex shader now hands over a second copy of the place, read at a covered sample (`covered`). The packed color gave up its slot for it and moved into a spare one, so the count of inputs stays at the 16 the web allows.
- **Lifted along the face's own plane by the gap to the rounded surface (`facet_gap`).** Each vertex passes its height along its own normal, measured from the eye. Between the vertices that height runs above the face, and the difference is the gap. It is exact for a ball. The height and the normal are read at the covered point as well.
- **By the whole gap only on a face turned from the light.** It takes the whole gap at edge-on and beyond, and less and less up to a tenth of straight on (`FACET_GRAZES`). Elsewhere it is one shadow texel at most. Lifting every face by its whole gap shrank the shadow of a bar on the ball beside it.
- **And past the crease: 2 × the sine of the angle between the face and its normal × a texel (`NEIGHBOUR_TURNS`).** The map holds the neighbour in steps of a texel, and the more the two faces turn, the more of it reaches over the point.
- **Terrain has no gap.** Its normals come from the height map and are finer than its faces, so the height between them says nothing about a rounded surface.
- **A flat face stays where it is**, and so does a point a ray hits, which has no neighbours on the screen to measure from. Their pictures keep their bytes.
- **The texel and a half along the normal stays** (#1297). A bias by the normal's slope draws hatched stripes on the faces that graze the sun, because a face is steeper to the light than its normal says.

What each step does, on the rock of #425 at the level its size asks for against its finest form, on a ball of eight segments under a lamp in the shared map, and on the shadow the finest rock throws into its own hollows:

| The lookup starts at | Rock at 4.5, 7, 9, 12, 16, 22 and 30 m: pixels too dark (levels of 255) | Ball: pixels too dark | Hollows' shadow at 4.5, 7 and 12 m |
| --- | --- | --- | --- |
| the pixel's centre, as before | 28, 19, 12, 15, 16, 18, 14 (up to 98) | 3,883 (143) | 40.2, 14.3, 4.3 |
| the covered point, lifted by the gap | 3, 0, 0, 0, 0, 1, 0 (15) | 40 (15) | 38.4, 13.9, 4.5 |
| the same, and half a texel | 0 at each | 5 (8) | 26.0, 9.5, 3.0 |
| **the same, and 2 × the sine × a texel** | **3, 0, 0, 0, 0, 0, 0 (8)** | **1 (5)** | **37.5, 13.5, 4.4** |

A first version kept the pixel's centre and moved it by a pixel and a half times the sine along the normal. It took the streak away too, and was wrong in three ways: it let light through a roof 2 cm thick onto the pipe under it, thinned the shadows in small hollows, and put dark dots on a ball that stands on a floor under a low sun. The tests hold a pipe under a thin roof for this reason.

## What a coarse level casts

- **A coarse level casts from past itself, away from the light, by its error** (`resolve` in `lod.rs`, `away_from_the_light` in `facet.wgsl`). The simplifier can fold one face over, so that it faces away from the sun while its normals face it. Such a step throws a real shadow onto the faces beside it. On one rock it was 5 mm high and its shadow 11 mm long: one pixel at 14 m and one at 25 m. No change of where the lookup starts takes that away. Moving the caster along the light does, because a step lies closer to what it shades than the error. The rim of a hollow lies farther, so the hollow keeps its shadow. The error is at most a pixel of the screen, so a shadow on another solid starts at most that much later.
- **Where the light picks a coarser level than the camera, that level still casts from inside its surface, along its normals** (#425). It stands out of the drawn surface by up to its error whichever way the light comes.
- **The finest level and terrain cast as they are drawn.** Nothing was simplified there, or (#2017) the tiles must meet.
- **A path-traced final casts from what it shows.** It draws no shadow map, so the size of one no longer picks its geometry. Before, a leveled solid's shadow in a final changed with the sun's `cascades` and `shadow_far`, and a leveled glass solid counted as one that casts none.
- **The copy that casts is never drawn as a see-through solid.** A half-transparent mesh was drawn twice, and so too dense, wherever its light picked another level.
- **A kept shadow map asks only for the solids it holds.** Each map's key also listed every such copy in the scene, so a mesh that moved far off had the nearest map drawn again.

What each choice does on #425's rock, and on five bumpy rocks under three suns at eight distances. A dot is a pixel that only the coarse level darkens, by more than 5% of the full light:

| A coarse level casts | #425's rock at 14, 18 and 25 m: dots | Five rocks, 120 views: dots | Five rocks: own shadow lost, of 489 pixels of full light | #425's rock at 4.5 m: its hollows' shadow kept |
| --- | --- | --- | --- | --- |
| as it is drawn | 3, 3, 2 | 73 | 61 | 63% |
| inside its surface, by its error | 0, 0, 0 | 0 | 197 | 0% |
| inside its surface, by a quarter of its error | 0, 0, 0 | 2 | 96 | 32% |
| **past itself along the light, by its error** | **0, 0, 0** | **70** | **61** | **63%** |

The dots the last choice leaves on the five rocks lie in the dim edge of the shadow and weigh 5 pixels of full light together. With the old lookup there were 1,939, and they weighed 234.

## A lamp's wide filter

- **Each sample is compared with the depth the face has there** (`lamp_depth_slope`). `soft: {method: pcf}` reads up to six texels across. A lamp's texels are wide, and a face it grazes changes depth by more than the bias between two of them, so a flat floor was hatched and a ball had rings. The sun keeps one depth for the whole filter: its texels are small, and its lookup is moved along the light for a flat face. The slope reaches the filter through `cast_slope`, which only a lamp sets, so the sun's filter is as it was.

## A final's shadow ray

- **It leaves from the rounded surface where the face is turned from the light and its normal is not** (`rise` in `path.wgsl`). It used to leave from under such a face and end at the next one, so the lit side of every ball ended in a stair. Beside that line a ball of 32 segments was up to 7.1% of the full light darker than a round one under a sun, and a ball of 16 up to 11.2%. Now it is 0.5% and 2.2%.
- **It is aimed again at the same spot of the lamp.** Kept in its old direction from its new start, the ray passes beside that spot, and a ceiling the lamp is set in blocked it. Under such a lamp the ball of 16 was 9.5% too dark, 6.1% with the old direction, and is 1.0% now.
- **The height is measured at the hit, from its three corners.** Each corner's normal stands on a plane, and the point moves up to the mean of the three, weighted as the normals are. A flat face has no such height, so its pictures keep their bytes.
- **Hair, fog and the place where light leaves skin start as before.** A strand's light is worked out through the whole strand, fog has no faces, and skin is lit there by the face's own normal.

## What stays

- **A thing nearer to a face turned from the light than that face's gap throws no shadow on it**, a crate 5 cm from a cube with eight shared corners, for one. The gap says how far the drawn face is from the surface it stands for, and nothing tells the two apart inside it.
- Live ray shadows, which nothing turns on by default, start as before and keep the stair.
- Under a lamp's wide filter a thin pole's shadow splits into two or three lines, as before.
