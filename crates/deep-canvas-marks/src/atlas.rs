//! Issue #1653: atlas tiles drawn (canvas primitives: Mark set: atlas tiles). A `marks@1` set with
//! `mark: image` and `atlas` draws each row's atlas cell as a w × h quad centred on its grid cell,
//! on a square grid or an isometric one, where the centre of cell (cx, cy) with cell [w, h] is
//! x = (cx − cy) × w ÷ 2, y = (cx + cy) × h ÷ 2, or on a hex grid at its layout's centre (Mark
//! set: hex grid; the floor #467's terrain recipe lays). Rows draw in order of centre y, then
//! centre x. Free rows are #535's. #536: a hex cell's six neighbours, which the terrain recipe's
//! edge rules read, and its hexagon as its hit area, a point on an edge or a vertex going to the
//! cell with the smaller (cy, cx).
//!
//! An animated row shows frame ⌊t × frame_rate + phase × frames⌋ mod frames, drawn as atlas cell
//! `tile + frame`: [`apply`] resolves it at the record's time before the frame is built, as the
//! parallax fields do, so seeking equals playing.

use deep_canvas::columns::f64_column;
use deep_canvas::document::Issue;
use serde_json::{json, Map, Value};

use crate::data::Column;
use crate::key::KeyBuilder;
use crate::paint::Adjust;
use crate::scene::{num, pair_or, ImageFit, ImageSampling, Mark, Planted, Refused};
use crate::story::Rows;

/// #1653: the atlas cell an image draws in place of its whole asset (Mark set: atlas tiles): cell
/// `index` in row-major order of `cell`-px cells laid from `margin`, `separation` apart, turned by
/// `flip`'s bits (h 1, v 2, transpose 4; transpose first). Whoever decodes the atlas resolves it
/// against its width, so a sample never leaves the cell.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct AtlasCell {
    pub index: u64,
    pub cell: [f64; 2],
    pub margin: [f64; 2],
    pub separation: [f64; 2],
    pub flip: u8,
    /// #536, #2386: a grid row's hit area in place of its quad: its cell.
    pub hit: Option<CellArea>,
    /// #2039: what a sliced row draws of the cell.
    pub cut: Option<Cut>,
}

/// #2039: how a nine-part frame's edges and centre fill their runs (`fill`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SliceFill {
    Stretch,
    Tile,
    TileFit,
}

impl SliceFill {
    pub fn read(v: Option<&Value>) -> Option<SliceFill> {
        match v {
            None | Some(Value::Null) => Some(SliceFill::Stretch),
            Some(Value::String(f)) if f == "stretch" => Some(SliceFill::Stretch),
            Some(Value::String(f)) if f == "tile" => Some(SliceFill::Tile),
            Some(Value::String(f)) if f == "tile_fit" => Some(SliceFill::TileFit),
            Some(_) => None,
        }
    }
}

pub const WHOLE: [f64; 2] = [0.0; 2];

/// #2039: a cell cut in nine parts (`slice`): its left, top, right and bottom sides in px of the
/// cell, how its edges and centre fill their runs, whether its centre draws, and the row's
/// `scale`, which its corners draw at.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Slice {
    pub sides: [f64; 4],
    pub fill: [SliceFill; 2],
    pub center: bool,
    pub scale: f64,
}

/// #2039: what a sliced row draws of its cell: all of it, cut in nine, or one of those parts,
/// `[x, y, w, h]` px inside the cell as the atlas holds it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Cut {
    Nine(Slice),
    Part([f64; 4]),
}

/// #2039: one draw of an image mark: the cell it shows, the rect one copy of it draws at, the
/// rect it covers, and whether it repeats along x and along y to cover it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Part {
    pub cell: Option<AtlasCell>,
    pub to: [f64; 4],
    pub over: [f64; 4],
    pub repeat: [bool; 2],
    pub met: [bool; 4],
}

/// #2039: what an image mark with `tile` draws in `bounds`: itself, or, for a row whose cell is
/// cut in nine, each part that has pixels and a place: the corners at their own size times the
/// row's scale, each edge along its axis and the centre in the rest, stretched, tiled from the
/// run's start with the last tile cut at its end, or tiled a whole number of times.
pub fn parts(tile: Option<&AtlasCell>, bounds: [f64; 4]) -> impl Iterator<Item = Part> {
    let nine = tile.and_then(|t| match t.cut {
        Some(Cut::Nine(s)) => Some((*t, s)),
        _ => None,
    });
    let whole = nine.is_none().then(|| Part {
        cell: tile.copied(),
        to: bounds,
        over: bounds,
        repeat: [false; 2],
        met: [false; 4],
    });
    whole
        .into_iter()
        .chain(nine.into_iter().flat_map(move |(cell, s)| {
            // The cell as the row draws it: turned a quarter (4), then flipped across (1) and down
            // (2), its sides with it.
            let [mut l, mut t, mut r, mut b] = s.sides;
            let [mut cw, mut ch] = cell.cell;
            if cell.flip & 4 != 0 {
                (l, t, r, b) = (t, l, b, r);
                (cw, ch) = (ch, cw);
            }
            if cell.flip & 1 != 0 {
                (l, r) = (r, l);
            }
            if cell.flip & 2 != 0 {
                (t, b) = (b, t);
            }
            // Along one axis: where the three runs start and end in the drawn cell, px, and in the
            // box.
            let runs = |near: f64, far: f64, size: f64, at: f64, len: f64| {
                (
                    [0.0, near, size - far, size],
                    [at, at + near * s.scale, at + len - far * s.scale, at + len],
                )
            };
            let [bx, by, bw, bh] = bounds;
            let ((px, ux), (py, uy)) = (runs(l, r, cw, bx, bw), runs(t, b, ch, by, bh));
            (0..9).filter_map(move |k: usize| {
                let (i, j) = (k % 3, k / 3);
                let (mut x, mut y, mut w, mut h) =
                    (px[i], py[j], px[i + 1] - px[i], py[j + 1] - py[j]);
                let over = [ux[i], uy[j], ux[i + 1] - ux[i], uy[j + 1] - uy[j]];
                if w <= 0.0 || h <= 0.0 || over[2] <= 0.0 || over[3] <= 0.0 || (k == 4 && !s.center)
                {
                    return None;
                }
                // One copy's length along a run of `u` u that shows `px` px, and whether it repeats.
                let copy = |middle: bool, px: f64, u: f64, fill: SliceFill| match fill {
                    SliceFill::Tile if middle => (px * s.scale, true),
                    SliceFill::TileFit if middle => {
                        (u / (u / (px * s.scale)).round().max(1.0), true)
                    }
                    _ => (u, false),
                };
                let ((tw, across), (th, down)) = (
                    copy(i == 1, w, over[2], s.fill[0]),
                    copy(j == 1, h, over[3], s.fill[1]),
                );
                // Back to the cell as the atlas holds it.
                if cell.flip & 2 != 0 {
                    y = ch - y - h;
                }
                if cell.flip & 1 != 0 {
                    x = cw - x - w;
                }
                if cell.flip & 4 != 0 {
                    (x, y, w, h) = (y, x, h, w);
                }
                let beside = |inside: bool, hole: bool| inside && (s.center || !hole);
                let met = [
                    beside(ux[i] > bx, (i, j) == (2, 1)),
                    beside(uy[j] > by, (i, j) == (1, 2)),
                    beside(ux[i + 1] < bx + bw, (i, j) == (0, 1)),
                    beside(uy[j + 1] < by + bh, (i, j) == (1, 0)),
                ];
                Some(Part {
                    cell: Some(AtlasCell {
                        cut: Some(Cut::Part([x, y, w, h])),
                        ..cell
                    }),
                    to: [over[0], over[1], tw, th],
                    over,
                    repeat: [across, down],
                    met,
                })
            })
        }))
}

/// #2386: a grid cell's own outline, the hit area of the row on it: a square cell's square, an
/// isometric cell's diamond or a hex cell's hexagon, its points as fractions of the row's quad's
/// width and height from its top-left corner, outside 0 to 1 where the quad doesn't hold the
/// cell. Edge i runs from point i to point i + 1, and the cell owns the edges it shares with a
/// neighbour whose (cy, cx) is larger, so a point on an edge or a vertex hits exactly one cell.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct CellArea {
    points: [[f64; 2]; 6],
    owns: [bool; 6],
    sides: usize,
}

impl CellArea {
    pub fn outline(&self) -> &[[f64; 2]] {
        &self.points[..self.sides]
    }

    pub fn owns(&self) -> &[bool] {
        &self.owns[..self.sides]
    }
}

/// #536: the hexagon a hex cell's w × h quad holds, its hit area: edge i runs from vertex i to
/// vertex i + 1, counterclockwise on screen from the edge facing +x (pointy) or between +x and −y
/// (flat), and the cell owns the edges it shares with a neighbour whose (cy, cx) is larger, and
/// its edges off the grid, so a point on an edge or a vertex hits exactly one cell.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct HexArea {
    pub flat: bool,
    pub owns: [bool; 6],
}

impl HexArea {
    /// The vertices as fractions of the quad's width and height from its top-left corner.
    pub fn outline(&self) -> [[f64; 2]; 6] {
        if self.flat {
            [
                [1.0, 0.5],
                [0.75, 0.0],
                [0.25, 0.0],
                [0.0, 0.5],
                [0.25, 1.0],
                [0.75, 1.0],
            ]
        } else {
            [
                [1.0, 0.75],
                [1.0, 0.25],
                [0.5, 0.0],
                [0.0, 0.25],
                [0.0, 0.75],
                [0.5, 1.0],
            ]
        }
    }
}

impl AtlasCell {
    /// The cell's `[x, y, w, h]` in an atlas of `[width, height]` px, or `None` for a cell the
    /// atlas doesn't hold.
    pub fn rect(&self, [width, height]: [u32; 2]) -> Option<[f64; 4]> {
        let [cw, ch] = self.sized([width, height]).cell;
        if cw < 1.0 || ch < 1.0 {
            return None;
        }
        let step = [cw + self.separation[0], ch + self.separation[1]];
        let columns = ((f64::from(width) - self.margin[0] + self.separation[0]) / step[0]).floor();
        if columns < 1.0 {
            return None;
        }
        let columns = columns as u64;
        let (col, row) = (self.index % columns, self.index / columns);
        let x = self.margin[0] + col as f64 * step[0];
        let y = self.margin[1] + row as f64 * step[1];
        (y + ch <= f64::from(height)).then_some(self.cut_of([x, y, cw, ch]))
    }

    pub fn sized(self, [width, height]: [u32; 2]) -> AtlasCell {
        match self.cell == WHOLE {
            true => AtlasCell {
                cell: [
                    f64::from(width) - self.margin[0],
                    f64::from(height) - self.margin[1],
                ],
                ..self
            },
            false => self,
        }
    }

    /// What the cell adds to its mark's content key: its place in the atlas, its flip and
    /// (#2039) the nine parts it is cut in.
    pub(crate) fn feed(&self, k: &mut KeyBuilder) {
        k.text("tile")
            .int(self.index as i64)
            .int(i64::from(self.flip));
        for v in [self.cell, self.margin, self.separation].iter().flatten() {
            k.number(*v);
        }
        if let Some(Cut::Nine(s)) = self.cut {
            k.text("slice")
                .int(s.fill[0] as i64)
                .int(s.fill[1] as i64)
                .int(i64::from(s.center));
            for v in s.sides.into_iter().chain([s.scale]) {
                k.number(v);
            }
        }
    }

    /// #2039: what this draws of its cell at `[x, y, w, h]`: all of it, or its one part.
    pub fn cut_of(&self, [x, y, w, h]: [f64; 4]) -> [f64; 4] {
        match self.cut {
            Some(Cut::Part([px, py, pw, ph])) => [x + px, y + py, pw, ph],
            _ => [x, y, w, h],
        }
    }
}

/// Flicks a second.
const FLICKS: i64 = 705_600_000;

/// #2386's planted draws, each reachable only through a proof surface: one that fills the
/// grid's cell, and one that anchors every quad at its centre.
pub const PLANTED: [&str; 2] = ["draw_fills_grid_cell", "draw_anchors_at_center"];

/// `items` as the planted draw `name` reads them: each atlas set without its `draw` and its
/// `anchor`, or without its `anchor`.
pub fn planted(name: Option<&str>, items: &mut Map<String, Value>) -> Planted {
    let drops = PLANTED.iter().position(|p| Some(*p) == name);
    let sets = items.values_mut().filter(|_| drops.is_some());
    for atlas in sets.filter_map(|i| i.pointer_mut("/params/atlas")?.as_object_mut()) {
        atlas.remove("anchor");
        if drops == Some(0) {
            atlas.remove("draw");
        }
    }
    Planted::None
}

/// Whether a set draws atlas tiles: `mark: image` with an `atlas`.
pub fn is_atlas(params: &Map<String, Value>) -> bool {
    params.get("mark").and_then(Value::as_str) == Some("image") && params.contains_key("atlas")
}

fn pair(v: Option<&Value>, path: &str) -> Result<[f64; 2], Refused> {
    pair_or(v, [0.0, 0.0])
        .filter(|p| p.iter().all(|x| *x >= 0.0))
        .ok_or_else(|| Refused::new("bad_doc", path))
}

/// How a grid lays its cells out.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Shape {
    Square,
    Isometric,
    /// `hex {orient, offset}`: flat or pointy, and whether the odd rows (or columns) shift.
    Hex {
        flat: bool,
        odd: bool,
    },
}

/// `grid {shape: square | isometric | hex, cell: [u, u], hex?}`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Grid {
    pub shape: Shape,
    pub cell: [f64; 2],
}

impl Grid {
    pub fn read(params: &Map<String, Value>, path: &str) -> Result<Grid, Refused> {
        let g = params.get("grid").and_then(Value::as_object);
        let at = |f: &str| format!("{path}/grid/{f}");
        let shape = match g.and_then(|g| g.get("shape")) {
            None | Some(Value::Null) => Shape::Square,
            Some(Value::String(s)) if s == "square" => Shape::Square,
            Some(Value::String(s)) if s == "isometric" => Shape::Isometric,
            Some(Value::String(s)) if s == "hex" => {
                let hex = g.and_then(|g| g.get("hex"));
                let word = |name: &str, words: [&str; 2]| match hex.and_then(|h| h.get(name)) {
                    None | Some(Value::Null) => Ok(false),
                    Some(Value::String(w)) if w == words[0] => Ok(false),
                    Some(Value::String(w)) if w == words[1] => Ok(true),
                    Some(_) => Err(Refused::new("bad_doc", at(&format!("hex/{name}")))),
                };
                Shape::Hex {
                    flat: word("orient", ["pointy", "flat"])?,
                    odd: !word("offset", ["odd", "even"])?,
                }
            }
            Some(_) => return Err(Refused::new("bad_doc", at("shape"))),
        };
        let Some(cell) = g.and_then(|g| g.get("cell")) else {
            return Err(Refused::new("bad_doc", at("cell")));
        };
        let cell = pair(Some(cell), &at("cell"))?;
        if cell.iter().any(|v| *v <= 0.0) {
            return Err(Refused::new("out_of_range", at("cell")));
        }
        Ok(Grid { shape, cell })
    }

    /// The centre of cell (cx, cy) in the set's u. `square`: the planted layout that places an
    /// isometric grid's cells as a square one's.
    pub fn centre(&self, cx: f64, cy: f64, square: bool) -> [f64; 2] {
        let [w, h] = self.cell;
        // A shifted row (pointy) or column (flat): the odd ones with offset odd, else the even.
        let shifted = |line: f64| {
            f64::from(u8::from(
                (line.rem_euclid(2.0) == 1.0) == odd_of(self.shape),
            ))
        };
        match self.shape {
            _ if square => [cx * w, cy * h],
            Shape::Square => [cx * w, cy * h],
            Shape::Isometric => [(cx - cy) * w / 2.0, (cx + cy) * h / 2.0],
            Shape::Hex { flat: false, .. } => [w * (cx + shifted(cy) / 2.0), 0.75 * h * cy],
            Shape::Hex { flat: true, .. } => [0.75 * w * cx, h * (cy + shifted(cx) / 2.0)],
        }
    }

    /// #540: the cell whose area holds point `p` in the set's u, in cell units: a square's by the
    /// floor of the position over the cell, an isometric cell's diamond by its two axes. The
    /// position in cell units is what a path drag's segments are traversed in. #548: on a hex
    /// grid, the cell whose hexagon holds it, as whole cell units: of the cell nearest by rows
    /// (pointy) or columns (flat) and its six neighbours, the first whose outline holds `p`.
    pub fn cell_at(&self, p: [f64; 2]) -> Option<[f64; 2]> {
        let [w, h] = self.cell;
        match self.shape {
            Shape::Square => Some([p[0] / w, p[1] / h]),
            Shape::Isometric => {
                let (u, v) = (p[0] / (w / 2.0), p[1] / (h / 2.0));
                Some([(u + v) / 2.0, (v - u) / 2.0])
            }
            Shape::Hex { flat, .. } => {
                let shifted = |line: f64| {
                    f64::from(u8::from(
                        (line.rem_euclid(2.0) == 1.0) == odd_of(self.shape),
                    ))
                };
                let guess = if flat {
                    let cx = (p[0] / (0.75 * w)).round();
                    [cx, (p[1] / h - shifted(cx) / 2.0).round()]
                } else {
                    let cy = (p[1] / (0.75 * h)).round();
                    [(p[0] / w - shifted(cy) / 2.0).round(), cy]
                };
                let g = [guess[0] as i64, guess[1] as i64];
                std::iter::once(g)
                    .chain(self.neighbours(g)?)
                    .find(|&c| self.hex_holds(c, p))
                    .map(|[cx, cy]| [cx as f64, cy as f64])
            }
        }
    }

    /// Whether hex cell `c`'s outline, centred on its centre in its w × h quad, holds `p`.
    fn hex_holds(&self, c: [i64; 2], p: [f64; 2]) -> bool {
        let [w, h] = self.cell;
        let [x, y] = self.centre(c[0] as f64, c[1] as f64, false);
        let Some(area) = self.hit_area(c) else {
            return false;
        };
        let v = area
            .outline()
            .map(|[u, t]| [x - w / 2.0 + u * w, y - h / 2.0 + t * h]);
        let side = |a: [f64; 2], b: [f64; 2]| {
            (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
        };
        let sides: Vec<f64> = (0..6).map(|i| side(v[i], v[(i + 1) % 6])).collect();
        sides.iter().all(|s| *s >= 0.0) || sides.iter().all(|s| *s <= 0.0)
    }

    /// #536: a hex cell's six neighbours, the cells at distance 1 in cube coordinates, edge 0 to 5
    /// counterclockwise on screen from the one facing +x (pointy) or between +x and −y (flat);
    /// `None` off a hex grid.
    pub fn neighbours(&self, [cx, cy]: [i64; 2]) -> Option<[[i64; 2]; 6]> {
        let Shape::Hex { flat, odd } = self.shape else {
            return None;
        };
        // Offset coordinates: rows shift on a pointy grid, columns on a flat one.
        let line = if flat { cx } else { cy };
        let s = i64::from((line.rem_euclid(2) == 1) == odd);
        let steps = if flat {
            [[1, s - 1], [0, -1], [-1, s - 1], [-1, s], [0, 1], [1, s]]
        } else {
            [[1, 0], [s, -1], [s - 1, -1], [-1, 0], [s - 1, 1], [s, 1]]
        };
        Some(steps.map(|[dx, dy]| [cx + dx, cy + dy]))
    }

    /// #536: a hex cell's hit area; `None` off a hex grid.
    pub fn hit_area(&self, cell: [i64; 2]) -> Option<HexArea> {
        let flat = matches!(self.shape, Shape::Hex { flat: true, .. });
        let owns = self
            .neighbours(cell)?
            .map(|[nx, ny]| (cell[1], cell[0]) < (ny, nx));
        Some(HexArea { flat, owns })
    }

    /// #2386: cell `cell`'s outline as fractions of its own w × h box from its top-left corner,
    /// with the edges it owns: a square's and a diamond's two lower ones, which their
    /// neighbours of the larger (cy, cx) share.
    fn area(&self, cell: [i64; 2]) -> CellArea {
        let four = |p: [[f64; 2]; 4]| CellArea {
            points: [p[0], p[1], p[2], p[3], [0.0; 2], [0.0; 2]],
            owns: [false, false, true, true, false, false],
            sides: 4,
        };
        match (self.shape, self.hit_area(cell)) {
            (_, Some(hex)) => CellArea {
                points: hex.outline(),
                owns: hex.owns,
                sides: 6,
            },
            (Shape::Isometric, _) => four([[1.0, 0.5], [0.5, 0.0], [0.0, 0.5], [0.5, 1.0]]),
            _ => four([[1.0, 0.0], [0.0, 0.0], [0.0, 1.0], [1.0, 1.0]]),
        }
    }
}

fn odd_of(shape: Shape) -> bool {
    matches!(shape, Shape::Hex { odd: true, .. })
}

/// #535: `grid.size: [cols, rows]` on an atlas set, which lays row i at cell (i mod cols,
/// ⌊i ÷ cols⌋); `None` without one or for a size that isn't two whole numbers from 1 to 65,535.
pub fn sized(params: &Map<String, Value>) -> Option<[usize; 2]> {
    let size = params.get("grid")?.get("size")?.as_array()?;
    let side = |i: usize| {
        let v = size.get(i)?.as_u64()?;
        (1..=u64::from(u16::MAX)).contains(&v).then_some(v as usize)
    };
    (size.len() == 2 && is_atlas(params)).then_some([side(0)?, side(1)?])
}

/// Row `i`'s key: its key column's, else on a grid with `size` its cell `cx,cy` (#535), else its
/// index.
pub fn key(own: Option<String>, params: &Map<String, Value>, i: usize) -> String {
    own.unwrap_or_else(|| match sized(params) {
        Some([cols, _]) => format!("{},{}", i % cols, i / cols),
        None => i.to_string(),
    })
}

/// One row as it draws: its key, its grid cell (a free row's centre), its centre, the atlas cell
/// it shows, and its turn (deg) and scale about its centre (#535).
#[derive(Clone, Debug, PartialEq)]
pub struct Tile {
    pub key: String,
    pub cell: [f64; 2],
    pub centre: [f64; 2],
    pub index: u64,
    pub flip: u8,
    pub angle: f64,
    pub scale: f64,
    /// #2039: a sliced row's box, `[w, h]`.
    pub size: Option<[f64; 2]>,
}

impl Slice {
    /// `params`' `slice`, with its `fill` and `center`, on a set whose atlas cell is `cell` px;
    /// `None` without one. Refused: on a set whose rows aren't free, a side that isn't a whole
    /// number of px, and sides that leave no texel between them.
    fn read(
        params: &Map<String, Value>,
        cell: [f64; 2],
        path: &str,
    ) -> Result<Option<Slice>, Refused> {
        let Some(slice) = params.get("slice") else {
            return Ok(None);
        };
        if params.get("place").and_then(Value::as_str) != Some("free") {
            return Err(Refused::new("bad_doc", format!("{path}/slice")));
        }
        let mut sides = [0.0; 4];
        for (side, name) in sides.iter_mut().zip(["left", "top", "right", "bottom"]) {
            *side = match num(slice.get(name)) {
                Some(px) if px >= 0.0 && px.fract() == 0.0 => px,
                Some(_) => {
                    return Err(Refused::new("out_of_range", format!("{path}/slice/{name}")))
                }
                None => return Err(Refused::new("bad_doc", format!("{path}/slice/{name}"))),
            };
        }
        if sides[0] + sides[2] >= cell[0] || sides[1] + sides[3] >= cell[1] {
            return Err(Refused::new("out_of_range", format!("{path}/slice")));
        }
        let Some(fill) = SliceFill::read(params.get("fill")) else {
            return Err(Refused::new("bad_doc", format!("{path}/fill")));
        };
        let center = match params.get("center") {
            None | Some(Value::Null) => true,
            Some(Value::Bool(center)) => *center,
            Some(_) => return Err(Refused::new("bad_doc", format!("{path}/center"))),
        };
        Ok(Some(Slice {
            sides,
            fill: [fill; 2],
            center,
            scale: 1.0,
        }))
    }

    /// The smallest box a row at `scale` fills: its corners side by side, `[w, h]`.
    pub fn least(&self, scale: f64) -> [f64; 2] {
        let [l, t, r, b] = self.sides;
        [(l + r) * scale, (t + b) * scale]
    }
}

/// #2039: the frame's refusal of a sliced row smaller than its corners, as the check says it: the
/// row named, and the smallest size in its message. `None` for any other refusal.
pub(crate) fn short_row(id: &str, r: &Refused) -> Option<Issue> {
    let (path, said) = r.path.split_once(": ")?;
    let (row, _) = said.rsplit_once(" is ")?;
    let ours = path.starts_with(&format!("items/{id}/params/columns/"))
        && row.starts_with(&format!("{id}#"));
    ours.then(|| Issue::error(r.code, row, path.to_string(), json!(row), said))
}

fn whole(c: Option<&Column>, i: usize, default: f64, max: f64, path: &str) -> Result<f64, Refused> {
    let v = match c {
        None => default,
        Some(c) => c
            .number(i)
            .ok_or_else(|| Refused::new("bad_column", path))?,
    };
    if v.fract() != 0.0 || v < 0.0 || v > max {
        return Err(Refused::new("out_of_range", path));
    }
    Ok(v)
}

/// The set's rows as tiles, in draw order: by centre y, then centre x, then as written.
/// `planted` may place an isometric grid's cells as a square one's, or keep the rows as written.
pub fn tiles(
    id: &str,
    params: &Map<String, Value>,
    rows: &Rows,
    planted: Planted,
) -> Result<Vec<Tile>, Refused> {
    let path = format!("items/{id}/params");
    // #535: a free row sits at its own centre (x, y) rather than on a grid cell.
    let free = match params.get("place") {
        None | Some(Value::Null) => false,
        Some(Value::String(p)) if p == "cell" => false,
        Some(Value::String(p)) if p == "free" => true,
        Some(_) => return Err(Refused::new("bad_doc", format!("{path}/place"))),
    };
    let mut grid = Grid::read(params, &path)?;
    if let (Shape::Hex { odd, .. }, Planted::HexOtherParity) = (&mut grid.shape, planted) {
        *odd = !*odd;
    }
    let size = sized(params);
    if let Some([cols, rs]) = size {
        if rows.keys.len() != cols * rs {
            return Err(Refused::new("out_of_range", format!("{path}/grid/size")));
        }
    } else if params.get("grid").and_then(|g| g.get("size")).is_some() {
        return Err(Refused::new("out_of_range", format!("{path}/grid/size")));
    }
    let column = |name: &str| rows.columns.get(name);
    let col = |name: &str| format!("{path}/columns/{name}");
    // #2039: a sliced row takes its box from `w` and `h`.
    let sliced = params.contains_key("slice");
    let mut out = Vec::new();
    for (i, key) in rows.keys.iter().enumerate() {
        // #539: a row at opacity 0 (its common `opacity` column, as a fog array writes it)
        // doesn't draw, as a hidden one doesn't.
        let opacity =
            column("opacity").and_then(|c| c.number(i)).unwrap_or(1.0) * rows.opacity_of(i);
        if rows.hidden.contains(&i) || opacity <= 0.0 {
            continue;
        }
        let at = |name: &str, whole: bool| -> Result<f64, Refused> {
            let v = column(name).and_then(|c| c.number(i));
            v.filter(|v| v.is_finite() && (!whole || v.fract() == 0.0))
                .ok_or_else(|| Refused::new("bad_column", col(name)))
        };
        let or = |name: &str, default: f64| match column(name) {
            None => Ok(default),
            Some(_) => at(name, false),
        };
        let (cell, centre) = match size {
            _ if free => {
                let c = [at("x", false)?, at("y", false)?];
                (c, c)
            }
            Some([cols, _]) => {
                let c = [(i % cols) as f64, (i / cols) as f64];
                (
                    c,
                    grid.centre(c[0], c[1], planted == Planted::AtlasSquareLayout),
                )
            }
            None => {
                let c = [at("cx", true)?, at("cy", true)?];
                (
                    c,
                    grid.centre(c[0], c[1], planted == Planted::AtlasSquareLayout),
                )
            }
        };
        let scale = or("scale", 1.0)?;
        if scale <= 0.0 {
            return Err(Refused::new("out_of_range", col("scale")));
        }
        out.push(Tile {
            key: key.clone(),
            cell,
            centre,
            index: whole(column("tile"), i, 0.0, f64::from(u16::MAX), &col("tile"))? as u64,
            flip: whole(column("flip"), i, 0.0, 7.0, &col("flip"))? as u8,
            angle: or("angle", 0.0)?,
            scale,
            size: match sliced {
                true => Some([at("w", false)?, at("h", false)?]),
                false => None,
            },
        });
    }
    if planted != Planted::AtlasRowOrder {
        out.sort_by(|a, b| {
            a.centre[1]
                .total_cmp(&b.centre[1])
                .then(a.centre[0].total_cmp(&b.centre[0]))
        });
    }
    Ok(out)
}

/// The set's marks: each tile's atlas cell as a w × h quad centred on its cell, named
/// `<id>#<key>`, at `pos`. #2386: with `atlas.draw` the quad is that size, and with
/// `atlas.anchor` that point of it sits on the cell's centre.
pub fn marks(
    id: &str,
    params: &Map<String, Value>,
    rows: &Rows,
    pos: [f64; 2],
    planted: Planted,
) -> Result<Vec<Mark>, Refused> {
    let path = format!("items/{id}/params/atlas");
    let atlas = params
        .get("atlas")
        .and_then(Value::as_object)
        .ok_or_else(|| Refused::new("bad_doc", path.as_str()))?;
    let asset = atlas.get("asset").and_then(Value::as_str).unwrap_or("");
    if asset.len() != 64 {
        return Err(Refused::new("bad_asset", format!("{path}/asset")));
    }
    if !deep_canvas::stored::is_name(asset) {
        return Err(Refused::new("asset_missing", format!("{path}/asset")));
    }
    let cell = pair(atlas.get("cell"), &format!("{path}/cell"))?;
    if cell.iter().any(|v| *v < 1.0) {
        return Err(Refused::new("out_of_range", format!("{path}/cell")));
    }
    let margin = pair(atlas.get("margin"), &format!("{path}/margin"))?;
    let separation = pair(atlas.get("separation"), &format!("{path}/separation"))?;
    let grid = Grid::read(params, &format!("items/{id}/params"))?;
    // #2386: the size one atlas cell draws at, the grid's cell without one, and the point of
    // that quad, as a fraction of its size from its top left, that sits on the cell's centre.
    let two = |name: &str| match atlas.get(name).map(|v| (num(v.get(0)), num(v.get(1)), v)) {
        None => Ok(None),
        Some((Some(a), Some(b), Value::Array(l))) if l.len() == 2 => Ok(Some([a, b])),
        Some(_) => Err(Refused::new("bad_doc", format!("{path}/{name}"))),
    };
    let draw = two("draw")?;
    if draw.is_some_and(|d| d.iter().any(|v| *v <= 0.0)) {
        return Err(Refused::new("out_of_range", format!("{path}/draw")));
    }
    // A set with `slice` gives each row its own size (#2039).
    if draw.is_some() && params.contains_key("slice") {
        return Err(Refused::new("bad_doc", format!("{path}/draw")));
    }
    let (draw, anchor) = (
        draw.unwrap_or(grid.cell),
        two("anchor")?.unwrap_or([0.5, 0.5]),
    );
    // A free row isn't a grid cell, and hits its quad, turned as it is.
    let free = params.get("place").and_then(Value::as_str) == Some("free");
    // #2039: a sliced row fills its own box, which holds at least its corners side by side.
    let slice = Slice::read(params, cell, &format!("items/{id}/params"))?;
    let tiles = tiles(id, params, rows, planted)?;
    for t in &tiles {
        let (Some(size), Some(slice)) = (t.size, slice) else {
            break;
        };
        let least = slice.least(t.scale);
        for (k, (name, long)) in [("w", "wide"), ("h", "tall")].into_iter().enumerate() {
            if size[k] < least[k] {
                let row = format!("{id}#{} is {} u {long}", t.key, size[k]);
                let said = format!("{row}, and its corners take {} u", least[k]);
                return Err(Refused::new(
                    "out_of_range",
                    format!("items/{id}/params/columns/{name}: {said}"),
                ));
            }
        }
    }
    Ok(tiles
        .into_iter()
        .map(|t| {
            let size = t.size.unwrap_or([draw[0] * t.scale, draw[1] * t.scale]);
            let on = [pos[0] + t.centre[0], pos[1] + t.centre[1]];
            let quad = [on[0] - anchor[0] * size[0], on[1] - anchor[1] * size[1]];
            // The quad turns about the point its anchor sits on.
            let bounds = match t.angle != 0.0 && anchor != [0.5, 0.5] {
                true => crate::turn::about([quad[0], quad[1], size[0], size[1]], on, t.angle),
                false => [quad[0], quad[1], size[0], size[1]],
            };
            // A grid row is hit through its cell, whatever its quad covers.
            let hit = (!free).then(|| {
                let mut area = grid.area(t.cell.map(|c| c as i64));
                for p in &mut area.points {
                    for k in 0..2 {
                        p[k] = anchor[k] + (p[k] - 0.5) * grid.cell[k] / size[k]
                            - (bounds[k] - quad[k]) / size[k];
                    }
                }
                area
            });
            (t, bounds, hit)
        })
        .map(|(t, bounds, hit)| Mark::Image {
            item: format!("{id}#{}", t.key),
            asset: asset.to_ascii_lowercase(),
            bounds,
            turn: t.angle,
            fit: ImageFit::Fill,
            sampling: ImageSampling::Linear,
            crop: None,
            opacity: 1.0,
            adjust: Adjust::default(),
            tile: Some(AtlasCell {
                index: t.index,
                cell,
                margin,
                separation,
                flip: t.flip,
                hit,
                cut: slice.map(|s| {
                    Cut::Nine(Slice {
                        scale: t.scale,
                        ..s
                    })
                }),
            }),
            grid: None,
        })
        .collect())
}

/// `frame_rate` as a rational p/q: a whole number, `"p/q"` or `[p, q]`.
fn rational(v: &Value) -> Option<(i128, i128)> {
    let whole = |v: &Value| {
        let f = v.as_f64().filter(|f| *f >= 0.0 && f.fract() == 0.0)?;
        Some(f as i128)
    };
    let (p, q) = match v {
        Value::Array(pq) if pq.len() == 2 => (whole(&pq[0])?, whole(&pq[1])?),
        Value::Number(_) => (whole(v)?, 1),
        Value::String(s) => {
            let (p, q) = s.split_once('/').unwrap_or((s, "1"));
            (p.trim().parse().ok()?, q.trim().parse().ok()?)
        }
        _ => return None,
    };
    (q > 0).then_some((p, q))
}

/// The frame a row shows at `t` flicks: ⌊t × p/q + phase × frames⌋ mod frames, the whole part of
/// t × p/q taken exactly, so every time draws the same seeked as played.
pub fn frame(t: i64, (p, q): (i128, i128), phase: f64, frames: u64) -> u64 {
    let n = i128::from(t) * p;
    let d = q * i128::from(FLICKS);
    let (whole, rest) = (n.div_euclid(d), n.rem_euclid(d));
    let extra = (rest as f64 / d as f64 + phase * frames as f64).floor() as i128;
    (whole + extra).rem_euclid(i128::from(frames)) as u64
}

type Turns = (u64, (i128, i128), f64);

fn next_frame(t: i64, (frames, (p, q), phase): Turns) -> Option<i64> {
    let (n, d) = (i128::from(t) * p, q * i128::from(FLICKS));
    let shift = phase * frames as f64;
    let next = (n.rem_euclid(d) as f64 / d as f64 + shift).floor() + 1.0;
    let at = n.div_euclid(d) * d + ((next - shift) * d as f64).ceil() as i128;
    let at = (p != 0).then(|| (at + p - 1).div_euclid(p))?;
    Some(i64::try_from(at).ok()?.max(t + 1))
}

pub fn next_cell(doc: &Value, t: i64) -> Option<i64> {
    let doc = doc.as_object()?;
    let items = doc.get("items")?.as_object()?;
    let seed = deep_canvas::document::seed(doc);
    let animated = items.iter().filter(|(_, item)| animates(item));
    let cells = animated.filter_map(|(id, item)| cells(seed, id, item, items).ok());
    let turns = cells.flatten().filter_map(|(_, turns)| turns);
    turns.filter_map(|turns| next_frame(t, turns)).min()
}

/// A column's value at row `i`.
fn cell_of(column: &Column, i: usize) -> Option<Value> {
    match column {
        Column::Const(c) => Some(c.clone()),
        Column::Texts(_) => column.text(i).map(Value::String),
        Column::Numbers(_) => column.number(i).map(|n| json!(n)),
    }
}

pub fn animates(item: &Value) -> bool {
    item.get("kind").and_then(Value::as_str) == Some("marks@1")
        && item.pointer("/params/columns/frames").is_some()
        && item
            .get("params")
            .and_then(Value::as_object)
            .is_some_and(is_atlas)
}

fn cells(
    seed: u64,
    id: &str,
    item: &Value,
    items: &Map<String, Value>,
) -> Result<Vec<(f64, Option<Turns>)>, Refused> {
    let path = format!("items/{id}/params/columns");
    let rows = crate::data::base_rows(id, item, items, &Default::default())?;
    let at = |name: &str, i: usize| rows.columns.get(name).and_then(|c| cell_of(c, i));
    let mut cells = Vec::with_capacity(rows.keys.len());
    for (i, key) in rows.keys.iter().enumerate() {
        let tile = at("tile", i).and_then(|v| v.as_f64()).unwrap_or(0.0);
        let frames = match at("frames", i) {
            None => 1,
            Some(v) => match v.as_f64() {
                Some(f) if (1.0..=255.0).contains(&f) && f.fract() == 0.0 => f as u64,
                _ => return Err(Refused::new("out_of_range", format!("{path}/frames"))),
            },
        };
        if frames == 1 {
            cells.push((tile, None));
            continue;
        }
        let Some(rate) = at("frame_rate", i).as_ref().and_then(rational) else {
            return Err(Refused::new("bad_column", format!("{path}/frame_rate")));
        };
        let phase = match at("phase", i) {
            None => 0.0,
            Some(Value::String(s)) if s == "none" => 0.0,
            Some(Value::String(s)) if s == "hashed" => {
                deep_canvas_drawn::geometry::seeded(seed, key, 0)
            }
            Some(_) => return Err(Refused::new("bad_column", format!("{path}/phase"))),
        };
        cells.push((tile, Some((frames, rate, phase))));
    }
    Ok(cells)
}

pub fn tiles_shown(
    seed: u64,
    id: &str,
    items: &Map<String, Value>,
    t: i64,
) -> Result<Option<Value>, Refused> {
    let Some(item) = items.get(id).filter(|item| animates(item)) else {
        return Ok(None);
    };
    let shown = cells(seed, id, item, items)?
        .into_iter()
        .map(|(tile, turns)| {
            let turned = turns.map_or(0, |(frames, rate, phase)| frame(t, rate, phase, frames));
            tile + turned as f64
        });
    Ok(Some(f64_column(&shown.collect::<Vec<_>>())))
}

/// `items` at `t` flicks with each terrain recipe replaced by the atlas set it expands into, and
/// each animated atlas row's `tile` moved on to the cell of the frame it shows, its `frames`,
/// `frame_rate` and `phase` resolved; `None` when there's nothing to resolve.
pub fn apply(
    doc: &Map<String, Value>,
    items: &Map<String, Value>,
    t: i64,
) -> Result<Option<Map<String, Value>>, Refused> {
    let terrain =
        |item: &Value| item.get("kind").and_then(Value::as_str) == Some(crate::terrain::KIND);
    if !items.values().any(|i| animates(i) || terrain(i)) {
        return Ok(None);
    }
    let seed = deep_canvas::document::seed(doc);
    let mut out = Map::new();
    for (id, item) in items {
        if terrain(item) {
            let (name, set) = crate::terrain::drawn(id, item)?;
            out.insert(name, set);
            continue;
        }
        let tiles = tiles_shown(seed, id, items, t)?;
        let mut item = item.clone();
        let cols = item
            .pointer_mut("/params/columns")
            .and_then(Value::as_object_mut);
        if let (Some(cols), Some(tiles)) = (cols, tiles) {
            for name in ["frames", "frame_rate", "phase"] {
                cols.remove(name);
            }
            cols.insert("tile".into(), tiles);
        }
        out.insert(id.clone(), item);
    }
    Ok(Some(out))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_frame_is_the_same_at_every_time_however_it_is_reached() {
        let rate = (12, 1);
        // Half a second at 12 a second is frame 6 of 8, and a phase of a half moves it four on.
        assert_eq!(frame(FLICKS / 2, rate, 0.0, 8), 6);
        assert_eq!(frame(FLICKS / 2, rate, 0.5, 8), 2);
        // Just before a frame's start it still shows the one before.
        assert_eq!(frame(FLICKS / 12 - 1, rate, 0.0, 8), 0);
        assert_eq!(frame(FLICKS / 12, rate, 0.0, 8), 1);
    }

    #[test]
    fn the_next_frame_starts_where_the_row_turns_to_another() {
        for (frames, rate, phase) in [
            (8, (12, 1), 0.0),
            (8, (12, 1), 0.5),
            (3, (24000, 1001), 0.37),
            (5, (2, 3), 0.9),
        ] {
            let mut t = 0;
            for _ in 0..40 {
                let shown = frame(t, rate, phase, frames);
                let next = next_frame(t, (frames, rate, phase)).expect("it turns on");
                assert_eq!(frame(next - 2, rate, phase, frames), shown);
                assert_ne!(frame(next + 1, rate, phase, frames), shown);
                t = next + 1;
            }
        }
        assert_eq!(next_frame(0, (8, (0, 1), 0.5)), None);
    }

    #[test]
    fn an_isometric_cell_centres_on_its_diamond() {
        let g = Grid {
            shape: Shape::Isometric,
            cell: [32.0, 16.0],
        };
        assert_eq!(g.centre(1.0, 0.0, false), [16.0, 8.0]);
        assert_eq!(g.centre(0.0, 1.0, false), [-16.0, 8.0]);
        assert_eq!(g.centre(2.0, 1.0, false), [16.0, 24.0]);
        assert_eq!(g.centre(1.0, 0.0, true), [32.0, 0.0]);
    }

    /// #536: each hex neighbour is at cube distance 1 and lies across the edge facing it, so the
    /// two cells of every shared edge list each other on opposite edges, and exactly one of them,
    /// the one with the smaller (cy, cx), owns it.
    #[test]
    fn hex_neighbours_face_each_other_and_one_owns_each_edge() {
        let cube = |g: &Grid, [cx, cy]: [i64; 2]| {
            let Shape::Hex { flat, odd } = g.shape else {
                unreachable!("a hex grid")
            };
            let (line, along) = if flat { (cx, cy) } else { (cy, cx) };
            let shift = (line
                - if odd {
                    line.rem_euclid(2)
                } else {
                    -line.rem_euclid(2)
                })
                / 2;
            let (q, r) = if flat {
                (line, along - shift)
            } else {
                (along - shift, line)
            };
            [q, r, -q - r]
        };
        for (flat, odd) in [(false, true), (false, false), (true, true), (true, false)] {
            let g = Grid {
                shape: Shape::Hex { flat, odd },
                cell: [32.0, 28.0],
            };
            for cx in 0..6 {
                for cy in 0..6 {
                    let six = g.neighbours([cx, cy]).expect("a hex grid");
                    let own = g.hit_area([cx, cy]).expect("a hex grid").owns;
                    for (i, n) in six.iter().enumerate() {
                        let [a, b] = [cube(&g, [cx, cy]), cube(&g, *n)];
                        let d = (0..3).map(|k| (a[k] - b[k]).abs()).max();
                        assert_eq!(d, Some(1), "{flat} {odd}: ({cx}, {cy}) edge {i} → {n:?}");
                        let back = g.neighbours(*n).expect("a hex grid");
                        assert_eq!(
                            back[(i + 3) % 6],
                            [cx, cy],
                            "{flat} {odd}: ({cx}, {cy}) edge {i}"
                        );
                        let theirs = g.hit_area(*n).expect("a hex grid").owns[(i + 3) % 6];
                        assert_ne!(own[i], theirs, "{flat} {odd}: ({cx}, {cy}) edge {i}");
                        assert_eq!(own[i], (cy, cx) < (n[1], n[0]));
                    }
                }
            }
        }
        // Counterclockwise on screen: a pointy cell's edge 0 faces +x and edge 1 is up and to the
        // right; a flat cell's edge 0 is between +x and −y and edge 1 faces −y.
        let at = |g: &Grid, c: [i64; 2]| g.centre(c[0] as f64, c[1] as f64, false);
        let pointy = Grid {
            shape: Shape::Hex {
                flat: false,
                odd: true,
            },
            cell: [32.0, 28.0],
        };
        let n = pointy.neighbours([1, 1]).expect("a hex grid");
        assert_eq!(
            [at(&pointy, n[0]), at(&pointy, n[1])],
            [[80.0, 21.0], [64.0, 0.0]]
        );
        let flat = Grid {
            shape: Shape::Hex {
                flat: true,
                odd: true,
            },
            cell: [32.0, 28.0],
        };
        let n = flat.neighbours([1, 1]).expect("a hex grid");
        assert_eq!(
            [at(&flat, n[0]), at(&flat, n[1])],
            [[48.0, 28.0], [24.0, 14.0]]
        );
    }

    /// #535: a free row scaled 2 about its centre covers twice its cell there, unturned or
    /// turned; a scale of 0 is refused, naming the column.
    #[test]
    fn a_free_row_scales_about_its_centre() {
        let params = json!({"mark": "image", "place": "free", "grid": {"cell": [4, 2]},
            "atlas": {"asset": "a".repeat(64), "cell": [8, 4]}});
        let params = params.as_object().expect("an object");
        let rows = |scale: f64, angle: f64| Rows {
            keys: vec!["0".into()],
            columns: [("x", 10.0), ("y", 3.0), ("scale", scale), ("angle", angle)]
                .into_iter()
                .map(|(k, v)| (k.to_string(), Column::Numbers(vec![v])))
                .collect(),
            ..Rows::default()
        };
        let bounds = |scale, angle| match &marks(
            "s",
            params,
            &rows(scale, angle),
            [0.0, 0.0],
            Planted::None,
        )
        .expect("drawn")[0]
        {
            Mark::Image { bounds, turn, .. } => (*bounds, *turn),
            _ => unreachable!("an image"),
        };
        assert_eq!(bounds(2.0, 0.0), ([6.0, 1.0, 8.0, 4.0], 0.0));
        assert_eq!(bounds(2.0, 90.0), ([6.0, 1.0, 8.0, 4.0], 90.0));
        let refused = tiles("s", params, &rows(0.0, 0.0), Planted::None).expect_err("refused");
        assert_eq!(
            (refused.code, refused.path.as_str()),
            ("out_of_range", "items/s/params/columns/scale")
        );
    }

    /// A hit area's outline in the set's u, with the edges it owns.
    type Outline = Option<(Vec<[f64; 2]>, Vec<bool>)>;

    /// #2386: a set of `grid` and `atlas` fields with one row a value of each column, as its
    /// rows draw in order: each row's key, quad, turn and hit area.
    fn drawn(
        grid: Value,
        atlas: Value,
        columns: &[(&str, &[f64])],
    ) -> Vec<(String, [f64; 4], f64, Outline)> {
        let mut params = json!({"mark": "image", "grid": grid, "atlas": {"asset": "a".repeat(64), "cell": [16, 32]}});
        for (field, value) in atlas.as_object().expect("an object") {
            params["atlas"][field] = value.clone();
        }
        if columns.iter().any(|(name, _)| *name == "x") {
            params["place"] = json!("free");
        }
        let rows = Rows {
            keys: (0..columns[0].1.len()).map(|i| i.to_string()).collect(),
            columns: (columns.iter())
                .map(|(k, v)| (k.to_string(), Column::Numbers(v.to_vec())))
                .collect(),
            ..Rows::default()
        };
        let params = params.as_object().expect("an object");
        (marks("s", params, &rows, [0.0, 0.0], Planted::None)
            .expect("drawn")
            .iter())
        .map(|m| match m {
            Mark::Image {
                item,
                bounds: b,
                turn,
                tile,
                ..
            } => {
                let hit = tile.and_then(|t| t.hit).map(|a| {
                    let at = |[u, v]: &[f64; 2]| [b[0] + u * b[2], b[1] + v * b[3]];
                    (a.outline().iter().map(at).collect(), a.owns().to_vec())
                });
                (item.clone(), *b, *turn, hit)
            }
            _ => unreachable!("an image"),
        })
        .collect()
    }

    /// #2386: a row's quad is `draw` times its `scale` with its anchor on its cell's centre, and
    /// a grid row's hit area stays its cell, its two lower edges its own: a square's (so the
    /// vertex four cells share goes to the one above and left of it), an isometric cell's
    /// diamond and a hex cell's hexagon, unscaled and unturned whatever its quad does.
    #[test]
    fn a_tile_draws_from_its_anchor_and_is_hit_through_its_cell() {
        let tall = json!({"draw": [16, 32], "anchor": [0.5, 0.75]});
        let lower = vec![false, false, true, true];
        let square = json!({"shape": "square", "cell": [16, 16]});
        let cell = vec![[40.0, 40.0], [24.0, 40.0], [24.0, 56.0], [40.0, 56.0]];
        let tree = drawn(
            square.clone(),
            tall.clone(),
            &[("cx", &[2.0]), ("cy", &[3.0])],
        );
        assert_eq!(tree[0].1, [24.0, 24.0, 16.0, 32.0]);
        assert_eq!(tree[0].3, Some((cell.clone(), lower.clone())));
        // Turned a quarter about its foot, (32, 48), the quad lies to the right of it.
        let foot = json!({"draw": [16, 32], "anchor": [0.5, 1]});
        let turned = drawn(
            square,
            foot,
            &[("cx", &[2.0]), ("cy", &[3.0]), ("angle", &[90.0])],
        );
        assert_eq!((turned[0].1, turned[0].2), ([40.0, 32.0, 16.0, 32.0], 90.0));
        assert_eq!(turned[0].3, Some((cell, lower.clone())));
        // On an isometric grid at scale 2, cell (1, 0) centres on (32, 16).
        let iso = json!({"shape": "isometric", "cell": [64, 32]});
        let wall = json!({"draw": [64, 64], "anchor": [0.5, 0.75]});
        let block = drawn(
            iso,
            wall,
            &[("cx", &[1.0]), ("cy", &[0.0]), ("scale", &[2.0])],
        );
        assert_eq!(block[0].1, [-32.0, -80.0, 128.0, 128.0]);
        let diamond = vec![[64.0, 16.0], [32.0, 0.0], [0.0, 16.0], [32.0, 32.0]];
        assert_eq!(block[0].3, Some((diamond, lower)));
        // On a pointy odd hex grid, cell (1, 1) centres on (48, 21).
        let hex = json!({"shape": "hex", "cell": [32, 28]});
        let pillar = json!({"draw": [32, 56], "anchor": [0.5, 0.75]});
        let post = drawn(hex, pillar, &[("cx", &[1.0]), ("cy", &[1.0])]);
        assert_eq!(post[0].1, [32.0, -21.0, 32.0, 56.0]);
        let hexagon = vec![
            [64.0, 28.0],
            [64.0, 14.0],
            [48.0, 7.0],
            [32.0, 14.0],
            [32.0, 28.0],
            [48.0, 35.0],
        ];
        let owned = vec![true, false, false, false, true, true];
        assert_eq!(post[0].3, Some((hexagon, owned)));
    }

    /// #2386: a free row is hit through its quad, and rows draw in order of their cells' centres
    /// though their quads lie the other way: (0, 0), ten times the size and hung a quad's height
    /// below its cell, draws before (0, 1), whose whole quad lies above it.
    #[test]
    fn a_free_row_has_no_cell_and_rows_draw_by_their_cells_never_their_quads() {
        let square = json!({"shape": "square", "cell": [16, 16]});
        let foot = json!({"draw": [16, 32], "anchor": [0.5, 1]});
        let free = drawn(square.clone(), foot, &[("x", &[100.0]), ("y", &[50.0])]);
        assert_eq!((free[0].1, &free[0].3), ([92.0, 18.0, 16.0, 32.0], &None));
        let hung = json!({"draw": [16, 32], "anchor": [0.5, -1]});
        let columns: [(&str, &[f64]); 3] = [
            ("cx", &[0.0, 0.0]),
            ("cy", &[1.0, 0.0]),
            ("scale", &[1.0, 10.0]),
        ];
        let two = drawn(square, hung, &columns);
        assert_eq!(
            (two[0].0.as_str(), two[0].1),
            ("s#1", [-80.0, 320.0, 160.0, 320.0])
        );
        assert_eq!(
            (two[1].0.as_str(), two[1].1),
            ("s#0", [-8.0, 48.0, 16.0, 32.0])
        );
    }

    /// #2386: a `draw` that isn't two numbers above 0 and an `anchor` that isn't two numbers are
    /// refused, naming the field.
    #[test]
    fn a_draw_or_an_anchor_that_isnt_two_numbers_is_refused_naming_it() {
        for (field, value, code) in [
            ("draw", json!("wide"), "bad_doc"),
            ("draw", json!([16, 32, 1]), "bad_doc"),
            ("draw", json!([16, -32]), "out_of_range"),
            ("anchor", json!(0.5), "bad_doc"),
            ("anchor", json!([0.5, "top"]), "bad_doc"),
        ] {
            let params = json!({"mark": "image", "grid": {"cell": [16, 16]},
                "atlas": {"asset": "a".repeat(64), "cell": [16, 32], field: value}});
            let params = params.as_object().expect("an object");
            let refused = marks("s", params, &Rows::default(), [0.0, 0.0], Planted::None)
                .expect_err("refused");
            assert_eq!(
                (refused.code, refused.path),
                (code, format!("items/s/params/atlas/{field}")),
                "{params:?}"
            );
        }
    }

    /// One part as it draws: its px of the cell, one copy's rect, the rect it covers and the axes
    /// it repeats along.
    type Drawn = ([f64; 4], [f64; 4], [f64; 4], [bool; 2]);

    /// #2039: what a row of a 20 × 30 px cell cut 2, 4, 6 and 8 px from its left, top, right and
    /// bottom draws in `bounds`, part by part, line by line.
    fn cut(flip: u8, fill: SliceFill, center: bool, scale: f64, bounds: [f64; 4]) -> Vec<Drawn> {
        let slice = Slice {
            sides: [2.0, 4.0, 6.0, 8.0],
            fill: [fill; 2],
            center,
            scale,
        };
        let cell = AtlasCell {
            index: 0,
            cell: [20.0, 30.0],
            margin: [0.0; 2],
            separation: [0.0; 2],
            flip,
            hit: None,
            cut: Some(Cut::Nine(slice)),
        };
        parts(Some(&cell), bounds)
            .map(|p| match p.cell.and_then(|c| c.cut) {
                Some(Cut::Part(px)) => (px, p.to, p.over, p.repeat),
                _ => unreachable!("a part"),
            })
            .collect()
    }

    /// #2039: a sliced row's corners draw at their own size times its scale, each edge runs along
    /// one axis and the centre fills the rest: stretched; tiled at the tile's own size from the
    /// run's start, the last one cut at its end; or tiled a whole number of times, at least once.
    /// A flipped row's sides turn with its cell.
    #[test]
    fn a_sliced_row_draws_its_cell_in_nine_parts() {
        let (stretch, tile, fit) = (SliceFill::Stretch, SliceFill::Tile, SliceFill::TileFit);
        let b = [10.0, 20.0, 100.0, 60.0];
        let once = |px: [f64; 4], at: [f64; 4]| (px, at, at, [false; 2]);
        let nine = cut(0, stretch, true, 1.0, b);
        assert_eq!(nine.len(), 9);
        assert_eq!(nine[0], once([0.0, 0.0, 2.0, 4.0], [10.0, 20.0, 2.0, 4.0]));
        assert_eq!(
            nine[1],
            once([2.0, 0.0, 12.0, 4.0], [12.0, 20.0, 92.0, 4.0])
        );
        assert_eq!(
            nine[4],
            once([2.0, 4.0, 12.0, 18.0], [12.0, 24.0, 92.0, 48.0])
        );
        assert_eq!(
            nine[8],
            once([14.0, 22.0, 6.0, 8.0], [104.0, 72.0, 6.0, 8.0])
        );
        assert_eq!(cut(0, stretch, false, 1.0, b).len(), 8);
        // At scale 2 a corner is 4 × 8 u, and a tile of the top edge's 12 px is 24 u: three and
        // a half across the 84 u between the corners.
        let tiled = cut(0, tile, true, 2.0, b);
        assert_eq!(tiled[0], once([0.0, 0.0, 2.0, 4.0], [10.0, 20.0, 4.0, 8.0]));
        let (top, left) = ([14.0, 20.0, 84.0, 8.0], [10.0, 28.0, 4.0, 36.0]);
        assert_eq!(
            tiled[1],
            (
                [2.0, 0.0, 12.0, 4.0],
                [14.0, 20.0, 24.0, 8.0],
                top,
                [true, false]
            )
        );
        assert_eq!(tiled[3], ([0.0, 4.0, 2.0, 18.0], left, left, [false, true]));
        assert_eq!(tiled[4].1, [14.0, 28.0, 24.0, 36.0]);
        assert_eq!(tiled[4].3, [true, true]);
        // Fitted, the 90 u between the corners of a row 106 u wide hold four tiles of 22.5 u,
        // and the 2 u of a row 18 u wide hold one.
        let fitted = cut(0, fit, true, 2.0, [10.0, 20.0, 106.0, 60.0]);
        assert_eq!(
            (fitted[1].1, fitted[1].2),
            ([14.0, 20.0, 22.5, 8.0], [14.0, 20.0, 90.0, 8.0])
        );
        let least = cut(0, fit, true, 2.0, [10.0, 20.0, 18.0, 60.0]);
        assert_eq!(
            (least[1].1, least[1].3),
            ([14.0, 20.0, 2.0, 8.0], [true, false])
        );
        // Turned a quarter and flipped across, the cell's bottom left corner draws top left, 8
        // u wide and 2 u tall, and its left edge runs along the top.
        let flipped = cut(5, stretch, true, 1.0, b);
        assert_eq!(
            flipped[0],
            once([0.0, 22.0, 2.0, 8.0], [10.0, 20.0, 8.0, 2.0])
        );
        assert_eq!(
            flipped[1],
            once([0.0, 4.0, 2.0, 18.0], [18.0, 20.0, 88.0, 2.0])
        );
    }

    /// #2039: `slice` is refused on a set whose rows sit on cells, without `w` or `h`, and with
    /// sides that leave no texel between them; a row smaller than its corners is refused naming
    /// the row and the smallest size, and one of exactly that size is taken.
    #[test]
    fn a_slice_that_cant_draw_is_refused_naming_it() {
        let refusal = |place: &str, sides: [u8; 4], columns: &[(&str, f64)]| {
            let [left, top, right, bottom] = sides;
            let params = json!({"mark": "image", "place": place, "grid": {"cell": [24, 24]},
                "slice": {"left": left, "top": top, "right": right, "bottom": bottom},
                "atlas": {"asset": "a".repeat(64), "cell": [24, 24]}});
            let rows = Rows {
                keys: vec!["k".into()],
                columns: (columns.iter())
                    .map(|(k, v)| (k.to_string(), Column::Numbers(vec![*v])))
                    .collect(),
                ..Rows::default()
            };
            let params = params.as_object().expect("an object");
            marks("s", params, &rows, [0.0, 0.0], Planted::None)
                .err()
                .map(|r| (r.code, r.path))
        };
        let named = |code: &'static str, path: &str| Some((code, path.to_string()));
        let free = [("x", 50.0), ("y", 50.0), ("w", 16.0), ("h", 40.0)];
        assert_eq!(refusal("free", [8; 4], &free), None);
        let on_cells = [("cx", 0.0), ("cy", 0.0), ("w", 16.0), ("h", 40.0)];
        assert_eq!(
            refusal("cell", [8; 4], &on_cells),
            named("bad_doc", "items/s/params/slice")
        );
        assert_eq!(
            refusal("free", [8; 4], &free[..3]),
            named("bad_column", "items/s/params/columns/h")
        );
        assert_eq!(
            refusal("free", [12, 8, 12, 8], &free),
            named("out_of_range", "items/s/params/slice")
        );
        let short = [("x", 50.0), ("y", 50.0), ("w", 16.0), ("h", 15.0)];
        let said = "items/s/params/columns/h: s#k is 15 u tall, and its corners take 16 u";
        assert_eq!(refusal("free", [8; 4], &short), named("out_of_range", said));
        // At check the row is the issue's ID, and its message holds the smallest size.
        let frame = |path: &str| Refused::new("out_of_range", path);
        let issue = short_row("s", &frame(said)).expect("a short row");
        assert_eq!(
            (issue.ids, issue.path.as_str(), issue.what.as_str()),
            (
                vec!["s#k".to_string()],
                "items/s/params/columns/h",
                "s#k is 15 u tall, and its corners take 16 u"
            )
        );
        assert!(short_row("s", &frame("items/s/params/slice")).is_none());
    }

    /// #2039: a row's content key holds its slice, so a set whose `fill` alone changes is drawn
    /// again.
    #[test]
    fn a_rows_key_holds_its_slice() {
        let key = |fill: &str| {
            let params = json!({"mark": "image", "place": "free", "grid": {"cell": [24, 24]},
                "slice": {"left": 8, "top": 8, "right": 8, "bottom": 8}, "fill": fill,
                "atlas": {"asset": "a".repeat(64), "cell": [24, 24]}});
            let rows = Rows {
                keys: vec!["k".into()],
                columns: [("x", 50.0), ("y", 50.0), ("w", 40.0), ("h", 40.0)]
                    .into_iter()
                    .map(|(k, v)| (k.to_string(), Column::Numbers(vec![v])))
                    .collect(),
                ..Rows::default()
            };
            let params = params.as_object().expect("an object");
            marks("s", params, &rows, [0.0, 0.0], Planted::None).expect("drawn")[0].key(0)
        };
        assert_eq!(key("tile"), key("tile"));
        assert_ne!(key("tile"), key("stretch"));
    }
}
