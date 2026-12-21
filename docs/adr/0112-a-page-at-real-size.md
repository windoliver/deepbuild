# 0112: a page at real size

Status: accepted (#1372). The design states the page, its target and its series under Export (`docs/canvas-primitives.md`); the decisions below are the ones written nowhere else.

## Units

- **A page frame's box is the whole sheet, so each page has its own scale: the box's width in u over the sheet's width in mm.** `crates/deep-canvas/src/page.rs` reads the named sizes and that scale, and `lower` turns each `mm` and `pt` literal of an item inside the frame into u at it, in the items a check reads and again in the document's drawn form (`expands::drawn`), which frames and exports draw. The document keeps the literals it was written with. The dpi says only how finely pictures and the PNG are drawn, so a 100 mm rule and 9 pt text measure the same at 150 and 300 dpi. A box that isn't the sheet's shape within 0.5% is refused rather than stretched.
- **`landscape` puts the longer side across.** It turns a named size, and leaves a size already given wide as it is.
- **`pt` is read only inside a page, 25.4/72 mm.** The document's unit grammar doesn't gain it, so outside a page a `pt` literal is still no unit, and an `mm` literal in a field in u is still refused, as any physical length is.
- **The page's own field, text and names keep their literals.** `page`, `text`, `template`, `label`, `title`, `caption`, `name`, `notes` and `alt` aren't lowered: a page reads its margin in mm, and a label that reads "100 mm" stays words.
- **`items/<projection>#map_ratio` is `geo_km` across the middle of the map's frame over that frame's printed width.** It is read-only, reads through `eval`, `deep_query` and a text's template alike, and is refused for a map that isn't on a page.

## The page

- **The margin cuts and moves nothing.** What falls outside the area inside the margins is clipped; the page's own ground still fills the sheet.
- **Every 2D mark becomes paths in the plan; each item that can't is one picture.** `crates/deep-canvas-export/src/printed.rs`, `plan`: rects, circles, paths, shapes and text as fills and strokes, text as the one shaper's glyph outlines, a halo as the glyph stroked at twice its width with round joins beneath it. An image, a gradient, a blend, a mask, a matte, a tapered stroke or an effect other than a sharp halo is drawn as a picture at the page's dpi from the frame's own raster, cut to the pixels the item changes.
- **An image's dpi is its own pixels over the inches it covers, not the picture's.** A photo below the page's dpi is refused even though the picture drawn from it would be at the page's.
- **Coordinates are written in the file's own unit: points in a PDF, mm in an SVG's viewBox.** A PDF's content is uncompressed, each item's drawing inside marked content `/Item <</ID (id)>> BDC`, and its images are Flate XObjects with a soft mask for alpha. An SVG groups an item's elements in a `<g>` with the item's `id`; an item drawn again further up the page, as split 3D faces can be, groups under `data-item`, since an `id` names one element. A PNG is the page's paths drawn at its dpi with a pHYs in pixels per metre.

## 3D

- **An unlit solid with one color draws as paths; anything else in the view is a picture.** `crates/deep-canvas-scene3d/src/vector.rs`: the solids' faces, culled when they face away, merged where coplanar, and sorted back to front by a BSP tree that splits a face where another's plane crosses it; lines and edges split the same way. A closed solid's back faces are culled even when its material is two-sided, since only a camera inside it sees them.
- **Each face is edged in its own color, so the ground doesn't show where two faces meet.** A reader smooths each fill on its own, and along an edge two faces share it lets some of what lies beneath through. The PDF edges a face with a zero-width line, which is one pixel of whatever draws it, the PNG with one of its pixels, and the SVG, which has no such line, with 0.1 mm. The face is still one path with its own corners. A map's opaque regions are edged the same way, since neighbours share a border too.
- **A 3D picture is the document's own pixels, never drawn larger for the page.** Its dpi is the document's width in px over the page's in inches, and below the page's dpi the export is refused with the item and that dpi. Each pictured item is what its own drawing changes over the items beneath it, with the vector solids in place so that they hide what they hide on the canvas.
- **A picture keeps only what its item draws.** Showing one more item also moves the smoothing of other solids' edges by a pixel here and there. A changed pixel counts when it lies in the box of a pictured solid or beside a 3 by 3 block that all changed, as a shadow or a glow does; the rest would print as specks over the vector edges.
- **More than 20,000 faces pictures the whole view.** A BSP of a dense view grows past what a page file should hold.

## The reader

- **The fidelity reader is the dieline's, given a page module.** `crates/deep-dieline-reader/src/page.rs` reads a PDF's content stream, an SVG's elements or a PNG's chunks with the standard library only, apart from every writer. The export compares its items, its images and their dpi with the receipt before any page takes its name.

## Series

- **A series writes one file a page into the folder `out` names, `page-<k>.<format>`, each laid, written under a temporary name, read back and only then renamed, in order.** A page that fails stops the series there: the pages before it are written, its own file and those after it are left as they were, and the refusal names the page.
- **A table's rows are read from its asset's bytes, not from the document's columns.** The rows a series prints are then exactly the table whose SHA-256 the document pins.
- **A row's page is prepared as a frame is, after the row is set.** The `mm` and `pt` a row sets are lowered at its own page's scale, and the shapes, tables and drawings it names are read in then, so a row may name another table.
- **An element's content key is the SHA-256 of its inputs: its item and every item it names or sits under, with their kind, params and place, keys sorted.** A source's inputs are its table's `source`.
