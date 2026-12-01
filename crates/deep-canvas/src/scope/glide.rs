use crate::camera::{ease_in_out_cubic, Offsets, Pose, FLICKS_PER_SECOND};

use super::{Bounds, Event, Scope};

#[derive(Clone, Copy, Debug)]
pub(super) struct Glide {
    from: Offsets,
    to: Offsets,
    start: i64,
    span: i64,
}

impl Scope {
    pub fn authored_pose(&self) -> Pose {
        self.spec.pose(&self.rig, &Offsets::default())
    }

    pub fn goto(&mut self, centre: [f64; 3], fit: Option<[f64; 4]>, ease: f64, t: i64, cut: bool) {
        self.at(t);
        let from = self.offsets;
        match fit.filter(|_| self.rig.flat) {
            Some(rect) => self.frame(&Bounds::Rect(rect)),
            None => {
                self.offsets.pan = [0, 1, 2].map(|k| centre[k] - self.spec.target[k]);
                if self.rig.flat {
                    self.offsets.pan[2] = from.pan[2];
                }
            }
        }
        let span = (ease * FLICKS_PER_SECOND as f64) as i64;
        self.glide = (!cut && span > 0).then_some(Glide {
            from,
            to: self.offsets,
            start: t,
            span,
        });
        if self.glide.is_some() {
            self.offsets = from;
        }
    }

    pub fn at(&mut self, t: i64) {
        let Some(g) = self.glide else {
            return;
        };
        if t >= g.start + g.span {
            self.offsets = g.to;
            self.glide = None;
            return;
        }
        let s = ease_in_out_cubic((t - g.start) as f64 / g.span as f64);
        let mix = |a: f64, b: f64| a + (b - a) * s;
        self.offsets.pan = [0, 1, 2].map(|k| mix(g.from.pan[k], g.to.pan[k]));
        self.offsets.zoom = mix(g.from.zoom, g.to.zoom);
    }

    pub(super) fn take_over(&mut self, t: i64, event: &Event) {
        if matches!(
            event,
            Event::Down { .. } | Event::Scroll { .. } | Event::Pinch { .. }
        ) {
            self.at(t);
            self.glide = None;
        }
    }
}
