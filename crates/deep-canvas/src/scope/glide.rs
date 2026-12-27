use serde_json::Value;

use super::{targets, Bounds, Event, Scope};
use crate::camera::{
    add, ease_in_out_cubic, scale, sub, Offsets, Projector, Vec3, FLICKS_PER_SECOND,
};

#[derive(Clone, Copy, Debug)]
struct Eased {
    from: Vec3,
    to: Vec3,
    zoom: (f64, f64),
    start: i64,
    span: i64,
}

#[derive(Clone, Copy, Debug)]
struct Reset {
    from: Offsets,
    start: i64,
    span: i64,
}

impl Reset {
    fn at(&self, t: i64) -> Option<Offsets> {
        let keep = 1.0 - ease_in_out_cubic((t - self.start) as f64 / self.span as f64);
        let from = self.from;
        (keep > 0.0).then(|| Offsets {
            azimuth: from.azimuth * keep,
            elevation: from.elevation * keep,
            zoom: crate::ops::exp(crate::ops::log(from.zoom) * keep),
            pan: scale(from.pan, keep),
            turn: crate::nav::part(from.turn, keep),
        })
    }
}

#[derive(Clone, Copy, Debug, Default)]
pub(super) struct Glide {
    at: i64,
    rest: Option<[f64; 2]>,
    held: bool,
    away: bool,
    eased: Option<Eased>,
    reset: Option<Reset>,
}

pub fn goes(control: &Value) -> bool {
    control["class"] == "viewer" && control["verb"] == "camera.goto"
}

pub fn resets(control: &Value) -> bool {
    control["class"] == "viewer" && control["verb"] == "camera.reset"
}

pub fn reset_keys(doc: &Value) -> impl Iterator<Item = &str> {
    let controls = doc.get("controls").and_then(Value::as_object);
    let controls = controls.into_iter().flat_map(serde_json::Map::values);
    controls
        .filter(|control| resets(control))
        .filter_map(|control| control.get("keys")?.as_object())
        .flat_map(|keys| keys.keys().map(String::as_str))
}

fn side(at: f64, size: f64, margin: f64) -> f64 {
    match (at <= margin, at >= size - margin) {
        (true, false) => -1.0,
        (false, true) => 1.0,
        (true, true) if at < size - at => -1.0,
        (true, true) if at > size - at => 1.0,
        _ => 0.0,
    }
}

impl Scope {
    pub(super) fn drawn_bounds(&self, doc: &Value) -> Option<[Vec3; 2]> {
        let boxes = targets(doc, self.rig.flat)
            .into_iter()
            .filter_map(|target| match target.bounds {
                Bounds::Rect([x, y, w, h]) => Some([[x, y, 0.0], [x + w, y + h, 0.0]]),
                bounds => bounds
                    .box3()
                    .map(|(centre, half)| [sub(centre, half), add(centre, half)]),
            });
        crate::draw::union(boxes)
    }

    pub(super) fn pan_range(&self, doc: &Value) -> Option<[[f64; 2]; 3]> {
        let user = self.spec.user;
        let [low, high] = self.drawn_bounds(doc).filter(|_| user.pan_bounds_content)?;
        Some([0, 1, 2].map(|axis| {
            let margin = (high[axis] - low[axis]) * user.pan_margin;
            [low[axis] - margin, high[axis] + margin]
        }))
    }

    fn held_in(&mut self, doc: &Value, before: Vec3) {
        let Some(range) = self.pan_range(doc) else {
            return;
        };
        let target = self.spec.target;
        for axis in 0..3 {
            let was = target[axis] + before[axis];
            let at = (target[axis] + self.offsets.pan[axis])
                .clamp(range[axis][0].min(was), range[axis][1].max(was));
            self.offsets.pan[axis] = at - target[axis];
        }
    }

    pub fn hold(&mut self, doc: &Value) {
        self.held_in(doc, [0.0; 3]);
    }

    pub(super) fn still(&mut self) {
        self.glide.eased = None;
        self.glide.reset = None;
    }

    pub(super) fn resetting(&self) -> bool {
        self.glide.reset.is_some()
    }

    pub(super) fn end_reset(&mut self) {
        if self.glide.reset.take().is_none() {
            return;
        }
        if let Some(press) = &mut self.press {
            press.from = self.offsets;
        }
        self.nav_still();
    }

    pub fn reset(&mut self, doc: &Value, t: i64, cut: bool) {
        self.settle(doc, t);
        self.still();
        self.unfollow();
        let mut from = self.offsets;
        let [low, high] = self.spec.user.yaw;
        if high - low >= 360.0 {
            from.azimuth = super::axes::wrapped(from.azimuth);
        }
        let span = (self.spec.ease_back * FLICKS_PER_SECOND as f64) as i64;
        let eases = self.moved() && !cut && span > 0;
        self.offsets = if eases { from } else { Offsets::default() };
        self.nav_still();
        let start = t;
        self.glide.reset = eases.then_some(Reset { from, start, span });
    }

    fn edge(&self) -> Option<(f64, f64, f64)> {
        let edge = self.spec.user.pan_edge.filter(|edge| edge.rate > 0.0)?;
        let free = !self.glide.away && !self.glide.held;
        let at = self.glide.rest.filter(|_| free)?;
        let rect = match self.rig.flat {
            true => self.rect(),
            false => self.drawn(),
        };
        let (dx, dy) = (
            side(at[0] - rect[0], rect[2], edge.margin),
            side(at[1] - rect[1], rect[3], edge.margin),
        );
        (dx != 0.0 || dy != 0.0).then_some((dx, dy, edge.rate))
    }

    pub fn page_point(&self, at: [f64; 2]) -> Option<[f64; 2]> {
        self.rig.flat.then(|| match self.flat_page {
            true => self.content(at, &self.offsets),
            false => self.over_scene(at),
        })
    }

    pub fn gliding(&self) -> bool {
        self.glide.eased.is_some() || self.resetting() || self.edge().is_some() || self.nav_moving()
    }

    pub fn settle(&mut self, doc: &Value, t: i64) {
        let seconds = (t - self.glide.at) as f64 / FLICKS_PER_SECOND as f64;
        self.glide.at = t;
        if let Some(reset) = self.glide.reset {
            let left = reset.at(t);
            self.offsets = left.unwrap_or_default();
            if left.is_none() {
                self.glide.reset = None;
                self.nav_rest(t);
            }
            return;
        }
        if self.press.as_ref().is_some_and(|press| press.dragging) {
            self.glide.eased = None;
        }
        let shown = self.offsets.pan;
        if let Some((dx, dy, rate)) = self.edge() {
            self.glide.eased = None;
            let rect = self.drawn();
            let view = Projector::new(&self.pose(), [rect[2], rect[3]], [rect[2], rect[3]]);
            let step = rate * view.pose().view_width * seconds.max(0.0);
            self.offsets.pan = add(shown, view.screen_step(dx * step, dy * step));
            self.held_in(doc, shown);
        } else if let Some(eased) = self.glide.eased {
            let share = ease_in_out_cubic((t - eased.start) as f64 / eased.span as f64);
            self.offsets.pan = add(eased.from, scale(sub(eased.to, eased.from), share));
            self.offsets.zoom = eased.zoom.0 + (eased.zoom.1 - eased.zoom.0) * share;
            if share >= 1.0 {
                (self.offsets.pan, self.glide.eased) = (eased.to, None);
            }
            self.held_in(doc, shown);
        }
        self.nav_settle(doc, t);
    }

    pub fn goto(
        &mut self,
        doc: &Value,
        point: Vec3,
        fit: Option<[f64; 4]>,
        ease: f64,
        t: i64,
        cut: bool,
    ) {
        let framing = fit.filter(|_| self.rig.flat).map(Bounds::Rect);
        self.glide_to(doc, point, framing, ease, t, cut);
    }

    pub(super) fn glide_to(
        &mut self,
        doc: &Value,
        point: Vec3,
        framing: Option<Bounds>,
        ease: f64,
        t: i64,
        cut: bool,
    ) {
        self.settle(doc, t);
        self.end_reset();
        let (from, zoom) = (self.offsets.pan, self.offsets.zoom);
        match framing {
            Some(bounds) => self.frame(&bounds),
            None => self.offsets.pan = sub(point, self.spec.target),
        }
        self.held_in(doc, from);
        let eased = Eased {
            from,
            to: self.offsets.pan,
            zoom: (zoom, self.offsets.zoom),
            start: t,
            span: (ease * FLICKS_PER_SECOND as f64) as i64,
        };
        self.glide.eased = (!cut && eased.span > 0).then_some(eased);
        if self.glide.eased.is_some() {
            (self.offsets.pan, self.offsets.zoom) = (from, zoom);
        }
    }

    pub fn pointed(&mut self, event: &Event, t: i64) {
        let panning = self.edge().is_some();
        match event {
            Event::Down { .. } => (self.glide.held, self.glide.rest) = (true, None),
            Event::Up(_) => self.glide.held = false,
            Event::Move(at) if !self.glide.held && !self.glide.away => self.glide.rest = Some(*at),
            _ => return,
        }
        if !panning {
            self.glide.at = t;
        }
    }

    pub fn window_active(&mut self, active: bool) {
        self.glide.away = !active;
        if !active {
            self.glide.rest = None;
        }
    }
}
