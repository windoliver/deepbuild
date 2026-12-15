use std::cell::RefCell;
use std::collections::{BTreeMap, HashMap, HashSet};

use deep_text::{Glyph, Role, Shaped, PAGE, PHASES};

use super::geometry::{Pixels, Point};
use super::style::TextStyle;
use super::window::Window;

pub type GlyphKey = (u64, u32, u32);

#[derive(Clone, Debug, PartialEq)]
pub struct GlyphTile {
    pub glyph: GlyphKey,
    pub offset: [f32; 2],
    pub size: f32,
    pub family: String,
    pub weight: f32,
    pub tabular: bool,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct SeenGlyphs {
    pub tiles: HashMap<[u32; 3], GlyphTile>,
    pub lines: Vec<(Vec<GlyphKey>, String)>,
    pub blank: HashSet<GlyphKey>,
    pub svgs: HashMap<u64, (String, [i64; 2])>,
}

thread_local! {
    static SEEN: RefCell<Option<SeenGlyphs>> = const { RefCell::new(None) };
}

pub fn watch_glyph_tiles(on: bool) {
    SEEN.with(|seen| *seen.borrow_mut() = on.then(SeenGlyphs::default));
}

pub fn take_glyph_tiles() -> SeenGlyphs {
    SEEN.with(|seen| {
        seen.borrow_mut()
            .as_mut()
            .map(std::mem::take)
            .unwrap_or_default()
    })
}

pub fn tile_at(page: u32, uv: [f32; 4]) -> [u32; 3] {
    let at = |v: f32| (v * PAGE as f32).round() as u32;
    [page, at(uv[0]), at(uv[1])]
}

fn pen(at: f32) -> (i32, u8) {
    let steps = (at * f32::from(PHASES)).round() as i32;
    let whole = steps.div_euclid(i32::from(PHASES));
    (whole, (steps - whole * i32::from(PHASES)) as u8)
}

fn asked_in(glyph: &Glyph, family: &str) -> String {
    let asked = match family {
        deep_canvas_marks::look::SYSTEM_FACE => Role::Body.family(),
        family => family,
    };
    let face = deep_text::face_of(&glyph.font).map(|face| face.family);
    if face.is_some_and(|face| face == asked) {
        family.to_owned()
    } else {
        String::new()
    }
}

fn key(glyph: &Glyph) -> GlyphKey {
    (glyph.font.data.id(), glyph.font.index, glyph.id)
}

type Row = (Vec<(f32, GlyphKey)>, [usize; 2]);

fn record(shaped: &Shaped, tiles: Vec<([u32; 3], GlyphTile)>) {
    let clusters = deep_text::unicode::grapheme_clusters(&shaped.shown);
    let mut blank = HashSet::new();
    let mut rows: BTreeMap<u32, Row> = BTreeMap::new();
    for glyph in &shaped.glyphs {
        let text = clusters.get(glyph.grapheme).copied().unwrap_or_default();
        let (painted, span) = rows
            .entry(glyph.y.to_bits())
            .or_insert_with(|| (Vec::new(), [glyph.grapheme; 2]));
        span[0] = span[0].min(glyph.grapheme);
        span[1] = span[1].max(glyph.grapheme);
        if text.starts_with(char::is_whitespace) {
            blank.insert(key(glyph));
        } else {
            painted.push((glyph.x, key(glyph)));
        }
    }
    let lines: Vec<(Vec<GlyphKey>, String)> = rows
        .into_values()
        .filter(|(painted, _)| !painted.is_empty())
        .map(|(mut painted, [first, last])| {
            painted.sort_by(|a, b| a.0.total_cmp(&b.0));
            let text = clusters
                .get(first..=last)
                .map(|c| c.concat())
                .unwrap_or_default();
            (painted.into_iter().map(|g| g.1).collect(), text)
        })
        .collect();
    SEEN.with(|seen| {
        if let Some(seen) = seen.borrow_mut().as_mut() {
            seen.tiles.extend(tiles);
            seen.blank.extend(blank);
            seen.lines.extend(lines);
        }
    });
}

pub(crate) fn note_svg(image: u64, data: u64, size: [u32; 2]) {
    SEEN.with(|seen| {
        if let Some(seen) = seen.borrow_mut().as_mut() {
            seen.svgs.insert(
                image,
                (format!("__binary_svg__{data}"), size.map(i64::from)),
            );
        }
    });
}

fn watching() -> bool {
    SEEN.with(|seen| seen.borrow().is_some())
}

pub(crate) fn note(window: &mut Window, shaped: &Shaped, origin: Point<Pixels>, style: &TextStyle) {
    if !watching() {
        return;
    }
    let scale = window.scale_factor();
    let family = style
        .font_family
        .clone()
        .unwrap_or_else(|| Role::Body.family().to_owned());
    let weight = f32::from(style.weight());
    let tabular = style.font_features.as_ref().is_some_and(|f| f.tabular());
    let mut tiles = Vec::new();
    for glyph in &shaped.glyphs {
        let (_, phase_x) = pen((origin.x.0 + glyph.x) * scale);
        let (_, phase_y) = pen((origin.y.0 + glyph.y) * scale);
        let placed = window.text.atlas.glyph_at(
            &glyph.font,
            glyph.id,
            &glyph.coords,
            glyph.size * scale,
            [phase_x, phase_y],
            glyph.skew,
        );
        if let Some(p) = placed {
            tiles.push((
                [p.page, p.x, p.y],
                GlyphTile {
                    glyph: key(glyph),
                    offset: [p.left as f32, p.top as f32],
                    size: glyph.size,
                    family: asked_in(glyph, &family),
                    weight,
                    tabular,
                },
            ));
        }
    }
    record(shaped, tiles);
}

pub(crate) fn note_label(
    shaped: &Shaped,
    sprites: impl Iterator<Item = ([u32; 3], [f32; 2], usize)>,
    family: &str,
    weight: f32,
    tabular: bool,
) {
    if !watching() {
        return;
    }
    let mut glyphs = shaped.glyphs.iter();
    let tiles = sprites
        .filter_map(|(tile, offset, grapheme)| {
            let glyph = glyphs.by_ref().find(|g| g.grapheme == grapheme)?;
            Some((
                tile,
                GlyphTile {
                    glyph: key(glyph),
                    offset,
                    size: glyph.size,
                    family: asked_in(glyph, family),
                    weight,
                    tabular,
                },
            ))
        })
        .collect();
    record(shaped, tiles);
}
