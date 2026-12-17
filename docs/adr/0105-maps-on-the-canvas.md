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
- **Fills of one color and opacity are one shape**, so two neighbours in one role meet with no seam under antialiasing.
- **A region set's table comes from its asset as the document is read.** `inlined` writes `key`, `period` and the named columns into the set, so `periods`, scales, templates and relations read a map as they read any table.
- **A host decodes a map's shapes as it reads the document.** The canvas core reads no store, and a reader held for the whole process would be state a check could carry between runs. So each host passes its own reader as it inlines the set's table, and the decoded asset stays in a cache of 64 assets and 256 MiB, by hash. A frame that asks for shapes no host loaded is refused, never drawn without them.

## In 3D

- **A map is laid out flat once and lifted.** The set is laid out by the same code as in 2D, on a sheet in degrees for a sphere and in km for a plane or a plate, and each vertex is then placed. So a 3D map's borders, periods and ghosts are the 2D map's.
- **A triangle is split on its longest edge until it is within half a pixel of the sphere** at the document's camera. The step stops at π/1024 rad, which holds half a pixel up to a globe 40,000 px in radius; a closer camera sees the facets.
- **Lines stand half a pixel proud of their surface**, so a border never fights its fill for depth.
- **Regions reach a terrain plate through a projected inset only**, and are refused on the plate itself. An inset that holds a map and casts onto a plate gets the plate's own projection, at the plate's scale times the inset's px per unit. A bar, an image or an area mark has no meaning on a surface and is refused at its `mark`.

## Live

- **The bucket, never the clock, picks the detail.** When a pan or a zoom reaches a new bucket, a worker thread simplifies and lays out the map for it, the view keeps the old bucket's marks until those are ready, and a final frame waits for its own bucket.
- **A big shape is encoded by its parts in view.** A map's fill is one shape of thousands of rings; the live view keeps the rings whose boxes meet it. A ring that meets no pixel of the view covers none.

## The logic library

- **`geo.sphere@1.0.0` compiles the pinned math.** The closed functions run on `libm`, and the library is built from the same source at the version `Cargo.lock` names, with each step of `geo_km` and `geo_bearing` in the same order, so a piece and an expression agree to the bit on every machine. `scripts/geo-pack.mjs` writes the pack.
