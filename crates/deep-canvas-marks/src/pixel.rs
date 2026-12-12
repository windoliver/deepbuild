use std::collections::BTreeMap;
use std::ops::RangeInclusive;
use std::sync::LazyLock;

use deep_canvas::registry::Registrar;
use serde_json::{Map, Value};

use crate::scene::{num, refuse, Refused, TextSpec};

const SHIPPED: &str = include_str!("../../../packs/pixel-1.0.0/pack.json");
const FONT_FAMILY: &str = "pixel@1/";
const CELL_SIZES: [u64; 7] = [8, 12, 16, 24, 32, 48, 64];
const MOST_COLORS: usize = 32;
const WIDEST_CELL: u64 = 16;

pub struct PixelFont {
    cell: [u8; 2],
    advance: u8,
    lit: BTreeMap<char, Vec<[u8; 2]>>,
}

// fixed: pixel@1's shipped fonts, read from its manifest once
static FONTS: LazyLock<BTreeMap<String, PixelFont>> = LazyLock::new(|| {
    let pack: Value = serde_json::from_str(SHIPPED).expect("pixel@1's manifest is JSON");
    let fonts = pack["fonts"].as_object().expect("pixel@1 ships fonts");
    fonts
        .iter()
        .map(|(name, font)| {
            let read = read_font(name, font).expect("pixel@1's fonts pass its pack check");
            (name.clone(), read)
        })
        .collect()
});

static TABLES: LazyLock<BTreeMap<String, Vec<u64>>> = LazyLock::new(|| {
    let pack: Value = serde_json::from_str(SHIPPED).expect("pixel@1's manifest is JSON");
    let rules = pack["rules"].as_object().expect("pixel@1 ships its mask tables");
    rules
        .iter()
        .map(|(name, masks)| {
            let masks = masks.as_array().into_iter().flatten().filter_map(Value::as_u64);
            (name.clone(), masks.collect())
        })
        .collect()
});

pub(crate) fn table(rules: &str) -> Option<&'static [u64]> {
    TABLES.get(rules).map(Vec::as_slice)
}

fn font(name: &str) -> Option<&'static PixelFont> {
    FONTS.get(name.strip_prefix(FONT_FAMILY)?)
}

pub(crate) fn font_of(item: &Value) -> Option<&'static PixelFont> {
    font(item.pointer("/params/font")?.as_str()?)
}

impl PixelFont {
    pub fn cells<'a>(&'a self, text: &'a str) -> impl Iterator<Item = [u32; 2]> + 'a {
        text.chars().enumerate().flat_map(move |(g, ch)| {
            let x = g as u32 * u32::from(self.advance);
            let lit = self.lit.get(&ch).map_or(&[][..], Vec::as_slice);
            lit.iter()
                .map(move |[c, r]| [x + u32::from(*c), u32::from(*r)])
        })
    }
}

impl TextSpec {
    pub fn pixel(&self) -> Option<(&'static PixelFont, f64)> {
        let font = font(&self.font)?;
        Some((font, self.size / f64::from(font.cell[1])))
    }
}

pub(crate) fn text_size(
    font_name: &str,
    params: &Map<String, Value>,
    path: &str,
) -> Result<f64, Refused> {
    if !font_name.starts_with(FONT_FAMILY) {
        return Ok(num(params.get("size")).unwrap_or(13.0));
    }
    let Some(pixel) = font(font_name) else {
        return refuse("ref_unresolved", format!("{path}/params/font: {font_name}"));
    };
    let scale = match params.get("scale") {
        None => 1.0,
        Some(s) => match num(Some(s)).filter(|s| *s >= 1.0 && s.fract() == 0.0) {
            Some(s) => s,
            None => return refuse("out_of_range", format!("{path}/params/scale")),
        },
    };
    Ok(f64::from(pixel.cell[1]) * scale)
}

pub(crate) fn register(r: &mut Registrar) {
    r.pack_field("palettes", |m, _, _| palettes(&m["palettes"]))
        .pack_field("rules", |m, _, _| rules(&m["rules"]))
        .pack_field("cells", |m, _, _| cells(&m["cells"]))
        .pack_field("fonts", |m, _, _| fonts(&m["fonts"]));
}

fn palettes(field: &Value) -> Vec<(String, String)> {
    let Some(palettes) = field.as_object() else {
        return vec![(
            String::new(),
            "palettes maps each palette's name to its colors".into(),
        )];
    };
    let srgb8 = |c: &Value| {
        c.as_str()
            .and_then(|c| c.strip_prefix('#'))
            .is_some_and(|hex| {
                hex.len() == 6 && hex.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
            })
    };
    let mut out = Vec::new();
    for (name, colors) in palettes {
        let colors = colors.as_array().map_or(&[][..], Vec::as_slice);
        if colors.is_empty() || colors.len() > MOST_COLORS {
            out.push((
                name.clone(),
                format!(
                    "palette `{name}` holds {} colors; a palette holds 1 to {MOST_COLORS}",
                    colors.len()
                ),
            ));
        } else if let Some(c) = colors.iter().find(|&c| !srgb8(c)) {
            out.push((
                name.clone(),
                format!("palette `{name}` holds {c}, which isn't an sRGB8 color `#rrggbb` in lowercase hex"),
            ));
        }
    }
    out
}

fn canonical(m: &u64) -> bool {
    let [n, ne, e, se, s, sw, w, nw] = [1, 2, 4, 8, 16, 32, 64, 128];
    [(n | e, ne), (e | s, se), (s | w, sw), (w | n, nw)]
        .iter()
        .all(|&(sides, corner)| m & sides == 0 || m & corner != 0)
}

fn masks_of(set: &str) -> Option<Vec<u64>> {
    match set {
        "sides" => Some((0..16).collect()),
        "corners_and_sides" => Some((0..256).filter(canonical).collect()),
        "edges_6" => Some((0..64).collect()),
        _ => None,
    }
}

fn rules(field: &Value) -> Vec<(String, String)> {
    let Some(sets) = field.as_object() else {
        return vec![(
            String::new(),
            "rules maps each rule set's name to its masks".into(),
        )];
    };
    let mut out = Vec::new();
    for (set, masks) in sets {
        let Some(want) = masks_of(set) else {
            out.push((
                set.clone(),
                format!("`{set}` isn't a rule set: sides, corners_and_sides or edges_6"),
            ));
            continue;
        };
        let Some(masks) = masks.as_array() else {
            out.push((
                set.clone(),
                format!("rule set `{set}` lists its {} masks", want.len()),
            ));
            continue;
        };
        let differs = (0..want.len().max(masks.len()))
            .find(|&i| masks.get(i).and_then(Value::as_u64) != want.get(i).copied());
        if let Some(i) = differs {
            let held = masks
                .get(i)
                .map_or_else(|| "nothing".into(), Value::to_string);
            let why = match want.get(i) {
                Some(m) => format!(
                    "rule set `{set}` lists its {} masks ascending; at {i} it holds {held}, where mask {m} belongs",
                    want.len()
                ),
                None => format!("rule set `{set}` lists {} masks, not more", want.len()),
            };
            out.push((set.clone(), why));
        }
    }
    out
}

fn cells(field: &Value) -> Vec<(String, String)> {
    let Some(cells) = field.as_array() else {
        return vec![(
            String::new(),
            "cells lists the cell sizes art is drawn in".into(),
        )];
    };
    cells
        .iter()
        .enumerate()
        .filter(|(_, c)| !c.as_u64().is_some_and(|c| CELL_SIZES.contains(&c)))
        .map(|(i, c)| {
            let why = format!("cell {c} isn't one of 8, 12, 16, 24, 32, 48 and 64 px");
            (i.to_string(), why)
        })
        .collect()
}

fn fonts(field: &Value) -> Vec<(String, String)> {
    let Some(fonts) = field.as_object() else {
        return vec![(
            String::new(),
            "fonts maps each font's name to its cell, advance, baseline and glyphs".into(),
        )];
    };
    fonts
        .iter()
        .filter_map(|(name, font)| read_font(name, font).err())
        .collect()
}

fn whole(v: &Value, range: RangeInclusive<u64>) -> Option<u8> {
    v.as_u64().filter(|n| range.contains(n)).map(|n| n as u8)
}

fn read_font(name: &str, font: &Value) -> Result<PixelFont, (String, String)> {
    let refused = |at: &str, why: String| Err((format!("{name}/{at}"), why));
    let cell = match font["cell"].as_array().map(Vec::as_slice) {
        Some([w, h]) => whole(w, 1..=WIDEST_CELL).zip(whole(h, 1..=WIDEST_CELL)),
        _ => None,
    };
    let Some((w, h)) = cell else {
        return refused(
            "cell",
            format!("font `{name}`'s cell is its width and height, each 1 to {WIDEST_CELL}"),
        );
    };
    let Some(advance) = whole(&font["advance"], 1..=255) else {
        return refused(
            "advance",
            format!("font `{name}`'s advance is a whole number of cells from 1 to 255"),
        );
    };
    if whole(&font["baseline"], 0..=u64::from(h)).is_none() {
        return refused(
            "baseline",
            format!("font `{name}`'s baseline is a row from 0 to its cell's height, {h}"),
        );
    }
    let Some(glyphs) = font["glyphs"].as_object() else {
        return refused(
            "glyphs",
            format!("font `{name}`'s glyphs map each character to its rows"),
        );
    };
    let mut lit = BTreeMap::new();
    for (key, rows) in glyphs {
        let at = format!("glyphs/{key}");
        let mut chars = key.chars();
        let (Some(ch), None) = (chars.next(), chars.next()) else {
            return refused(
                &at,
                format!("font `{name}`'s glyph `{key}` isn't one character"),
            );
        };
        let rows = rows.as_array().map_or(&[][..], Vec::as_slice);
        if rows.len() != usize::from(h) {
            return refused(
                &at,
                format!(
                    "font `{name}`'s glyph `{key}` has {} rows; its cell is {h} tall",
                    rows.len()
                ),
            );
        }
        let mut cells = Vec::new();
        for (r, row) in rows.iter().enumerate() {
            let Some(row) = row
                .as_str()
                .filter(|s| s.chars().all(|c| c == '#' || c == '.'))
            else {
                return refused(
                    &at,
                    format!("font `{name}`'s glyph `{key}` has a row other than a string of `#` and `.`"),
                );
            };
            let wide = row.chars().count();
            if wide != usize::from(w) {
                return refused(
                    &at,
                    format!("font `{name}`'s glyph `{key}` has a row {wide} cells wide; its cell is {w} wide"),
                );
            }
            cells.extend(
                row.chars()
                    .enumerate()
                    .filter(|(_, c)| *c == '#')
                    .map(|(c, _)| [c as u8, r as u8]),
            );
        }
        lit.insert(ch, cells);
    }
    Ok(PixelFont {
        cell: [w, h],
        advance,
        lit,
    })
}

#[cfg(test)]
mod tests {
    use deep_canvas::document::Packs;
    use deep_canvas::registry::{BuildSet, Registry};
    use serde_json::{json, Value};

    use crate::modules::{data, look, marks2d, text};

    #[test]
    fn the_shipped_pack_admits_and_a_glyph_row_wider_than_its_cell_is_refused_naming_it() {
        let sealed = [text(), look(), data(), marks2d()]
            .into_iter()
            .fold(Registry::new(BuildSet::R1), Registry::with)
            .seal()
            .expect("seals");
        let mut manifest: Value = serde_json::from_str(super::SHIPPED).expect("JSON");
        manifest["id"] = json!("deepbuild/pixel");
        let admitted = Packs::default().admit(&manifest, &sealed).map(|_| ());
        let shown = |issues: Vec<_>| {
            issues
                .iter()
                .map(|i: &deep_canvas::document::Issue| i.to_json())
                .collect::<Vec<_>>()
        };
        assert_eq!(admitted.map_err(shown), Ok(()));
        manifest["fonts"]["3x5"]["glyphs"]["1"][2] = json!(".#..");
        let issues = Packs::default()
            .admit(&manifest, &sealed)
            .expect_err("a 4-cell row in the 3 × 5 font is refused");
        let refused: Vec<(&str, &str)> = issues
            .iter()
            .map(|i| (i.path.as_str(), i.what.as_str()))
            .collect();
        assert_eq!(
            refused,
            [(
                "fonts/3x5/glyphs/1",
                "font `3x5`'s glyph `1` has a row 4 cells wide; its cell is 3 wide"
            )]
        );
    }
}
