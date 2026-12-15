use std::collections::{BTreeMap, BTreeSet};
use std::sync::OnceLock;

use read_fonts::model::glyph::outline::PathSink as OutlinePen;
use read_fonts::ps::cff::CffFontRef;
use read_fonts::tables::gsub::{AlternateSubst, SingleSubst, SubstitutionSubtables};
use read_fonts::tables::math::{MathConstant, MathKernCorner, PartFlags, StretchAxis};
use read_fonts::types::{GlyphId, NameId, Tag};
use read_fonts::{FontRef, TableProvider};

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Corner {
    TopLeft,
    TopRight,
    BottomLeft,
    BottomRight,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Axis {
    X,
    Y,
}

#[derive(Clone, Debug)]
pub struct Part {
    pub glyph: u16,
    pub start: u16,
    pub end: u16,
    pub full: u16,
    pub extender: bool,
}

#[derive(Clone, Debug, Default)]
pub struct Construction {
    pub variants: Vec<(u16, u16)>,
    pub assembly: Option<(i16, Vec<Part>)>,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct Bbox {
    pub x_min: i16,
    pub y_min: i16,
    pub x_max: i16,
    pub y_max: i16,
}

type Kerns = [Option<Vec<(i16, i16)>>; 4];

pub struct MathFont {
    data: Box<[u8]>,
    family: String,
    upem: f64,
    constants: Vec<i32>,
    cmap: BTreeMap<u32, u16>,
    advances: Vec<u16>,
    italics: BTreeMap<u16, i16>,
    accents: BTreeMap<u16, i16>,
    extended: BTreeSet<u16>,
    kerns: BTreeMap<u16, Kerns>,
    vertical: BTreeMap<u16, Construction>,
    horizontal: BTreeMap<u16, Construction>,
    min_overlap: u16,
    ssty: [BTreeMap<u16, u16>; 2],
    flac: BTreeMap<u16, u16>,
    dtls: BTreeMap<u16, u16>,
    boxes: Box<[OnceLock<Option<Bbox>>]>,
    outlines: Box<[OnceLock<Option<Vec<Seg>>>]>,
}

impl MathFont {
    pub fn new(data: Vec<u8>) -> Result<Self, String> {
        let font = FontRef::new(&data).map_err(|e| format!("the font can't be read: {e}"))?;
        let upem = f64::from(font.head().map_err(|e| e.to_string())?.units_per_em());
        let math = font
            .math()
            .map_err(|_| "the font has no MATH table".to_owned())?;
        let consts = math.math_constants().map_err(|e| e.to_string())?;
        let constants = MathConstant::ALL
            .iter()
            .map(|&k| consts.constant(k))
            .collect();
        let family = family_name(&font).unwrap_or_default();
        let cmap = font
            .cmap()
            .ok()
            .and_then(|c| c.best_subtable())
            .map(|(_, _, sub)| sub.iter().map(|(c, g)| (c, g.to_u32() as u16)).collect())
            .unwrap_or_default();
        let count = font.maxp().map_err(|e| e.to_string())?.num_glyphs();
        let hmtx = font.hmtx().map_err(|e| e.to_string())?;
        let advances = (0..count)
            .map(|g| hmtx.advance(GlyphId::new(u32::from(g))).unwrap_or(0))
            .collect();
        if font.table_data(Tag::new(b"CFF ")).is_none() {
            return Err("the font has no CFF outlines".to_owned());
        }

        let mut italics = BTreeMap::new();
        let mut accents = BTreeMap::new();
        let mut extended = BTreeSet::new();
        let mut kerns = BTreeMap::new();
        if let Ok(info) = math.math_glyph_info() {
            if let Some(Ok(t)) = info.math_italics_correction_info() {
                if let Ok(cov) = t.coverage() {
                    for (i, g) in cov.iter().enumerate() {
                        if let Some(v) = t.italics_correction().get(i) {
                            italics.insert(g.to_u32() as u16, v.value().to_i16());
                        }
                    }
                }
            }
            if let Some(Ok(t)) = info.math_top_accent_attachment() {
                if let Ok(cov) = t.top_accent_coverage() {
                    for (i, g) in cov.iter().enumerate() {
                        if let Some(v) = t.top_accent_attachment().get(i) {
                            accents.insert(g.to_u32() as u16, v.value().to_i16());
                        }
                    }
                }
            }
            if let Some(Ok(cov)) = info.extended_shape_coverage() {
                extended.extend(cov.iter().map(|g| g.to_u32() as u16));
            }
            if let Some(Ok(t)) = info.math_kern_info() {
                if let Ok(cov) = t.math_kern_coverage() {
                    for g in cov.iter() {
                        let corners = [
                            MathKernCorner::TopLeft,
                            MathKernCorner::TopRight,
                            MathKernCorner::BottomLeft,
                            MathKernCorner::BottomRight,
                        ];
                        let k: Kerns = corners.map(|c| {
                            t.kern(g, c).map(|kern| {
                                let heights = kern.correction_height();
                                kern.kern_values()
                                    .iter()
                                    .enumerate()
                                    .map(|(i, v)| {
                                        (
                                            heights.get(i).map_or(i16::MAX, |h| h.value().to_i16()),
                                            v.value().to_i16(),
                                        )
                                    })
                                    .collect()
                            })
                        });
                        kerns.insert(g.to_u32() as u16, k);
                    }
                }
            }
        }

        let mut vertical = BTreeMap::new();
        let mut horizontal = BTreeMap::new();
        let mut min_overlap = 0;
        if let Ok(variants) = math.math_variants() {
            min_overlap = variants.min_connector_overlap().to_u16();
            for (axis, coverage, map) in [
                (
                    StretchAxis::Vertical,
                    variants.vert_glyph_coverage(),
                    &mut vertical,
                ),
                (
                    StretchAxis::Horizontal,
                    variants.horiz_glyph_coverage(),
                    &mut horizontal,
                ),
            ] {
                let Some(Ok(coverage)) = coverage else {
                    continue;
                };
                for g in coverage.iter() {
                    let Some(c) = variants.glyph_construction(g, axis) else {
                        continue;
                    };
                    let list = c
                        .math_glyph_variant_records()
                        .iter()
                        .map(|v| (v.variant_glyph().to_u16(), v.advance_measurement().to_u16()))
                        .collect();
                    let assembly = c.glyph_assembly().and_then(Result::ok).map(|a| {
                        let parts = a
                            .part_records()
                            .iter()
                            .map(|p| Part {
                                glyph: p.glyph_id().to_u16(),
                                start: p.start_connector_length().to_u16(),
                                end: p.end_connector_length().to_u16(),
                                full: p.full_advance().to_u16(),
                                extender: p.part_flags().contains(PartFlags::EXTENDER_FLAG),
                            })
                            .collect();
                        (a.italics_correction().value().to_i16(), parts)
                    });
                    map.insert(
                        g.to_u32() as u16,
                        Construction {
                            variants: list,
                            assembly,
                        },
                    );
                }
            }
        }

        let ssty = [
            substitutions(&font, b"ssty", 0),
            substitutions(&font, b"ssty", 1),
        ];
        let flac = substitutions(&font, b"flac", 0);
        let dtls = substitutions(&font, b"dtls", 0);
        let boxes = (0..count).map(|_| OnceLock::new()).collect();
        let outlines = (0..count).map(|_| OnceLock::new()).collect();
        Ok(Self {
            data: data.into_boxed_slice(),
            family,
            upem,
            constants,
            cmap,
            advances,
            italics,
            accents,
            extended,
            kerns,
            vertical,
            horizontal,
            min_overlap,
            ssty,
            flac,
            dtls,
            boxes,
            outlines,
        })
    }

    pub fn family(&self) -> &str {
        &self.family
    }

    pub fn em(&self, units: f64) -> f64 {
        units / self.upem
    }

    pub fn constant(&self, k: MathConstant) -> f64 {
        f64::from(self.constants[k as usize]) / self.upem
    }

    pub fn percent(&self, k: MathConstant) -> f64 {
        f64::from(self.constants[k as usize])
    }

    pub fn glyph(&self, c: char) -> Option<u16> {
        self.cmap.get(&u32::from(c)).copied()
    }

    pub fn advance(&self, g: u16) -> f64 {
        self.em(f64::from(
            self.advances.get(usize::from(g)).copied().unwrap_or(0),
        ))
    }

    pub fn italics(&self, g: u16) -> Option<f64> {
        self.italics.get(&g).map(|&v| self.em(f64::from(v)))
    }

    pub fn accent_attach(&self, g: u16) -> Option<f64> {
        self.accents.get(&g).map(|&v| self.em(f64::from(v)))
    }

    pub fn is_extended(&self, g: u16) -> bool {
        self.extended.contains(&g)
    }

    pub fn kern(&self, g: u16, corner: Corner, height: f64) -> Option<f64> {
        let k = self.kerns.get(&g)?;
        let bands = k[match corner {
            Corner::TopLeft => 0,
            Corner::TopRight => 1,
            Corner::BottomLeft => 2,
            Corner::BottomRight => 3,
        }]
        .as_ref()?;
        let mut i = 0;
        while i + 1 < bands.len() && height > self.em(f64::from(bands[i].0)) {
            i += 1;
        }
        bands.get(i).map(|b| self.em(f64::from(b.1)))
    }

    pub fn construction(&self, g: u16, axis: Axis) -> Option<&Construction> {
        match axis {
            Axis::X => self.horizontal.get(&g),
            Axis::Y => self.vertical.get(&g),
        }
    }

    pub fn min_overlap(&self) -> f64 {
        self.em(f64::from(self.min_overlap))
    }

    pub fn ssty(&self, g: u16, level: u8) -> u16 {
        match level {
            1 => self.ssty[0].get(&g).copied().unwrap_or(g),
            2 => self.ssty[1].get(&g).copied().unwrap_or(g),
            _ => g,
        }
    }

    pub fn flac(&self, g: u16) -> u16 {
        self.flac.get(&g).copied().unwrap_or(g)
    }

    pub fn dtls(&self, g: u16) -> u16 {
        self.dtls.get(&g).copied().unwrap_or(g)
    }

    pub fn bbox(&self, g: u16) -> Option<Bbox> {
        let cell = self.boxes.get(usize::from(g))?;
        *cell.get_or_init(|| {
            let mut pen = BboxPen::default();
            self.draw(g, &mut pen).then_some(())?;
            pen.bbox()
        })
    }

    pub fn units_per_em(&self) -> f64 {
        self.upem
    }

    fn outline(&self, g: u16) -> Option<&[Seg]> {
        let cell = self.outlines.get(usize::from(g))?;
        cell.get_or_init(|| {
            let font = FontRef::new(&self.data).ok()?;
            let data = font.table_data(Tag::new(b"CFF "))?;
            let cff = CffFontRef::new(data.as_bytes(), 0, Some(self.upem as i32)).ok()?;
            let gid = GlyphId::new(u32::from(g));
            let subfont = cff.subfont(cff.subfont_index(gid)?, &[]).ok()?;
            let mut pen = Recorder::default();
            cff.draw(&subfont, gid, &[], None, &mut pen).ok()?;
            Some(pen.0)
        })
        .as_deref()
    }

    pub fn draw(&self, g: u16, pen: &mut impl OutlinePen) -> bool {
        let Some(segs) = self.outline(g) else {
            return false;
        };
        for seg in segs {
            match *seg {
                Seg::Move(x, y) => pen.move_to(x, y),
                Seg::Line(x, y) => pen.line_to(x, y),
                Seg::Quad(a, b, x, y) => pen.quad_to(a, b, x, y),
                Seg::Curve(a, b, c, d, x, y) => pen.curve_to(a, b, c, d, x, y),
                Seg::Close => pen.close(),
            }
        }
        true
    }
}

enum Seg {
    Move(f32, f32),
    Line(f32, f32),
    Quad(f32, f32, f32, f32),
    Curve(f32, f32, f32, f32, f32, f32),
    Close,
}

#[derive(Default)]
struct Recorder(Vec<Seg>);

impl OutlinePen for Recorder {
    fn move_to(&mut self, x: f32, y: f32) {
        self.0.push(Seg::Move(x, y));
    }
    fn line_to(&mut self, x: f32, y: f32) {
        self.0.push(Seg::Line(x, y));
    }
    fn quad_to(&mut self, cx0: f32, cy0: f32, x: f32, y: f32) {
        self.0.push(Seg::Quad(cx0, cy0, x, y));
    }
    fn curve_to(&mut self, cx0: f32, cy0: f32, cx1: f32, cy1: f32, x: f32, y: f32) {
        self.0.push(Seg::Curve(cx0, cy0, cx1, cy1, x, y));
    }
    fn close(&mut self) {
        self.0.push(Seg::Close);
    }
}

#[derive(Default)]
struct BboxPen {
    bounds: Option<[f32; 4]>,
}

impl BboxPen {
    fn grow(&mut self, x: f32, y: f32) {
        let b = self.bounds.get_or_insert([x, y, x, y]);
        b[0] = b[0].min(x);
        b[1] = b[1].min(y);
        b[2] = b[2].max(x);
        b[3] = b[3].max(y);
    }

    fn bbox(&self) -> Option<Bbox> {
        let [x0, y0, x1, y1] = self.bounds?;
        let int = |v: f32| {
            (v.is_finite() && v >= f32::from(i16::MIN) && v <= f32::from(i16::MAX))
                .then_some(v as i16)
        };
        Some(Bbox {
            x_min: int(x0)?,
            y_min: int(y0)?,
            x_max: int(x1)?,
            y_max: int(y1)?,
        })
    }
}

impl OutlinePen for BboxPen {
    fn move_to(&mut self, x: f32, y: f32) {
        self.grow(x, y);
    }
    fn line_to(&mut self, x: f32, y: f32) {
        self.grow(x, y);
    }
    fn quad_to(&mut self, cx0: f32, cy0: f32, x: f32, y: f32) {
        self.grow(cx0, cy0);
        self.grow(x, y);
    }
    fn curve_to(&mut self, cx0: f32, cy0: f32, cx1: f32, cy1: f32, x: f32, y: f32) {
        self.grow(cx0, cy0);
        self.grow(cx1, cy1);
        self.grow(x, y);
    }
    fn close(&mut self) {}
}

fn family_name(font: &FontRef) -> Option<String> {
    let name = font.name().ok()?;
    let data = name.string_data();
    let family = |english: bool| {
        name.name_record().iter().find_map(|r| {
            let wanted = r.name_id() == NameId::FAMILY_NAME
                && (!english || (r.platform_id() == 3 && r.language_id() == 0x0409));
            wanted
                .then(|| r.string(data).ok().map(|s| s.chars().collect::<String>()))
                .flatten()
        })
    };
    family(true).or_else(|| family(false))
}

fn substitutions(font: &FontRef, tag: &[u8; 4], alternate: usize) -> BTreeMap<u16, u16> {
    let mut out = BTreeMap::new();
    let Ok(gsub) = font.gsub() else { return out };
    let (Ok(features), Ok(lookups)) = (gsub.feature_list(), gsub.lookup_list()) else {
        return out;
    };
    let tag = Tag::new(tag);
    let mut indices: Vec<u16> = Vec::new();
    for record in features.feature_records() {
        if record.feature_tag() != tag {
            continue;
        }
        if let Ok(feature) = record.feature(features.offset_data()) {
            indices.extend(feature.lookup_list_indices().iter().map(|i| i.get()));
        }
    }
    indices.sort_unstable();
    indices.dedup();
    for i in indices {
        let Ok(lookup) = lookups.lookups().get(usize::from(i)) else {
            continue;
        };
        let Ok(subtables) = lookup.subtables() else {
            continue;
        };
        match subtables {
            SubstitutionSubtables::Single(list) => {
                for sub in list.iter().flatten() {
                    match sub {
                        SingleSubst::Format1(s) => {
                            let Ok(cov) = s.coverage() else { continue };
                            for g in cov.iter() {
                                let to = (g.to_u32() as i32 + i32::from(s.delta_glyph_id())) as u16;
                                out.entry(g.to_u32() as u16).or_insert(to);
                            }
                        }
                        SingleSubst::Format2(s) => {
                            let Ok(cov) = s.coverage() else { continue };
                            for (k, g) in cov.iter().enumerate() {
                                if let Some(to) = s.substitute_glyph_ids().get(k) {
                                    out.entry(g.to_u32() as u16).or_insert(to.get().to_u16());
                                }
                            }
                        }
                        #[allow(unreachable_patterns)]
                        _ => {}
                    }
                }
            }
            SubstitutionSubtables::Alternate(list) => {
                for sub in list.iter().flatten() {
                    let AlternateSubst::Format1(sub) = sub else {
                        continue;
                    };
                    let Ok(cov) = sub.coverage() else { continue };
                    for (k, g) in cov.iter().enumerate() {
                        let Ok(set) = sub.alternate_sets().get(k) else {
                            continue;
                        };
                        let alts = set.alternate_glyph_ids();
                        if let Some(to) = alts.get(alternate) {
                            out.entry(g.to_u32() as u16).or_insert(to.get().to_u16());
                        }
                    }
                }
            }
            _ => {}
        }
    }
    out
}
