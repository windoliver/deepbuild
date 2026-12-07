use std::sync::{Arc, Mutex, MutexGuard};

use deep_canvas_marks::look::SYSTEM_FACE;
use deep_text::unicode::{breaks, grapheme_starts};
use deep_text::{Atlas, Shaped, Shaper, Spec};

use super::element::SharedString;
use super::geometry::{px, AbsoluteLength, Pixels};
use super::headless::PlatformTextSystem;
use super::style::{TextAlign, TextStyle, WhiteSpace};

#[derive(Clone, Debug, Default, PartialEq, Eq, Hash)]
pub struct Font {
    pub family: SharedString,
}

pub fn font(family: impl Into<SharedString>) -> Font {
    Font {
        family: family.into(),
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct FontId(pub usize);

#[derive(Clone, Debug, Default, PartialEq)]
pub struct TextRun {
    pub len: usize,
    pub font: Font,
}

pub struct TextBlock<'a> {
    pub text: &'a str,
    pub style: &'a TextStyle,
    pub width: Option<Pixels>,
    pub rem: Pixels,
}

pub struct TextSystem {
    shaper: Mutex<Shaper>,
    fonts: Mutex<Vec<Font>>,
}

impl TextSystem {
    pub fn new(platform: Arc<dyn PlatformTextSystem>) -> TextSystem {
        TextSystem {
            shaper: Mutex::new(platform.shaper()),
            fonts: Mutex::new(Vec::new()),
        }
    }

    pub fn shape(&self, block: &TextBlock<'_>) -> Arc<Shaped> {
        let style = block.style;
        let mut spec = Spec::label(block.text);
        match style.font_family.as_deref() {
            Some(SYSTEM_FACE) | None => {}
            Some(family) => spec.family = family,
        }
        spec.size = style.size(block.rem).0;
        spec.weight = style.weight();
        spec.line_height = style.line_height_in(block.rem).map(|p| p.0);
        spec.width = block.width.map(|w| w.0);
        spec.tabular = style.font_features.as_ref().is_some_and(|f| f.tabular());
        let nowrap = style.white_space == Some(WhiteSpace::Nowrap);
        if nowrap {
            spec.max_lines = Some(1);
        }
        if let Some(lines) = style.line_clamp {
            spec.max_lines = Some(lines);
        }
        spec.mask = !(style.truncate.unwrap_or(false) || style.line_clamp.is_some());
        if nowrap && !style.truncate.unwrap_or(false) {
            spec.width = None;
        }
        spec.align = match style.text_align.unwrap_or_default() {
            TextAlign::Left => deep_text::Align::Start,
            TextAlign::Center => deep_text::Align::Center,
            TextAlign::Right => deep_text::Align::End,
        };
        lock(&self.shaper).shape(&spec)
    }

    pub fn resolve_font(&self, font: &Font) -> FontId {
        let mut fonts = lock(&self.fonts);
        let id = match fonts.iter().position(|f| f == font) {
            Some(id) => id,
            None => {
                fonts.push(font.clone());
                fonts.len() - 1
            }
        };
        FontId(id)
    }

    pub fn layout_width(&self, font_id: FontId, font_size: Pixels, ch: char) -> Pixels {
        let font = lock(&self.fonts)[font_id.0].clone();
        let mut bytes = [0; 4];
        let shaped = self.shape_in(ch.encode_utf8(&mut bytes), &font, font_size, None, None);
        px(shaped.glyphs.iter().map(|g| g.advance).sum())
    }

    pub fn line_wrapper(self: &Arc<Self>, font: Font, font_size: Pixels) -> LineWrapper {
        LineWrapper {
            text_system: self.clone(),
            font,
            font_size,
        }
    }

    fn shape_in(
        &self,
        text: &str,
        font: &Font,
        font_size: Pixels,
        wrap_width: Option<Pixels>,
        line_clamp: Option<u16>,
    ) -> Arc<Shaped> {
        let style = TextStyle {
            font_family: Some(font.family.to_string()),
            font_size: Some(AbsoluteLength::Pixels(font_size)),
            line_clamp,
            ..TextStyle::default()
        };
        self.shape(&TextBlock {
            text,
            style: &style,
            width: wrap_width,
            rem: font_size,
        })
    }

    fn rows(
        &self,
        text: &str,
        font: &Font,
        font_size: Pixels,
        wrap_width: Option<Pixels>,
        line_clamp: Option<u16>,
    ) -> Rows {
        let shaped = self.shape_in(text, font, font_size, wrap_width, line_clamp);
        let shown = shaped.shown.as_str();
        let starts = grapheme_starts(shown);
        let byte = |g: usize| starts.get(g).copied().unwrap_or(shown.len());
        let mut lines: Vec<(i64, Vec<usize>)> = Vec::new();
        for (glyph, row) in shaped.glyphs.iter().zip(rows_of(&shaped)) {
            match lines.last_mut() {
                Some((at, graphemes)) if *at == row => graphemes.push(glyph.grapheme),
                _ => lines.push((row, vec![glyph.grapheme])),
            }
        }
        let opportunities: Vec<usize> = if lines.len() > 1 {
            let bytes: Vec<usize> = shown.char_indices().map(|(b, _)| b).collect();
            breaks(shown)
                .into_iter()
                .map(|k| bytes.get(k).copied().unwrap_or(shown.len()))
                .collect()
        } else {
            Vec::new()
        };
        let mut rows = Rows {
            glyphs: Vec::with_capacity(shaped.glyphs.len()),
            starts: Vec::new(),
        };
        let mut previous: &[usize] = &[];
        for (k, (_, graphemes)) in lines.iter().enumerate() {
            let first = graphemes.iter().copied().min().unwrap_or_default();
            let split =
                k > 0 && (previous.contains(&first) || !opportunities.contains(&byte(first)));
            let start = opportunities
                .iter()
                .copied()
                .find(|&b| split && b > byte(first) && b < byte(first + 1))
                .unwrap_or(byte(first));
            let from = rows.glyphs.len();
            if k > 0 {
                rows.starts.push(from);
            }
            rows.glyphs.extend(graphemes.iter().map(|&g| ShapedGlyph {
                index: if g == first { start } else { byte(g) },
            }));
            rows.glyphs[from..].sort_by_key(|g| g.index);
            previous = graphemes;
        }
        rows
    }
}

fn rows_of(shaped: &Shaped) -> Vec<i64> {
    let glyphs = &shaped.glyphs;
    if shaped.lines <= 1 {
        return vec![0; glyphs.len()];
    }
    let advancing = |i: &usize| glyphs[*i].advance != 0.;
    let Some(top) = (0..glyphs.len()).find(advancing).map(|i| glyphs[i].y) else {
        return vec![0; glyphs.len()];
    };
    let row = |i: usize| ((glyphs[i].y - top) / shaped.line_height).round() as i64;
    (0..glyphs.len())
        .map(|i| {
            let grapheme = glyphs[i].grapheme;
            let same = |j: &usize| glyphs[*j].grapheme == grapheme;
            let mut cluster = (0..i)
                .rev()
                .take_while(same)
                .chain((i + 1..glyphs.len()).take_while(same));
            let base = Some(i)
                .filter(advancing)
                .or_else(|| cluster.find(advancing))
                .or_else(|| (0..i).rev().find(advancing))
                .or_else(|| (i + 1..glyphs.len()).find(advancing));
            base.map_or(0, row)
        })
        .collect()
}

struct Rows {
    glyphs: Vec<ShapedGlyph>,
    starts: Vec<usize>,
}

fn lock<T>(held: &Mutex<T>) -> MutexGuard<'_, T> {
    held.lock().unwrap_or_else(|e| e.into_inner())
}

pub struct LineWrapper {
    text_system: Arc<TextSystem>,
    font: Font,
    font_size: Pixels,
}

#[derive(Clone, Copy, Debug)]
pub struct LineFragment<'a> {
    text: &'a str,
}

impl<'a> LineFragment<'a> {
    pub fn text(text: &'a str) -> Self {
        LineFragment { text }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum IndentAdjustment {
    NoIndent,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Boundary {
    pub ix: usize,
}

impl LineWrapper {
    pub fn wrap_line(
        &mut self,
        fragments: &[LineFragment],
        wrap_width: Pixels,
        _: IndentAdjustment,
    ) -> impl Iterator<Item = Boundary> {
        let text: String = fragments.iter().map(|f| f.text).collect();
        let rows = self
            .text_system
            .rows(&text, &self.font, self.font_size, Some(wrap_width), None);
        rows.starts
            .into_iter()
            .map(move |at| Boundary {
                ix: rows.glyphs[at].index,
            })
            .collect::<Vec<_>>()
            .into_iter()
    }
}

pub struct LineLayout {
    pub width: Pixels,
}

#[derive(Clone, Debug)]
pub struct ShapedGlyph {
    pub index: usize,
}

#[derive(Clone, Debug)]
pub struct ShapedRun {
    pub font_id: FontId,
    pub glyphs: Vec<ShapedGlyph>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct WrapBoundary {
    pub run_ix: usize,
    pub glyph_ix: usize,
}

#[derive(Clone, Debug)]
pub struct WrappedLine {
    runs: Vec<ShapedRun>,
    wrap_boundaries: Vec<WrapBoundary>,
}

impl WrappedLine {
    pub fn runs(&self) -> &[ShapedRun] {
        &self.runs
    }

    pub fn wrap_boundaries(&self) -> &[WrapBoundary] {
        &self.wrap_boundaries
    }
}

pub struct WindowTextSystem {
    text_system: Arc<TextSystem>,
    pub atlas: Atlas,
    pub glyphs_left_out: u64,
}

impl WindowTextSystem {
    pub fn new(text_system: Arc<TextSystem>) -> WindowTextSystem {
        WindowTextSystem {
            text_system,
            atlas: Atlas::new(),
            glyphs_left_out: 0,
        }
    }

    pub fn shape(&self, block: &TextBlock<'_>) -> Arc<Shaped> {
        self.text_system.shape(block)
    }

    pub fn layout_line(
        &self,
        text: &str,
        font_size: Pixels,
        runs: &[TextRun],
        _force_width: Option<Pixels>,
    ) -> Arc<LineLayout> {
        let font = runs.first().map(|r| r.font.clone()).unwrap_or_default();
        let shaped = self
            .text_system
            .shape_in(text, &font, font_size, None, None);
        Arc::new(LineLayout {
            width: px(shaped.width),
        })
    }

    pub fn shape_text(
        &self,
        text: SharedString,
        font_size: Pixels,
        runs: &[TextRun],
        wrap_width: Option<Pixels>,
        line_clamp: Option<usize>,
    ) -> anyhow::Result<Vec<WrappedLine>> {
        let font = runs.first().map(|r| r.font.clone()).unwrap_or_default();
        anyhow::ensure!(
            runs.iter().all(|r| r.font == font),
            "shape_text sets a text in one font, and these runs name more than one"
        );
        let font_id = self.text_system.resolve_font(&font);
        let line_clamp = line_clamp.map(|n| u16::try_from(n).unwrap_or(u16::MAX));
        Ok(text
            .split('\n')
            .map(|line| {
                let rows = self
                    .text_system
                    .rows(line, &font, font_size, wrap_width, line_clamp);
                WrappedLine {
                    wrap_boundaries: rows
                        .starts
                        .iter()
                        .map(|&glyph_ix| WrapBoundary {
                            run_ix: 0,
                            glyph_ix,
                        })
                        .collect(),
                    runs: vec![ShapedRun {
                        font_id,
                        glyphs: rows.glyphs,
                    }],
                }
            })
            .collect())
    }
}
