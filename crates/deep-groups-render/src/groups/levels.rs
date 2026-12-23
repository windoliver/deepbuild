use std::borrow::Cow;

use deep_canvas_drawn::medium::{Kind, Medium};
use deep_canvas_marks::scene::{Drawn, Scope};
use deep_gpu::counted::CountedView as _;
use deep_marks_render::gpu::Part;
use serde_json::Value;

use super::{past_marks, union, wants, without, Groups, Mix, Run, Space, ACC};
use crate::drawn::{reads_past, Laid};
use crate::{refused, Planted};

pub(super) struct Piece<'a> {
    marks: Cow<'a, [Drawn]>,
    medium: Option<Medium>,
    holds: [u32; 4],
    paints: [u32; 4],
    rect: [u32; 4],
    masked: bool,
}

pub(super) fn soft_radius(m: &Medium) -> f64 {
    match &m.kind {
        Kind::Wash(w) => w.bleed.max(4.0),
        Kind::Hatch(h) if h.follow == 1 => 24.0,
        _ => 0.0,
    }
}

pub(super) fn shown([_, _, w, h]: [u32; 4]) -> bool {
    w > 0 && h > 0
}

fn shared([ax, ay, aw, ah]: [u32; 4], [bx, by, bw, bh]: [u32; 4]) -> [u32; 4] {
    let (x, y) = (ax.max(bx), ay.max(by));
    let (right, bottom) = ((ax + aw).min(bx + bw), (ay + ah).min(by + bh));
    [x, y, right.saturating_sub(x), bottom.saturating_sub(y)]
}

fn grown([x, y, w, h]: [u32; 4], by: u32, size: [u32; 2]) -> [u32; 4] {
    if !shown([x, y, w, h]) {
        return [x, y, w, h];
    }
    let (left, top) = (x.saturating_sub(by), y.saturating_sub(by));
    let right = (x + w).saturating_add(by).min(size[0]);
    let bottom = (y + h).saturating_add(by).min(size[1]);
    [left, top, right - left, bottom - top]
}

fn under_a_mask(marks: &[Drawn]) -> bool {
    let mut scopes = marks.iter().flat_map(|d| &d.scopes);
    scopes.any(|s| matches!(s, Scope::Mask { .. }))
}

fn stacked<'a>(pieces: Vec<Piece<'a>>) -> Vec<Vec<Piece<'a>>> {
    let mut levels: Vec<Vec<Piece<'a>>> = Vec::new();
    for piece in pieces {
        let meets = |p: &Piece<'a>| shown(shared(p.holds, piece.holds));
        let under = |level: &Vec<Piece<'a>>| level.iter().any(meets);
        let above = levels.iter().rposition(under).map_or(0, |k| k + 1);
        let taken = |level: &&Vec<Piece<'a>>| piece.masked && level.iter().any(|p| p.masked);
        let at = above + levels[above..].iter().take_while(taken).count();
        if at == levels.len() {
            levels.push(Vec::new());
        }
        levels[at].push(piece);
    }
    levels
}

impl Run<'_> {
    pub(super) fn plain<'a>(&self, marks: &'a [Drawn]) -> Piece<'a> {
        let rect = self.covers(union(marks), past_marks(marks) + 2.0);
        Piece {
            marks: Cow::Borrowed(marks),
            medium: None,
            holds: rect,
            paints: rect,
            rect,
            masked: under_a_mask(marks),
        }
    }

    pub(super) fn filled(&self, group: &[Drawn], k: usize) -> Option<Piece<'static>> {
        let Scope::Opacity {
            effect: Some(e), ..
        } = &group[0].scopes[k]
        else {
            return None;
        };
        let m = e.medium.as_deref()?;
        let others = |d: &Drawn| d.scopes.iter().enumerate().any(|(i, s)| i != k && wants(s));
        let reads_only_marks = soft_radius(m) == 0.0
            && m.resist.is_empty()
            && self.space == Space::Encoded
            && self.planted != Some(Planted::GroupPassReadsEarlier)
            && !group.iter().any(others);
        if !reads_only_marks {
            return None;
        }
        let inside: Vec<Drawn> = group.iter().map(|d| without(d, k)).collect();
        let bounds = union(&inside);
        let rect = self.covers(bounds, m.grow() + 1.0);
        let holds = grown(rect, reads_past(m), self.size);
        let drawn = self.covers(bounds, past_marks(&inside) + 2.0);
        Some(Piece {
            masked: under_a_mask(&inside),
            marks: Cow::Owned(inside),
            medium: Some(self.seen_medium(m)),
            holds,
            paints: shared(holds, drawn),
            rect,
        })
    }

    pub(super) fn seen_medium(&self, m: &Medium) -> Medium {
        let mut seen = m.clone();
        seen.bounds = self.seen(m.bounds);
        if let Kind::Lit { lamps, .. } = &mut seen.kind {
            for l in lamps {
                let [at_x, at_y, ..] = self.seen([l.at[0], l.at[1], 0.0, 0.0]);
                l.at = [at_x, at_y];
            }
        }
        seen
    }
}

impl Groups {
    pub(super) fn lay(
        &mut self,
        x: &mut Run<'_>,
        pieces: Vec<Piece<'_>>,
        into: &wgpu::Texture,
    ) -> Result<(), Value> {
        stacked(pieces)
            .iter()
            .try_for_each(|level| self.level(x, level, into))
    }

    fn level<'a>(
        &mut self,
        x: &mut Run<'_>,
        pieces: &'a [Piece<'_>],
        into: &wgpu::Texture,
    ) -> Result<(), Value> {
        let (device, size) = (x.device, x.size);
        let d = &device.device;
        let picture = self.take_as(device, size, x.vello.format(), false);
        let view = picture.counted_view(&Default::default());
        let mut encoder = d.create_command_encoder(&Default::default());
        let part = |p: &'a Piece<'_>| Part {
            marks: &p.marks,
            holds: p.holds,
            paints: p.paints,
        };
        let parts: Vec<Part<'a>> = pieces.iter().map(part).collect();
        x.vello.draw_parts(
            d,
            &device.queue,
            &mut encoder,
            &parts,
            size,
            &view,
            x.options,
        )?;
        let laid: Vec<Laid<'_>> = pieces
            .iter()
            .filter(|p| shown(p.rect))
            .filter_map(|p| {
                Some(Laid {
                    medium: p.medium.as_ref()?,
                    cover: &view,
                    soft: None,
                    resist: None,
                    rect: p.rect,
                })
            })
            .collect();
        let through = match laid.is_empty() {
            true => None,
            false => Some(self.through(x, &mut encoder, &laid)?),
        };
        let filled = through.as_ref().unwrap_or(&picture);
        let filled = filled.counted_view(&Default::default());
        let mix = |p: &Piece<'_>| Mix {
            decode: p.medium.is_none() && x.space == Space::Linear,
            rect: p.rect,
            ..Mix::over(if p.medium.is_some() { &filled } else { &view }, size)
        };
        let mixes: Vec<Mix<'_>> = pieces.iter().map(mix).collect();
        self.mixed(device, &mut encoder, into, &mixes, size);
        device.queue.submit([encoder.finish()]);
        deep_gpu::spans::done_with(&into.counted_view(&Default::default()));
        self.give(&picture);
        if let Some(t) = &through {
            self.give(t);
        }
        Ok(())
    }

    pub(super) fn through(
        &mut self,
        x: &Run<'_>,
        encoder: &mut wgpu::CommandEncoder,
        laid: &[Laid<'_>],
    ) -> Result<wgpu::Texture, Value> {
        let page = x
            .page
            .ok_or_else(|| refused("bad_input", "a drawn mark needs its look's page"))?;
        let out = self.take_as(x.device, x.size, ACC, false);
        let view = out.counted_view(&Default::default());
        let linear = x.space == Space::Linear;
        self.passes_on(x.device)
            .media(x.device, encoder, page, laid, linear, &view);
        Ok(out)
    }
}
