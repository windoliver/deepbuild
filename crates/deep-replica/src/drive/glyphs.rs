//! Text as the replica sees it: every run of glyphs the last frame drew, with the string it spells and its bounds.
//!
//! A script panel's text has no element of its own, so nothing observes it and GPUI's accessibility tree, which a
//! headless window never activates, doesn't hold it either. What the replica does see is everything the frame asks
//! the platform for: the lines the text system shapes, the glyph tiles the atlas hands out, and the scene the
//! renderer is given. The scene lists glyph sprites by tile, not in the order they were painted, so each sprite's pen
//! position is worked back from its tile's raster offset; glyphs on one baseline under one clip, left to right, are
//! the candidates, and a drawn string is the longest shaped line whose painted glyphs they spell. The renderer
//! presents nothing (a headless frame has nowhere to go) and draws pixels only when a screenshot asks for them.

use std::{
    collections::{BTreeMap, HashMap, HashSet},
    sync::{Arc, Mutex},
};

use deep_shell::ui::glyph_tiles::{self, GlyphKey, GlyphTile};
use deep_shell::ui::{Bounds, Hsla, Paint, ScaledPixels, Window};

type Row = ([i32; 4], i32);
type Placed = (f32, GlyphKey, Sprite);

const MIN_CUT: usize = 4;

#[derive(Default)]
struct Seen {
    tiles: HashMap<[u32; 3], GlyphTile>,
    lines: HashMap<Vec<GlyphKey>, String>,
    bags: HashMap<Vec<GlyphKey>, String>,
    blank: HashSet<GlyphKey>,
    svgs: HashMap<u64, (String, [i64; 2])>,
    sprites: Vec<Sprite>,
    drawn_svgs: Vec<Drawn>,
    painted: Vec<Painted>,
    scale: Option<f32>,
}

#[derive(Clone, Copy)]
struct Sprite {
    tile: [u32; 3],
    bounds: Bounds<ScaledPixels>,
    clip: Bounds<ScaledPixels>,
    color: Hsla,
}

/// One string the frame drew: its text, its bounds in device pixels, and whether any of it shows inside its clip.
#[derive(Clone, Debug, PartialEq)]
pub struct Run {
    pub text: String,
    pub bounds: [i64; 4],
    pub visible: bool,
    /// The part of `bounds` its clip lets show.
    pub drawn: [i64; 4],
    /// Its clip cut glyphs off its end: `text` is the whole string, and `bounds` only what was painted.
    pub cut: bool,
    /// The size in points its glyphs were shaped at, and the font family they were asked for by (#1458).
    pub size: f32,
    pub face: String,
    /// The weight its glyphs were shaped at: 400 regular, 500 medium (#1461).
    pub weight: f32,
    pub color: String,
    pub tabular: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Painted {
    pub bounds: [i64; 4],
    pub fill: String,
    pub border: String,
    pub widths: [f32; 4],
    pub blur: Option<f32>,
}

/// #1592: one SVG the frame drew, such as an icon or a status mark: the path GPUI keyed its tile by, the size it was
/// drawn at and its bounds, in device pixels, and whether any of it shows inside its clip.
#[derive(Clone, Debug, PartialEq)]
pub struct Drawn {
    pub path: String,
    pub size: [i64; 2],
    pub bounds: [i64; 4],
    pub visible: bool,
}

/// What the replica's platform saw, shared by the text system, the atlas and the renderer it wraps.
#[derive(Clone, Default)]
pub struct Glyphs(Arc<Mutex<Seen>>);

impl Glyphs {
    /// The strings the last frame drew, top to bottom and left to right.
    pub fn runs(&self) -> Vec<Run> {
        let seen = self.0.lock().expect("glyphs");
        let mut rows: BTreeMap<Row, Vec<Placed>> = BTreeMap::new();
        let mut sizes: HashMap<[u32; 3], f32> = HashMap::new();
        for sprite in &seen.sprites {
            let Some(GlyphTile {
                glyph: key,
                offset,
                size,
                ..
            }) = seen
                .tiles
                .get(&sprite.tile)
                .filter(|tile| !seen.blank.contains(&tile.glyph))
            else {
                continue;
            };
            sizes.insert(sprite.tile, *size);
            let pen = [
                sprite.bounds.origin.x.0 - offset[0],
                sprite.bounds.origin.y.0 - offset[1],
            ];
            let c = sprite.clip;
            let clip = [c.origin.x.0, c.origin.y.0, c.size.width.0, c.size.height.0]
                .map(|v| v.round() as i32);
            rows.entry((clip, pen[1].round() as i32))
                .or_default()
                .push((pen[0], *key, *sprite));
        }
        // A mark shaped off its line's baseline, as Arabic's are, paints up to about half an em from it (#1808): under one
        // clip, a row within half an em of a larger row is that row's. Lines under one clip are a line's height apart.
        let scale = seen.scale.unwrap_or(2.);
        let mut clips: BTreeMap<[i32; 4], Vec<(i32, Vec<Placed>)>> = BTreeMap::new();
        for ((clip, y), glyphs) in rows {
            clips.entry(clip).or_default().push((y, glyphs));
        }
        let mut lines: Vec<Vec<Placed>> = Vec::new();
        for (_, mut rows) in clips {
            rows.sort_by_key(|(y, glyphs)| (std::cmp::Reverse(glyphs.len()), *y));
            let mut anchors: Vec<(i32, f32, Vec<Placed>)> = Vec::new();
            for (y, glyphs) in rows {
                let em = glyphs
                    .iter()
                    .filter_map(|(_, _, sprite)| sizes.get(&sprite.tile))
                    .fold(0f32, |em, size| em.max(size * scale));
                let near = anchors
                    .iter_mut()
                    .filter(|(at, em_at, _)| ((at - y).abs() as f32) <= em.max(*em_at) / 2.)
                    .min_by_key(|(at, ..)| (at - y).abs());
                match near {
                    Some((.., on)) => on.extend(glyphs),
                    None => anchors.push((y, em, glyphs)),
                }
            }
            lines.extend(anchors.into_iter().map(|(.., glyphs)| glyphs));
        }
        let mut runs = Vec::new();
        for row in &mut lines {
            row.sort_by(|a, b| a.0.total_cmp(&b.0));
            let glyphs: Vec<(GlyphKey, Sprite)> =
                row.iter().map(|(_, key, sprite)| (*key, *sprite)).collect();
            let mut at = 0;
            while at < glyphs.len() {
                // The longest shaped line that spells the glyphs from here on, in their order, else in any.
                let found = (at + 1..=glyphs.len())
                    .rev()
                    .find_map(|end| {
                        let key: Vec<GlyphKey> = glyphs[at..end].iter().map(|(k, _)| *k).collect();
                        seen.lines.get(&key).map(|text| (end, text.clone()))
                    })
                    .or_else(|| {
                        (at + 1..=glyphs.len()).rev().find_map(|end| {
                            let bag = bag(glyphs[at..end].iter().map(|(k, _)| *k).collect());
                            seen.bags.get(&bag).map(|text| (end, text.clone()))
                        })
                    });
                // GPUI paints no glyph wholly past a clip, so a line that runs past one spells only its start.
                let cut = found
                    .is_none()
                    .then(|| started(&seen.lines, &glyphs[at..]))
                    .flatten();
                let (end, text) = found
                    .or(cut.clone().map(|text| (glyphs.len(), text)))
                    .unwrap_or((at + 1, String::new()));
                if !text.is_empty() {
                    let mut drawn = run(text, &glyphs[at..end]);
                    drawn.cut = cut.is_some();
                    let (_, sprite) = glyphs[at];
                    let tile = seen.tiles.get(&sprite.tile);
                    drawn.size = sizes.get(&sprite.tile).copied().unwrap_or_default();
                    drawn.face = tile.map(|t| t.family.clone()).unwrap_or_default();
                    drawn.weight = tile.map_or(0., |t| t.weight);
                    drawn.color = hex(sprite.color);
                    drawn.tabular = glyphs[at..end]
                        .iter()
                        .any(|(_, s)| seen.tiles.get(&s.tile).is_some_and(|t| t.tabular));
                    runs.push(drawn);
                }
                at = end;
            }
        }
        runs.sort_by_key(|r| (r.bounds[1], r.bounds[0]));
        runs
    }

    pub fn svgs(&self) -> Vec<Drawn> {
        self.0.lock().expect("glyphs").drawn_svgs.clone()
    }

    pub fn painted(&self) -> Vec<Painted> {
        self.0.lock().expect("glyphs").painted.clone()
    }

    pub fn keep_scene(&self, window: &Window) {
        let new = glyph_tiles::take_glyph_tiles();
        let scale = window.scale_factor();
        let mut seen = self.0.lock().expect("glyphs");
        seen.tiles.extend(new.tiles);
        seen.blank.extend(new.blank);
        seen.svgs.extend(new.svgs);
        for (keys, text) in new.lines {
            seen.bags.insert(bag(keys.clone()), text.clone());
            seen.lines.insert(keys, text);
        }
        seen.sprites = window
            .scene()
            .iter()
            .filter_map(|p| match p.paint {
                Paint::Glyph { page, uv, color } => Some(Sprite {
                    tile: glyph_tiles::tile_at(page, uv),
                    bounds: p.bounds.scale(scale),
                    clip: p.clip.scale(scale),
                    color,
                }),
                _ => None,
            })
            .collect();
        let whole = |v: f32| v.round() as i64;
        seen.painted = window
            .scene()
            .iter()
            .filter(|p| !p.private)
            .filter_map(|p| {
                let (fill, border, widths, blur) = match &p.paint {
                    Paint::Quad {
                        background,
                        border_color,
                        border,
                        ..
                    } => (
                        hex(*background),
                        hex(*border_color),
                        [border.top.0, border.right.0, border.bottom.0, border.left.0],
                        None,
                    ),
                    Paint::Shadow { color, blur, .. } => {
                        (hex(*color), String::new(), [0.; 4], Some(blur.0))
                    }
                    _ => return None,
                };
                let shown = p.bounds.intersect(&p.clip).scale(scale);
                let bounds = [
                    whole(shown.origin.x.0),
                    whole(shown.origin.y.0),
                    whole(shown.size.width.0),
                    whole(shown.size.height.0),
                ];
                (bounds[2] > 0 && bounds[3] > 0).then_some(Painted {
                    bounds,
                    fill,
                    border,
                    widths,
                    blur,
                })
            })
            .collect();
        let drawn_svgs = window
            .scene()
            .iter()
            .filter_map(|p| {
                let Paint::Image { image, .. } = &p.paint else {
                    return None;
                };
                let (path, size) = seen.svgs.get(&image.id)?;
                let (b, clip) = (p.bounds.scale(scale), p.clip.scale(scale));
                Some(Drawn {
                    path: path.clone(),
                    size: *size,
                    bounds: [
                        whole(b.origin.x.0),
                        whole(b.origin.y.0),
                        whole(b.size.width.0),
                        whole(b.size.height.0),
                    ],
                    visible: b.intersects(&clip),
                })
            })
            .collect();
        seen.drawn_svgs = drawn_svgs;
    }

    pub fn draw_at(&self, scale: f32) {
        self.0.lock().expect("glyphs").scale = Some(scale);
    }

    pub fn watch() -> Glyphs {
        glyph_tiles::watch_glyph_tiles(true);
        Glyphs::default()
    }
}

/// Glyphs in no order: sorted by font and glyph.
fn bag(mut keys: Vec<GlyphKey>) -> Vec<GlyphKey> {
    keys.sort();
    keys
}

fn run(text: String, glyphs: &[(GlyphKey, Sprite)]) -> Run {
    let (mut x0, mut y0, mut x1, mut y1) = (f32::MAX, f32::MAX, f32::MIN, f32::MIN);
    let mut visible = false;
    let (mut dx0, mut dy0, mut dx1, mut dy1) = (f32::MAX, f32::MAX, f32::MIN, f32::MIN);
    for (_, sprite) in glyphs {
        let b = sprite.bounds;
        x0 = x0.min(b.origin.x.0);
        y0 = y0.min(b.origin.y.0);
        x1 = x1.max(b.origin.x.0 + b.size.width.0);
        y1 = y1.max(b.origin.y.0 + b.size.height.0);
        if b.intersects(&sprite.clip) {
            visible = true;
            let shown = b.intersect(&sprite.clip);
            dx0 = dx0.min(shown.origin.x.0);
            dy0 = dy0.min(shown.origin.y.0);
            dx1 = dx1.max(shown.origin.x.0 + shown.size.width.0);
            dy1 = dy1.max(shown.origin.y.0 + shown.size.height.0);
        }
    }
    let whole = |x0: f32, y0: f32, x1: f32, y1: f32| {
        let (x0, y0) = (x0.floor() as i64, y0.floor() as i64);
        [x0, y0, x1.ceil() as i64 - x0, y1.ceil() as i64 - y0]
    };
    Run {
        text,
        bounds: whole(x0, y0, x1, y1),
        visible,
        drawn: if visible {
            whole(dx0, dy0, dx1, dy1)
        } else {
            [0; 4]
        },
        cut: false,
        size: 0.,
        face: String::new(),
        weight: 0.,
        color: String::new(),
        tabular: false,
    }
}

fn hex(color: Hsla) -> String {
    let c = color.to_rgb();
    let byte = |v: f32| (v.clamp(0., 1.) * 255.).round() as u8;
    format!(
        "#{:02x}{:02x}{:02x}{:02x}",
        byte(c.r),
        byte(c.g),
        byte(c.b),
        byte(c.a)
    )
}

/// The shaped line `glyphs` starts, when they run up to their clip's far edge, as a line cut off there does. The
/// shortest such line, then the first by its text, so a run reads the same every time.
fn started(
    lines: &HashMap<Vec<GlyphKey>, String>,
    glyphs: &[(GlyphKey, Sprite)],
) -> Option<String> {
    let (_, last) = glyphs.last()?;
    let (right, clip) = (
        last.bounds.origin.x.0 + last.bounds.size.width.0,
        last.clip.origin.x.0 + last.clip.size.width.0,
    );
    if glyphs.len() < MIN_CUT || right + 2. * last.bounds.size.height.0 < clip {
        return None;
    }
    let keys: Vec<GlyphKey> = glyphs.iter().map(|(key, _)| *key).collect();
    lines
        .iter()
        .filter(|(line, _)| line.len() > keys.len() && line.starts_with(&keys))
        .map(|(line, text)| (line.len(), text))
        .min()
        .map(|(_, text)| text.clone())
}
