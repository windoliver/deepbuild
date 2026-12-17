# 0105: maps on the canvas

Decisions in `crates/deep-canvas-geo`, `crates/deep-canvas-marks/src/data/geo.rs`, `crates/deep-canvas-scene3d/src/scene/mapped.rs`, `crates/deep-gpu-layer/src/flat/maps.rs` and `packs/geo-1.0.0`, from #898, where the issue and the design leave one open.

## Projections

- **An entry is data.** A `geo.projection@1` entry writes its constants, its forward and its inverse as closed-function expressions over `dlon`, `lat`, `x`, `y`, the center and the parallels, with the latitudes or the cap it draws as its `domain`. So a pack adds a projection with no code, the kit runs the same expressions the canvas draws with, and `round_trips` carries 10,000 seeded points through both within 1e-9°.
- **A projection is true to scale somewhere, and that place is fixed.** `scale` is u per km. `equirectangular` and `mercator` are true on the center's parallel, the two conics on their own parallels, `orthographic` at its center. A conic is not scaled again for its center.
- **Lon/lat is computed in f64, and what reaches a mark is relative to the projected center.** `at.pos` is where the center draws.

## Lines and regions

- **A line is split by its sag.** Each piece of a great circle or a rhumb line is halved until the projected middle is within 0.25 px of its chord at the closest zoom of its bucket, and cut where the projection tears: at the antimeridian of its center, at its latitude limits or at the limb.
- **A region is its arcs.** The border two regions share is one arc in the asset, simplified once, so both fills and the stroke read the same points. A bucket's simplification is a function of the asset, the projection and the bucket, held at 0.45 px so the rounding after it stays inside the issue's 0.5.
- **A border belongs to the first rule that finds it.** `borders` are tried in order, an arc is stroked under the first whose `by` differs across it, and the outside of the map differs from every region. A `ghost` reads the first rule that isn't `key`.
- **Borders join where their arcs meet.** The arcs one rule strokes are chained end to end into the longest lines they make, going straightest on where more than two meet, so a thick frontier turns a corner with a miter and not a notch. A dashed line keeps each arc's own dashes. The set draws fills, the ghost, then the borders with the first rule on top.
- **Fills of one color and opacity are one shape**, so two neighbours in one role meet with no seam under antialiasing. A frame drawn without antialiasing fills the pixels whose centers a shape holds, so two shapes that share an edge own each pixel once.
- **A scale only maps read draws its legend where it is placed.** An ordinal scale's automatic legend sits in the page's corner, where a map usually is, so a scale read by `regions` sets alone draws one once its item has an `at.pos`.
- **A region set's table comes from its asset as the document is read.** `inlined` writes `key`, `period` and the named columns into the set, so `periods`, scales, templates and relations read a map as they read any table.
- **A host decodes a map's shapes as it reads the document.** The canvas core reads no store, and a reader held for the whole process would be state a check could carry between runs. So each host passes its own reader as it inlines the set's table, and the decoded asset stays in a cache of 64 assets and 256 MiB, by hash. A frame that asks for shapes no host loaded is refused, never drawn without them.

## In 3D

- **A map is laid out flat once and lifted.** The set is laid out by the same code as in 2D, on a sheet in degrees for a sphere and in km for a plane or a plate, and each vertex is then placed. So a 3D map's borders, periods and ghosts are the 2D map's.
- **A triangle is split on its longest edge until it is within half a pixel of the sphere** at the document's camera. The step stops at π/1024 rad, which holds half a pixel up to a globe 40,000 px in radius; a closer camera sees the facets.
- **Lines stand half a pixel proud of their surface**, so a border never fights its fill for depth.
- **Regions reach a terrain plate through a projected inset only**, and are refused on the plate itself. An inset that holds a map and casts onto a plate gets the plate's own projection, at the plate's scale times the inset's px per unit. A bar, an image or an area mark has no meaning on a surface and is refused at its `mark`.

## Live

- **A document's 2D camera reaches a map once, through the marks on it.** The marks are scaled about the camera's target, borders, dots, labels and all, and the projection item stays where it is written: moved as well, it would carry the camera twice. The detail is picked for the view's bucket and the camera's zoom together, so a border is still within half a pixel when a document zooms by itself.
- **The bucket, never the clock, picks the detail.** When a pan or a zoom reaches a new bucket, a worker thread simplifies and lays out the map for it, the view keeps the old bucket's marks until those are ready, and a final frame waits for its own bucket.
- **A big shape is encoded by its parts in view.** A map's fill is one shape of thousands of rings; the live view keeps the rings whose boxes meet it. A ring that meets no pixel of the view covers none.
- **A heavy map is drawn ahead of the frame that shows it.** Encoding a map of half a million points takes a hundred times the data view class's frame. So from 4,096 path points on, a worker thread encodes and submits the map at the pose the view last asked for, with half the view's size beside it on every side, and each moving frame draws the last finished picture at its own pan and zoom in one GPU pass. A picture is softened or sharp by the zoom since it was drawn, never a frame behind the camera. While a map plays, its marks change each frame and no picture is asked for. Once the camera rests, the view asks for that exact pose and stays unsettled until it shows, and a final frame draws its own marks and reads no picture. The marks are the same and only who encodes them moves, so nothing about the picture at rest changes.

## Pointing

- **One click moves the camera once.** A press and its release are two entries, and the press has already started the view's ease, so the release maps to another place. `camera.goto` on a `{geo}` point goes to the press's place, and the release doesn't move it again.

## The logic library

- **`geo.sphere@1.0.0` compiles the pinned math.** The closed functions run on `libm`, and the library is built from the same source at the version `Cargo.lock` names, with each step of `geo_km` and `geo_bearing` in the same order, so a piece and an expression agree to the bit on every machine. `scripts/geo-pack.mjs` writes the pack.
- **The library's fixture compares inside its program.** A library's fixtures are read exactly, and a closed form such as π/2 radii ends one bit away from the distance `asin` gives, so the fixture's program writes 1 where the two are within 1e-9.
