// Copyright 2023-2026 the Typst project authors: the layout rules below are ported from typst-layout and typst-library 0.15.1 (src/math).
// Licensed under the Apache License, Version 2.0: https://www.apache.org/licenses/LICENSE-2.0

use read_fonts::tables::math::MathConstant as K;

use super::{
    line_frame, measure, Entry, Failure, Frag, Frame, Item, Kind, Layout, Placed, Style,
    FRAC_PADDING, LEADING, R, TIGHT_LEADING,
};
use crate::class::Class;
use crate::font::Corner;
use crate::parse::Size;

impl<'f> Layout<'f> {
    pub(super) fn text(&self, item: &Item, s: &str) -> R<Frag> {
        let ssty = match item.size {
            Size::Script => 1,
            Size::ScriptScript => 2,
            _ => 0,
        };
        let fs = item.font_size;
        let mut x = 0.0;
        let (mut asc, mut desc) = (0.0f64, 0.0f64);
        let mut placed = Vec::new();
        for c in s.chars() {
            let g = self
                .font
                .ssty(self.font.glyph(c).ok_or(Failure::NoGlyph(c))?, ssty);
            if let Some(b) = self.font.bbox(g) {
                asc = asc.max(self.font.em(f64::from(b.y_max)) * fs);
                desc = desc.max(-self.font.em(f64::from(b.y_min)) * fs);
                placed.push((g, x));
            }
            x += self.font.advance(g) * fs;
        }
        let mut frame = Frame::new(x, asc + desc);
        frame.baseline = Some(asc);
        frame.items = placed
            .into_iter()
            .map(|(gid, x)| Placed::Glyph {
                gid,
                x,
                y: asc,
                size: fs,
                part: item.part,
            })
            .collect();
        let mut f = Frag::of_frame(item, frame);
        f.text_like = true;
        Ok(f)
    }

    pub(super) fn frac(&self, item: &Item, num: &Item, den: &Item, line: bool) -> R<Frag> {
        let num = self.fragment(num)?.frame;
        let den = self.fragment(den)?.frame;
        let fs = item.font_size;
        let display = item.size == Size::Display;
        let pick = |d: K, t: K| self.c(if display { d } else { t }, fs);
        let pad = FRAC_PADDING * fs;
        let frame = if line {
            let axis = self.c(K::AxisHeight, fs);
            let thickness = self.c(K::FractionRuleThickness, fs);
            let shift_up = pick(
                K::FractionNumeratorDisplayStyleShiftUp,
                K::FractionNumeratorShiftUp,
            );
            let shift_down = pick(
                K::FractionDenominatorDisplayStyleShiftDown,
                K::FractionDenominatorShiftDown,
            );
            let num_min = pick(K::FractionNumDisplayStyleGapMin, K::FractionNumeratorGapMin);
            let den_min = pick(
                K::FractionDenomDisplayStyleGapMin,
                K::FractionDenominatorGapMin,
            );
            let num_gap = (shift_up - (axis + thickness / 2.0) - num.descent()).max(num_min);
            let den_gap = (shift_down + (axis - thickness / 2.0) - den.ascent()).max(den_min);
            let line_width = num.w.max(den.w);
            let width = line_width + 2.0 * pad;
            let height = num.h + num_gap + thickness + den_gap + den.h;
            let (lx, ly) = (
                (width - line_width) / 2.0,
                num.h + num_gap + thickness / 2.0,
            );
            let mut f = Frame::new(width, height);
            f.baseline = Some(ly + axis);
            let (nx, dx, dy) = ((width - num.w) / 2.0, (width - den.w) / 2.0, height - den.h);
            f.push_frame(nx, 0.0, num);
            f.push_frame(dx, dy, den);
            f.items.push(Placed::Rule {
                x0: lx,
                y0: ly,
                x1: lx + line_width,
                y1: ly,
                thickness,
                part: item.part,
            });
            f
        } else {
            let shift_up = pick(K::StackTopDisplayStyleShiftUp, K::StackTopShiftUp);
            let shift_down = pick(K::StackBottomDisplayStyleShiftDown, K::StackBottomShiftDown);
            let gap_min = pick(K::StackDisplayStyleGapMin, K::StackGapMin);
            let gap = (shift_up - num.descent()) + (shift_down - den.ascent());
            let width = num.w.max(den.w) + 2.0 * pad;
            let height = num.h + gap.max(gap_min) + den.h;
            let mut f = Frame::new(width, height);
            f.baseline = Some(num.ascent() + shift_up + (gap_min - gap).max(0.0) / 2.0);
            let (nx, dx, dy) = ((width - num.w) / 2.0, (width - den.w) / 2.0, height - den.h);
            f.push_frame(nx, 0.0, num);
            f.push_frame(dx, dy, den);
            f
        };
        Ok(Frag::of_frame(item, frame))
    }

    pub(super) fn radical(
        &self,
        item: &Item,
        radicand: &Item,
        index: Option<&Item>,
        sqrt: &Item,
    ) -> R<Frag> {
        let radicand = self.fragment(radicand)?.frame;
        let fs = sqrt.font_size;
        let display = sqrt.size == Size::Display;
        let thickness = self.c(K::RadicalRuleThickness, fs);
        let gap0 = self.c(
            if display {
                K::RadicalDisplayStyleVerticalGap
            } else {
                K::RadicalVerticalGap
            },
            fs,
        );
        let target = radicand.h + thickness + gap0;
        let sqrt = self.glyph(sqrt, Some(target))?.frame;
        let extra = self.c(K::RadicalExtraAscender, fs);
        let kern_before = self.c(K::RadicalKernBeforeDegree, fs);
        let kern_after = self.c(K::RadicalKernAfterDegree, fs);
        let raise = self.font.percent(K::RadicalDegreeBottomRaisePercent) / 100.0;
        let line_width = radicand.w;
        let index = index
            .map(|i| self.fragment(i))
            .transpose()?
            .map(|f| f.frame);
        let gap = gap0.max((sqrt.h - thickness - radicand.h + gap0) / 2.0);
        let sqrt_ascent = radicand.ascent() + gap + thickness;
        let descent = sqrt.h - sqrt_ascent;
        let inner_ascent = sqrt_ascent + extra;
        let (mut sqrt_offset, mut shift_up, mut ascent) = (0.0, 0.0, inner_ascent);
        if let Some(i) = &index {
            sqrt_offset = kern_before + i.w + kern_after;
            shift_up = raise * (inner_ascent - descent) + i.descent();
            ascent = ascent.max(shift_up + i.ascent());
        }
        let sqrt_x = sqrt_offset.max(0.0);
        let radicand_x = sqrt_x + sqrt.w;
        let radicand_y = ascent - radicand.ascent();
        let mut f = Frame::new(radicand_x + line_width, ascent + descent);
        f.baseline = Some(ascent);
        if let Some(i) = index {
            let ix = -sqrt_offset.min(0.0) + kern_before;
            let iy = ascent - i.ascent() - shift_up;
            f.push_frame(ix, iy, i);
        }
        f.push_frame(sqrt_x, radicand_y - gap - thickness, sqrt);
        let ly = radicand_y - gap - thickness / 2.0;
        f.items.push(Placed::Rule {
            x0: radicand_x,
            y0: ly,
            x1: radicand_x + line_width,
            y1: ly,
            thickness,
            part: item.part,
        });
        f.push_frame(radicand_x, radicand_y, radicand);
        Ok(Frag::of_frame(item, f))
    }

    fn kern_at(&self, f: &Frag, corner: Corner, height: f64) -> f64 {
        let Some(g) = f.glyph else {
            return 0.0;
        };
        let id = match (g.vertical, corner) {
            (true, Corner::TopLeft | Corner::TopRight) => g.last,
            (false, Corner::TopRight | Corner::BottomRight) => g.last,
            _ => g.first,
        };
        self.font.kern(id, corner, height / g.size).unwrap_or(0.0) * g.size
    }

    fn math_kern(&self, base: &Frag, script: &Frag, shift: f64, pos: Corner) -> f64 {
        let (top, bottom) = match pos {
            Corner::TopLeft | Corner::TopRight => (base.ascent() - shift, shift - script.descent()),
            _ => (script.ascent() - shift, shift - base.descent()),
        };
        let inv = match pos {
            Corner::TopLeft => Corner::BottomRight,
            Corner::TopRight => Corner::BottomLeft,
            Corner::BottomLeft => Corner::TopRight,
            Corner::BottomRight => Corner::TopLeft,
        };
        let summed = |h| self.kern_at(base, pos, h) + self.kern_at(script, inv, h);
        summed(top).max(summed(bottom))
    }

    pub(super) fn scripts(
        &self,
        item: &Item,
        base: &Item,
        [t, b, tr, br]: [Option<&Item>; 4],
    ) -> R<Frag> {
        let t = t.map(|x| self.fragment(x)).transpose()?;
        let b = b.map(|x| self.fragment(x)).transpose()?;
        let basef = self.fragment(base)?;
        let tr = tr.map(|x| self.fragment(x)).transpose()?;
        let br = br.map(|x| self.fragment(x)).transpose()?;
        let fs = basef.font_size;
        let m = |f: &Option<Frag>, a: fn(&Frag) -> f64| f.as_ref().map_or(0.0, a);
        let (tx_shift, bx_shift) = if tr.is_none() && br.is_none() {
            (0.0, 0.0)
        } else {
            let sup_up = self.c(
                if base.cramped {
                    K::SuperscriptShiftUpCramped
                } else {
                    K::SuperscriptShiftUp
                },
                fs,
            );
            let sup_bottom_min = self.c(K::SuperscriptBottomMin, fs);
            let sup_bottom_max_with_sub = self.c(K::SuperscriptBottomMaxWithSubscript, fs);
            let sup_drop_max = self.c(K::SuperscriptBaselineDropMax, fs);
            let gap_min = self.c(K::SubSuperscriptGapMin, fs);
            let sub_down = self.c(K::SubscriptShiftDown, fs);
            let sub_top_max = self.c(K::SubscriptTopMax, fs);
            let sub_drop_min = self.c(K::SubscriptBaselineDropMin, fs);
            let text_like = basef.is_text_like();
            let (mut up, mut down) = (0.0f64, 0.0f64);
            if tr.is_some() {
                up = up
                    .max(sup_up)
                    .max(if text_like {
                        0.0
                    } else {
                        basef.base_ascent - sup_drop_max
                    })
                    .max(sup_bottom_min + m(&tr, Frag::descent));
            }
            if br.is_some() {
                down = down
                    .max(sub_down)
                    .max(if text_like {
                        0.0
                    } else {
                        basef.base_descent + sub_drop_min
                    })
                    .max(m(&br, Frag::ascent) - sub_top_max);
            }
            if let (Some(sup), Some(sub)) = (&tr, &br) {
                let sup_bottom = up - sup.descent();
                let sub_top = sub.ascent() - down;
                let gap = sup_bottom - sub_top;
                if gap < gap_min {
                    let increase = gap_min - gap;
                    let sup_only = (sup_bottom_max_with_sub - sup_bottom).clamp(0.0, increase);
                    let rest = (increase - sup_only) / 2.0;
                    up += sup_only + rest;
                    down += rest;
                }
            }
            (up, down)
        };
        let t_shift = t.as_ref().map_or(0.0, |t| {
            basef.ascent()
                + self
                    .c(K::UpperLimitBaselineRiseMin, fs)
                    .max(self.c(K::UpperLimitGapMin, fs) + t.descent())
        });
        let b_shift = b.as_ref().map_or(0.0, |b| {
            basef.descent()
                + self
                    .c(K::LowerLimitBaselineDropMin, fs)
                    .max(self.c(K::LowerLimitGapMin, fs) + b.ascent())
        });
        let ascent = basef
            .ascent()
            .max(tx_shift + m(&tr, Frag::ascent))
            .max(t_shift + m(&t, Frag::ascent));
        let descent = basef
            .descent()
            .max(bx_shift + m(&br, Frag::descent))
            .max(b_shift + m(&b, Frag::descent));
        let delta = basef.italics / 2.0;
        let (t_pre, t_post) = t.as_ref().map_or((0.0, 0.0), |t| {
            let half = (t.width() - basef.width()) / 2.0;
            (half - delta, half + delta)
        });
        let (b_pre, b_post) = b.as_ref().map_or((0.0, 0.0), |b| {
            let half = (b.width() - basef.width()) / 2.0;
            (half + delta, half - delta)
        });
        let space_after = self.c(K::SpaceAfterScript, fs);
        let (tr_post, tr_kern) = tr.as_ref().map_or((0.0, 0.0), |s| {
            let kern = self.math_kern(&basef, s, tx_shift, Corner::TopRight);
            (space_after + s.width() + kern, kern)
        });
        let (br_post, br_kern) = br.as_ref().map_or((0.0, 0.0), |s| {
            let kern = self.math_kern(&basef, s, bx_shift, Corner::BottomRight) - basef.italics;
            (space_after + s.width() + kern, kern)
        });
        let pre = t_pre.max(b_pre).max(0.0);
        let base_width = basef.width();
        let post = t_post.max(b_post).max(tr_post).max(br_post).max(0.0);
        let width = pre + base_width + post;
        let mut f = Frame::new(width, ascent + descent);
        f.baseline = Some(ascent);
        let by = ascent - basef.ascent();
        f.push_frame(pre, by, basef.frame);
        if let Some(s) = tr {
            let y = ascent - tx_shift - s.ascent();
            f.push_frame(pre + base_width + tr_kern, y, s.frame);
        }
        if let Some(s) = br {
            let y = ascent + bx_shift - s.ascent();
            f.push_frame(pre + base_width + br_kern, y, s.frame);
        }
        if let Some(s) = t {
            let y = ascent - t_shift - s.ascent();
            f.push_frame(pre - t_pre, y, s.frame);
        }
        if let Some(s) = b {
            let y = ascent + b_shift - s.ascent();
            f.push_frame(pre - b_pre, y, s.frame);
        }
        Ok(Frag::of_frame(item, f))
    }

    pub(super) fn fenced(
        &self,
        item: &Item,
        open: Option<&Item>,
        close: Option<&Item>,
        body: &[Entry],
        balanced: bool,
        out: &mut Vec<Frag>,
    ) -> R<()> {
        let mut frags = Vec::new();
        self.entries(body, item.font_size, &mut frags)?;
        let relative_to = frags
            .iter()
            .map(|f| {
                if balanced {
                    let axis = self.c(K::AxisHeight, f.font_size);
                    2.0 * (f.ascent() - axis).max(f.descent() + axis)
                } else {
                    f.height()
                }
            })
            .fold(0.0f64, f64::max);
        let has_mid = body.iter().any(|e| {
            matches!(
                e,
                Entry::Item(Item {
                    kind: Kind::Glyph { mid: true, .. },
                    ..
                })
            )
        });
        if has_mid {
            frags.clear();
            for e in body {
                match e {
                    Entry::Item(
                        i @ Item {
                            kind: Kind::Glyph { mid: true, .. },
                            ..
                        },
                    ) => {
                        if let Some(l) = i.lspace.filter(|l| *l != 0.0) {
                            frags.push(Frag::space(l * i.font_size, i.font_size));
                        }
                        frags.push(self.glyph(i, Some(relative_to))?);
                        if let Some(r) = i.rspace.filter(|r| *r != 0.0) {
                            frags.push(Frag::space(r * i.font_size, i.font_size));
                        }
                    }
                    Entry::Item(i) => self.realized(i, &mut frags)?,
                    Entry::Spacing(w) => frags.push(Frag::space(*w, item.font_size)),
                    Entry::Align => {}
                }
            }
        }
        if let Some(o) = open {
            out.push(self.glyph(o, Some(relative_to))?);
        }
        out.extend(frags);
        if let Some(c) = close {
            out.push(self.glyph(c, Some(relative_to))?);
        }
        Ok(())
    }

    fn row(&self, cells: &[Item]) -> R<Vec<Vec<Frag>>> {
        cells.iter().map(|c| self.fragments(c)).collect()
    }

    pub(super) fn table(
        &self,
        item: &Item,
        rows: &[Vec<Vec<Item>>],
        gap: (f64, f64),
        start: bool,
    ) -> R<Frag> {
        let nrows = rows.len();
        let ncols = rows.first().map_or(0, Vec::len);
        if nrows == 0 || ncols == 0 {
            return Ok(Frag::of_frame(item, Frame::default()));
        }
        let fs = item.font_size;
        let (gx, gy) = (gap.0 * fs, gap.1 * fs);
        let den = Style {
            size: item.size,
            cramped: item.cramped,
            dtls: false,
        }
        .den();
        let probe = self.item(
            Kind::Glyph {
                text: "(".into(),
                class: Class::Opening,
                stretch: None,
                mid: false,
            },
            None,
            den,
            item.part,
        );
        let paren = self.base_glyph("(", Class::Opening, &probe, false)?;
        let (pa, pd) = (paren.ascent(), paren.descent());
        let mut cols: Vec<Vec<Cell>> = (0..ncols).map(|_| Vec::new()).collect();
        let mut heights = vec![(0.0f64, 0.0f64); nrows];
        for (r, row) in rows.iter().enumerate() {
            for (c, cell) in row.iter().enumerate() {
                let subs = self.row(cell)?;
                let h = measure(&subs);
                heights[r].0 = heights[r].0.max(h.0.max(pa));
                heights[r].1 = heights[r].1.max(h.1.max(pd));
                if let Some(col) = cols.get_mut(c) {
                    col.push((subs, h));
                }
            }
        }
        let total_height =
            heights.iter().map(|(a, b)| a + b).sum::<f64>() + gy * (nrows as f64 - 1.0);
        let mut frame = Frame::new(0.0, total_height);
        let mut x = 0.0;
        for col in cols {
            let n = col.iter().map(|c| c.0.len()).max().unwrap_or(1);
            let mut widths = vec![0.0f64; n];
            for (subs, _) in &col {
                for (i, s) in subs.iter().enumerate() {
                    widths[i] = widths[i].max(s.iter().map(Frag::width).sum());
                }
            }
            let rows = col
                .into_iter()
                .enumerate()
                .map(|(r, (subs, h))| (subs, h, Some(heights[r])));
            let (size, frames) = stack(rows, &widths, !start, start, gy, 0.0);
            for (f, px, py) in frames {
                frame.push_frame(px + x, py, f);
            }
            x += size.0 + gx;
        }
        frame.w = x - gx;
        let axis = self.c(K::AxisHeight, fs);
        frame.baseline = Some(frame.h / 2.0 + axis);
        Ok(Frag::of_frame(item, frame))
    }

    pub(super) fn accent(&self, item: &Item, base: &Item, accent: &Item, above: bool) -> R<Frag> {
        let basef = self.fragment(base)?;
        let fs = basef.font_size;
        let base_attach = basef.attach;
        let mut accent = accent.clone();
        if above && basef.ascent() > self.c(K::FlattenedAccentBaseHeight, fs) {
            accent.flac = true;
        }
        if let Kind::Glyph {
            stretch: Some(s), ..
        } = &mut accent.kind
        {
            s.relative_to = Some(basef.width());
            s.fall_size = Some(fs);
        }
        let acc = self.fragment(&accent)?;
        let accent_attach = acc.attach.0;
        let accf = acc.frame;
        let width = basef.width();
        let attach = if above { base_attach.0 } else { base_attach.1 };
        let accent_x = attach - accent_attach;
        let (gap, (ax, ay), (bx, by)) = if above {
            let gap = -accf.descent() - basef.ascent().min(self.c(K::AccentBaseHeight, fs));
            (gap, (accent_x, 0.0), (0.0, accf.h + gap))
        } else {
            let gap = -accf.ascent();
            (gap, (accent_x, basef.height() + gap), (0.0, 0.0))
        };
        let mut f = Frame::new(width, accf.h + gap + basef.height());
        f.baseline = Some(by + basef.ascent());
        let (text_like, italics, ba, bd) = (
            basef.text_like,
            basef.italics,
            basef.base_ascent,
            basef.base_descent,
        );
        f.push_frame(bx, by, basef.frame);
        f.push_frame(ax, ay, accf);
        let mut out = Frag::of_frame(item, f);
        out.base_ascent = ba;
        out.base_descent = bd;
        out.italics = italics;
        out.text_like = text_like;
        out.attach = base_attach;
        Ok(out)
    }

    pub(super) fn line(&self, item: &Item, base: &Item, above: bool) -> R<Frag> {
        let content = self.fragment(base)?;
        let fs = content.font_size;
        let (extra, line_y, content_y, baseline, thickness, adjust) = if above {
            let sep = self.c(K::OverbarExtraAscender, fs);
            let t = self.c(K::OverbarRuleThickness, fs);
            let gap = self.c(K::OverbarVerticalGap, fs);
            let extra = sep + t + gap;
            (
                extra,
                sep + t / 2.0,
                extra,
                content.ascent() + extra,
                t,
                0.0,
            )
        } else {
            let sep = self.c(K::UnderbarExtraDescender, fs);
            let t = self.c(K::UnderbarRuleThickness, fs);
            let gap = self.c(K::UnderbarVerticalGap, fs);
            (
                sep + t + gap,
                content.height() + gap + t / 2.0,
                0.0,
                content.ascent(),
                t,
                -content.italics,
            )
        };
        let width = content.width();
        let mut f = Frame::new(width, content.height() + extra);
        f.baseline = Some(baseline);
        let (text_like, italics) = (content.text_like, content.italics);
        f.push_frame(0.0, content_y, content.frame);
        f.items.push(Placed::Rule {
            x0: 0.0,
            y0: line_y,
            x1: width + adjust,
            y1: line_y,
            thickness,
            part: item.part,
        });
        let mut out = Frag::of_frame(item, f);
        out.italics = italics;
        out.text_like = text_like;
        Ok(out)
    }

    pub(super) fn multiline(&self, item: &Item, rows: &[Vec<Item>]) -> R<Frag> {
        let ncols = rows.iter().map(Vec::len).max().unwrap_or(0);
        let mut widths = vec![0.0f64; ncols];
        let mut laid = Vec::with_capacity(rows.len());
        for row in rows {
            let cells = self.row(row)?;
            for (c, cell) in cells.iter().enumerate() {
                widths[c] = widths[c].max(cell.iter().map(Frag::width).sum());
            }
            let h = measure(&cells);
            laid.push((cells, h, None));
        }
        let leading = if item.size >= Size::Text {
            LEADING
        } else {
            TIGHT_LEADING
        } * item.font_size;
        let ((w, h), frames) = stack(laid, &widths, true, false, leading, 0.0);
        let mut f = Frame::new(w, h);
        for (sub, x, y) in frames {
            f.push_frame(x, y, sub);
        }
        f.baseline = Some(h / 2.0 + self.c(K::AxisHeight, item.font_size));
        Ok(Frag::of_frame(item, f))
    }
}

type Row = (Vec<Vec<Frag>>, (f64, f64), Option<(f64, f64)>);
type Cell = (Vec<Vec<Frag>>, (f64, f64));
type Stacked = ((f64, f64), Vec<(Frame, f64, f64)>);

fn stack(
    rows: impl IntoIterator<Item = Row>,
    widths: &[f64],
    right_first: bool,
    start: bool,
    leading: f64,
    start_y: f64,
) -> Stacked {
    let (points, total) = if widths.len() <= 1 {
        (Vec::new(), widths.first().copied().unwrap_or(0.0))
    } else {
        let mut acc = 0.0;
        let points: Vec<f64> = widths
            .iter()
            .map(|w| {
                acc += w;
                acc
            })
            .collect();
        (points, acc)
    };
    let mut frames = Vec::new();
    let (mut w, mut y) = (0.0f64, start_y);
    for (i, (cells, height, row_height)) in rows.into_iter().enumerate() {
        let sub = line_frame(cells, &points, right_first, Some(height));
        let (ra, rd) = row_height.unwrap_or(height);
        if i > 0 {
            y += leading;
        }
        let py = y + ra - sub.ascent();
        let px = if points.is_empty() && !start {
            (total - sub.w) / 2.0
        } else {
            0.0
        };
        w = w.max(sub.w);
        y += ra + rd;
        frames.push((sub, px, py));
    }
    ((w, y), frames)
}
