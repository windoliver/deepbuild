use serde_json::Value;

use super::{Event, Scope};
use crate::camera::{
    add, ease_in_out_cubic, scale, sub, Move, Offsets, Pivot, Projector, Vec3, FLICKS_PER_SECOND,
};
use crate::nav::{free_turn, ground_step, level_turn, release_speed, Anchor, Turn};

#[derive(Clone, Debug, Default)]
pub(super) struct Nav {
    anchor: Anchor,
    samples: Vec<(i64, [f64; 2])>,
    secondary: bool,
    held: Vec<String>,
    reduced: bool,
    solids: Vec<[Vec3; 2]>,
    now: i64,
    settled: i64,
    marquee: bool,
    boxed: Option<[f64; 4]>,
    facing: Option<Facing>,
}

#[derive(Clone, Copy, Debug)]
struct Facing {
    from: [f64; 2],
    to: [f64; 2],
    start: i64,
}

const FACING: f64 = 0.4;

const FORWARD: [&str; 2] = ["KeyW", "ArrowUp"];
const BACK: [&str; 2] = ["KeyS", "ArrowDown"];
const LEFT: [&str; 2] = ["KeyA", "ArrowLeft"];
const RIGHT: [&str; 2] = ["KeyD", "ArrowRight"];
const RISE: [&str; 1] = ["KeyE"];
const SINK: [&str; 1] = ["KeyQ"];

fn seconds(from: i64, to: i64) -> f64 {
    (to - from) as f64 / FLICKS_PER_SECOND as f64
}

impl Scope {
    pub fn reduced_motion(&mut self, on: bool) {
        self.nav.reduced = on;
    }

    pub fn secondary(&mut self, on: bool) {
        self.nav.secondary = on;
    }

    pub fn walks_or_flies(&self) -> bool {
        self.walking()
    }

    pub fn walking_keys(&self) -> bool {
        !self.nav.held.is_empty()
    }

    pub fn solids(&mut self, boxes: Vec<[Vec3; 2]>) {
        self.nav.solids = boxes;
    }

    fn walking(&self) -> bool {
        !matches!(self.spec.user.moves, Move::Orbit)
    }

    pub(super) fn nav_moving(&self) -> bool {
        self.nav_motion() || (!self.nav.reduced && self.spec.user.idle_turn.is_some())
    }

    fn nav_motion(&self) -> bool {
        let user = &self.spec.user;
        let coasting = self.nav.anchor.coasting(user, self.nav.settled);
        let walking = self.walking() && !self.nav.held.is_empty();
        let facing = self.nav.facing.is_some();
        !self.nav.reduced && (coasting || walking || facing)
    }

    pub fn moves_at(&self) -> Option<i64> {
        let now = self.nav.settled.max(self.nav.now);
        if self.nav_motion() || self.resetting() || (self.gliding() && !self.nav_moving()) {
            return Some(now);
        }
        let [after, _] = self.spec.user.idle_turn.filter(|_| !self.nav.reduced)?;
        let idles = self.nav.anchor.at + (after * FLICKS_PER_SECOND as f64).round() as i64;
        Some(now.max(idles))
    }

    pub(super) fn nav_face(&mut self, from: [f64; 2], to: [f64; 2]) {
        self.end_reset();
        self.nav.facing = None;
        if self.nav.reduced {
            [self.offsets.azimuth, self.offsets.elevation] = to;
            return;
        }
        self.nav.facing = Some(Facing {
            from,
            to,
            start: self.nav.now,
        });
    }

    pub(super) fn nav_rest(&mut self, t: i64) {
        self.nav.settled = t;
        self.nav_still();
    }

    pub(super) fn nav_still(&mut self) {
        self.nav.facing = None;
        self.nav.anchor = Anchor {
            at: self.nav.settled.max(self.nav.now),
            from: self.offsets,
            velocity: [0.0, 0.0],
        };
    }

    fn faced(&mut self, t: i64) {
        let Some(Facing { from, to, start }) = self.nav.facing else {
            return;
        };
        let share = ease_in_out_cubic(seconds(start, t) / FACING);
        if share >= 1.0 {
            [self.offsets.azimuth, self.offsets.elevation] = to;
            self.nav.facing = None;
            self.nav.anchor = Anchor {
                at: t,
                from: self.offsets,
                velocity: [0.0, 0.0],
            };
            return;
        }
        self.offsets.azimuth = from[0] + (to[0] - from[0]) * share;
        self.offsets.elevation = from[1] + (to[1] - from[1]) * share;
    }

    pub(super) fn nav_settle(&mut self, doc: &Value, t: i64) {
        if !self.nav_moving() || self.resetting() || self.press.is_some() || t < self.nav.anchor.at
        {
            return;
        }
        self.nav.settled = t;
        let from = self.nav.anchor.from;
        let [yaw, pitch] = self.nav.anchor.amount(&self.spec.user, t, self.nav.reduced);
        if yaw != 0.0 || pitch != 0.0 {
            self.turned(&from, yaw, pitch);
        }
        if self.walking() && !self.nav.held.is_empty() {
            self.offsets.pan = self.stepped(doc, &from, seconds(self.nav.anchor.at, t));
        }
        self.faced(t);
    }

    fn turned(&mut self, from: &Offsets, yaw: f64, pitch: f64) {
        let user = self.spec.user;
        if user.pivot == Pivot::Free || matches!(user.moves, Move::Fly { .. }) {
            let pose = self.spec.pose(&self.rig, from);
            self.offsets.turn = self.spun(from.turn, &pose, yaw, pitch);
            return;
        }
        self.offsets.azimuth = from.azimuth + yaw;
        let elevation = self.rig.elevation + from.elevation + pitch;
        self.offsets.elevation = elevation.clamp(user.pitch[0], user.pitch[1]) - self.rig.elevation;
    }

    fn spun(&self, turn: Turn, pose: &crate::camera::Pose, yaw: f64, pitch: f64) -> Turn {
        match self.spec.user.moves {
            Move::Fly { roll: false, .. } => level_turn(turn, pose, yaw, pitch),
            _ => free_turn(turn, pose, yaw, pitch),
        }
    }

    pub(super) fn nav_before(&mut self, doc: &Value, t: i64, event: &Event) {
        self.nav_settle(doc, t);
        self.nav.now = t;
        match event {
            Event::Down { pos, toggle, .. } => {
                self.nav.facing = None;
                self.nav.marquee = *toggle && !self.rig.flat;
                self.nav.samples = vec![(t, *pos)];
            }
            Event::Move(p) | Event::Up(p) if self.press.is_some() => self.nav.samples.push((t, *p)),
            _ => {}
        }
    }

    pub(super) fn nav_after(&mut self, t: i64, event: &Event, dragged: bool) {
        let user = self.spec.user;
        let hover = matches!(event, Event::Move(_)) && self.press.is_none();
        let mut velocity = if hover {
            self.nav.anchor.velocity_at(&user, t)
        } else {
            [0.0, 0.0]
        };
        if let (Event::Up(p), true, true) = (event, dragged, self.nav.marquee) {
            let a = self.nav.samples.first().map_or(*p, |(_, a)| *a);
            self.nav.boxed = Some([
                a[0].min(p[0]),
                a[1].min(p[1]),
                a[0].max(p[0]),
                a[1].max(p[1]),
            ]);
        } else if let (Event::Up(_), true, Some(_)) = (event, dragged, user.fling) {
            let released = self.nav.samples.last().copied();
            let segment = released.and_then(|(t1, b)| {
                let from = self
                    .nav
                    .samples
                    .iter()
                    .rev()
                    .find(|(t, a)| *t < t1 && *a != b);
                from.map(|&(t0, a)| ((t0, a), (t1, b)))
            });
            if let Some(((t0, a), (t1, b))) = segment {
                let s = seconds(t0, t1);
                if !self.pans() {
                    velocity = [
                        -release_speed(b[0] - a[0], s) * user.turn,
                        release_speed(b[1] - a[1], s) * user.tilt,
                    ];
                }
            }
        }
        if matches!(event, Event::Up(_)) {
            self.nav.samples.clear();
            self.nav.secondary = false;
            self.nav.marquee = false;
        }
        self.nav.anchor = Anchor {
            at: t,
            from: self.offsets,
            velocity,
        };
    }

    fn pans(&self) -> bool {
        self.spec.user.drag_pan != self.nav.secondary
    }

    pub(super) fn nav_drag(&mut self, p: [f64; 2]) -> bool {
        let Some(press) = &self.press else {
            return false;
        };
        if self.nav.marquee {
            return true;
        }
        let (from, at) = (press.from, press.at);
        let user = self.spec.user;
        let (dx, dy) = (p[0] - at[0], p[1] - at[1]);
        if self.pans() {
            let rect = self.drawn();
            let view = Projector::new(
                &self.spec.pose(&self.rig, &from),
                [rect[2], rect[3]],
                [rect[2], rect[3]],
            );
            let a = view.unproject_at_target(at[0] - rect[0], at[1] - rect[1]);
            let b = view.unproject_at_target(p[0] - rect[0], p[1] - rect[1]);
            let step = sub(a, b);
            let step = if user.pan_ground {
                ground_step(view.pose(), step)
            } else {
                step
            };
            self.offsets.pan = add(from.pan, step);
            return true;
        }
        if user.pivot == Pivot::Free || matches!(user.moves, Move::Fly { .. }) {
            let pose = self.spec.pose(&self.rig, &from);
            self.offsets.turn = self.spun(from.turn, &pose, -dx * user.turn, dy * user.tilt);
            return true;
        }
        false
    }

    pub(super) fn drag(&mut self, p: [f64; 2]) {
        let Some(press) = &self.press else { return };
        let (grabbed, from, at) = (press.grabbed, press.from, press.at);
        if self.rig.flat {
            self.offsets.pan = self.pan_to(grabbed, p, self.offsets.zoom);
            return;
        }
        if self.nav_drag(p) {
            return;
        }
        let user = self.spec.user;
        self.offsets.azimuth = from.azimuth - (p[0] - at[0]) * user.turn;
        let elevation = self.rig.elevation + from.elevation + (p[1] - at[1]) * user.tilt;
        self.offsets.elevation = elevation.clamp(user.pitch[0], user.pitch[1]) - self.rig.elevation;
    }

    pub fn nav_key(&mut self, doc: &Value, t: i64, code: &str, down: bool) -> bool {
        if !self.walking() {
            return false;
        }
        let keys = [&FORWARD[..], &BACK, &LEFT, &RIGHT, &RISE, &SINK];
        if !keys.iter().any(|k| k.contains(&code)) {
            return false;
        }
        self.end_reset();
        self.nav_settle(doc, t);
        self.nav.held.retain(|k| k != code);
        if down {
            self.nav.held.push(code.to_string());
        }
        self.nav.anchor = Anchor {
            at: t,
            from: self.offsets,
            velocity: [0.0, 0.0],
        };
        true
    }

    pub fn marquee(&mut self) -> Option<[f64; 4]> {
        self.nav.boxed.take()
    }

    pub fn select_boxed(&mut self, ids: Vec<String>) {
        self.selection = ids;
        self.details = None;
    }

    pub fn nav_input(&mut self, doc: &Value, t: i64) {
        if self.press.is_some() {
            return;
        }
        self.nav_settle(doc, t);
        self.nav.anchor = Anchor {
            at: t,
            from: self.offsets,
            velocity: [0.0, 0.0],
        };
    }

    pub fn nav_look(&mut self, doc: &Value, t: i64, delta: [f64; 2]) {
        if !self.walking() {
            return;
        }
        self.end_reset();
        self.nav_settle(doc, t);
        let (from, user) = (self.offsets, self.spec.user);
        self.turned(&from, -delta[0] * user.turn, delta[1] * user.tilt);
        self.nav.anchor = Anchor {
            at: t,
            from: self.offsets,
            velocity: [0.0, 0.0],
        };
    }

    pub fn nav_blur(&mut self, doc: &Value, t: i64) {
        if self.nav.held.is_empty() {
            return;
        }
        self.nav_settle(doc, t);
        self.nav.held.clear();
        self.nav.anchor.at = t;
        self.nav.anchor.from = self.offsets;
    }

    fn intent(&self) -> [f64; 3] {
        let on = |keys: &[&str]| self.nav.held.iter().any(|k| keys.contains(&k.as_str()));
        let axis = |plus: &[&str], minus: &[&str]| {
            f64::from(u8::from(on(plus))) - f64::from(u8::from(on(minus)))
        };
        [
            axis(&RIGHT, &LEFT),
            axis(&RISE, &SINK),
            axis(&FORWARD, &BACK),
        ]
    }

    fn stepped(&self, doc: &Value, from: &Offsets, s: f64) -> Vec3 {
        let [right, rise, ahead] = self.intent();
        let pose = self.spec.pose(&self.rig, from);
        let (r, u, f) = pose.basis();
        match self.spec.user.moves {
            Move::Fly { speed, .. } => {
                let along = add(add(scale(r, right), scale(u, rise)), scale(f, ahead));
                let n = crate::camera::length(along);
                if n == 0.0 {
                    return from.pan;
                }
                let eye = add(pose.position, scale(along, speed * s / n));
                add(from.pan, sub(self.inside_bounds(doc, eye), pose.position))
            }
            Move::Walk { eye, radius, speed } => {
                let level = |v: Vec3| [v[0], 0.0, v[2]];
                let along = add(scale(level(r), right), scale(level(f), ahead));
                let n = crate::camera::length(along);
                let reach = if n == 0.0 {
                    [0.0; 3]
                } else {
                    scale(along, speed * s / n)
                };
                let at = crate::nav::walk(&self.nav.solids, pose.position, reach, eye, radius);
                add(from.pan, sub(at, pose.position))
            }
            Move::Orbit => from.pan,
        }
    }

    fn inside_bounds(&self, doc: &Value, eye: Vec3) -> Vec3 {
        let user = self.spec.user;
        let drawn =
            crate::draw::union(self.nav.solids.iter().copied()).or_else(|| self.drawn_bounds(doc));
        let Some([low, high]) = drawn.filter(|_| user.pan_bounds_content) else {
            return eye;
        };
        [0, 1, 2].map(|k| {
            let margin = (high[k] - low[k]) * user.pan_margin;
            eye[k].clamp(low[k] - margin, high[k] + margin)
        })
    }
}
