# 0035: Paper pop-ups

Status: accepted (#829).

The popup module (`crates/deep-canvas-popup`), its reader (`crates/deep-dieline-reader`) and their host code in deep-show (`crates/deep-show/src/geometry/popup.rs`, `src/export/dieline.rs`) make the choices below where the design and the issue leave one open.

## The frame

- `spread.size` is the open spread's width and height; a page is half the width, and the gutter is at x = width ÷ 2. `pages` names the left page, then the right. Every length is mm.
- A card's `outline`, `folds` and `tabs`, and a `glued` tab's `line`, are written where the card lies on the open spread at 180°, x to the right and y down from the spread's top left corner.
- `fold::pages` stands the two pages symmetrically about the gutter: at an angle a, the left page runs along (−sin a/2, cos a/2, 0) and the right along (sin a/2, cos a/2, 0), the gutter along z. `geometry` answers in that frame, in mm, from the gutter's top end.

## The two closed forms (`fold::stand`, `Stand::place`)

- **A parallel fold** has two glue lines parallel to the gutter and one fold between them. Each surface it can stand on is a strip that runs along the left page or along the right page. The card's two panels run the other way round, so the four lines make a parallelogram at every angle, and a point's place is a length along the left page plus a length along the right. The fold between the glue lines must be where that parallelogram closes; a card whose fold is elsewhere is refused.
- **A V-fold** has two glue lines that meet at one point of the corner it stands across, and one fold through that point. Its middle fold is the gutter's direction turned half a turn about the bisector of the two glue lines, which keeps the fold as far from each glue line as the gutter is from the other, so the card lies flat at 0° and at 180°.
- A card stands across the gutter, or across the line where a page meets a parallel fold's panel, or across a parallel fold's own middle fold. A card glued to a V-fold, glued along any other count of lines, glued with both tabs on surfaces that run one way, or glued in a loop is refused with `popup.no_closed_form` (`relation_cycle` for the loop), naming the card, and its document is not presented.
- A card with no `glued` constraint is refused too: nothing would pose it.
- `glued` reads no fold's kind. The marks are the sheet's, and the reader holds them to the way the card folds.

## The fold check (`deep-show/src/geometry_audit.rs`, `crates/deep-show/src/geometry/popup.rs`)

- A spread's ID among `sweeps` sweeps its angle from 0° to 180°. A spread the input doesn't name is swept from its two ends, bounded between them.
- A card is one part whose true shape is its sheets: each region between folds, a plate with no thickness (`deep_canvas::geometry_audit::Shape::Plate`). Two sheets lying on each other overlap by nothing; two that cross overlap by how far one must move to clear the other.
- Between samples each part's travel is the closed forms run over the interval of angles (`Folded::travel`), which bounds every corner's place over the stretch.
- A card and what it is glued to, and a spread's two pages, are related parts, as a figure's joined parts are.
- An overlap's `sweep.range` runs from the nearest audited angle below the one where the pair was found to the nearest above it at which that pair was clear.
- At 0° every corner of every sheet lies within the page (`geometry.closed_footprint`, `outside` in mm), and the calipers of the cards that lie over one point, each card once, fit the spread's `spine_gap` (`geometry.spine_gap`, `gap` and `sum` in mm).
- A document whose only motion is its spreads' angle channels has no `loop` state beside the sweep: every angle the channel reaches is one the sweep bounds.

## The dieline (`dieline.rs`, `deep-show/src/export/dieline.rs`)

- A piece is its card's flat outline at 1:1, turned a quarter turn when that packs lower, never mirrored. Pieces are packed by their bleed boxes onto shelves, tallest first.
- Art fills its card's outline box. Its dpi is its pixels over that box, the lower of the two sides. The export extends the art past the box by repeating its edge pixels, so the bleed prints at the art's own density, and clips it at the bleed.
- The export runs the fold check itself, 19 samples at 0.1 mm, and refuses a spread that fails it.
- A glue label reads `glue <to> <x1> <y1> <x2> <y2>`: what the tab sits on and its glue line there. The order page lists each card after what it is glued to, in the document's order otherwise.
- SVG is a folder, `sheet-001.svg` onward and `sheet-order.svg`; PDF is one file with plain objects, its marks in marked content named `cut`, `valley`, `mountain` and `glue`. Neither holds a time, a path or an ID that changes between runs.
- The files are written under a temporary name beside `out`, read back by `deep-dieline-reader`, refolded at 0°, 45°, 90°, 135° and 180° and held within 0.01 mm of the document's poses, and only then renamed.

## The frames (`deep-play/src/popup.rs`, `crates/deep-show/src/maps.rs`, `crates/deep-player/src/draw.rs`)

- The lowering lives in deep-play, so the web player's full set (which seals the popup module) lowers a spread before it evaluates a 3D frame, as the app does (#687).
- A pop-up is drawn by lowering it, at the frame's time, where deep-show evaluates a 3D frame (`Hub::evaluate3d`): each page becomes a `slab@1` board under the page's surface, and each region of a card between its folds becomes two `slab@1` sheets cut to that region, half the caliper each. Spreads, cards, the channels that write them and their `glued` constraints leave the lowered form, so nothing else moves a card.
- The upper sheet's `material@1` maps the card's front art with `alpha_mode: mask`, laid over the card's outline box by a planar uv and a map transform, so the art runs unbroken across the folds. The lower sheet maps the back art, mirrored as a turned-over card shows it, or is plain paper when the card has none.
- A document that holds a spread is drawn as a 3D frame by `eval` with `pixels`, by the snapshot a show answers with, and by an export's frames, whether or not it holds another 3D item.
- The dieline prints the front art only: the back of a sheet needs duplex imposition, which the issue leaves out.

## What the reader refolds

`deep-dieline-reader` folds a card glued to two pages, or to a page and a parallel fold, and a V-fold whose two glue lines meet the gutter at one angle. The solver also poses a V-fold with two angles and a V-fold across a card's corner; the export refuses those at its fidelity check, naming the card, since a sheet nobody read back never takes its name.
