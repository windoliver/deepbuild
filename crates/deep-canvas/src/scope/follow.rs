use serde_json::{json, Value};

use super::{distance as apart, Event, Scope, DRAG_PX};
use crate::camera::{add, orbit_direction, sub, Offsets, Pivot, Vec3, FLICKS_PER_SECOND};
use crate::ops::exp;

pub const VERB: &str = "camera.follow";
pub const RADII: [f64; 3] = [3.0, 8.0, 20.0];
pub const EASE: f64 = 0.55;
pub const CLEAR: f64 = 0.25;
const RESIDUAL: f64 = 0.02;
const NUDGE: f64 = 1e-3;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Distance {
    Close,
    Mid,
    Wide,
}

impl Distance {
    pub fn parse(name: &str) -> Option<Distance> {
        match name {
            "close" => Some(Distance::Close),
            "mid" => Some(Distance::Mid),
            "wide" => Some(Distance::Wide),
            _ => None,
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Distance::Close => "close",
            Distance::Mid => "mid",
            Distance::Wide => "wide",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Settings {
    pub distance: Distance,
    pub radii: [f64; 3],
    pub ease: f64,
    pub clear: f64,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            distance: Distance::Mid,
            radii: RADII,
            ease: EASE,
            clear: CLEAR,
        }
    }
}

impl Settings {
    pub fn of(control: &Value) -> Option<Settings> {
        let viewer = control.get("class").and_then(Value::as_str) == Some("viewer");
        let follow = control
            .get("follow")
            .filter(|_| viewer && control["verb"] == VERB)?;
        let mut out = Settings::default();
        if let Some(d) = follow.get("distance").and_then(Value::as_str) {
            out.distance = Distance::parse(d)?;
        }
        if let Some(radii) = follow.get("radii").and_then(Value::as_array) {
            let radii: Vec<f64> = radii.iter().filter_map(Value::as_f64).collect();
            out.radii = radii.try_into().ok()?;
        }
        out.ease = follow
            .get("ease")
            .and_then(Value::as_f64)
            .unwrap_or(out.ease);
        out.clear = follow
            .get("clear")
            .and_then(Value::as_f64)
            .unwrap_or(out.clear);
        Some(out)
    }

    pub fn at(self, distance: Distance) -> Settings {
        Settings { distance, ..self }
    }

    fn multiple(&self) -> f64 {
        self.radii[self.distance as usize]
    }

    fn omega(&self) -> f64 {
        let mut x = 1.0;
        for _ in 0..32 {
            x += ((1.0 + x) * exp(-x) - RESIDUAL) / (x * exp(-x));
        }
        x / self.ease
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Sighting {
    pub centre: Vec3,
    pub radius: f64,
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct Spring {
    start: i64,
    error: [f64; 4],
    rate: [f64; 4],
}

impl Spring {
    fn at(&self, t: i64, settings: &Settings, cut: bool) -> ([f64; 4], [f64; 4]) {
        let s = (t - self.start).max(0) as f64 / FLICKS_PER_SECOND as f64;
        if cut || settings.ease <= 0.0 {
            return ([0.0; 4], [0.0; 4]);
        }
        let w = settings.omega();
        let k = exp(-w * s);
        let mut out = ([0.0; 4], [0.0; 4]);
        for i in 0..4 {
            let c = self.rate[i] + w * self.error[i];
            out.0[i] = (self.error[i] + c * s) * k;
            out.1[i] = (self.rate[i] - w * s * c) * k;
        }
        out
    }
}

#[derive(Clone, Debug, PartialEq)]
pub(super) struct Follow {
    entity: String,
    settings: Settings,
    cut: bool,
    spring: Spring,
    radius: f64,
    held: bool,
}

fn span_inside(eye: Vec3, back: Vec3, bounds: &[Vec3; 2], clear: f64) -> Option<(f64, f64)> {
    let (mut near, mut far) = (f64::NEG_INFINITY, f64::INFINITY);
    for k in 0..3 {
        let (lo, hi) = (bounds[0][k] - clear, bounds[1][k] + clear);
        if back[k] == 0.0 {
            if eye[k] <= lo || eye[k] >= hi {
                return None;
            }
            continue;
        }
        let (a, z) = ((lo - eye[k]) / back[k], (hi - eye[k]) / back[k]);
        near = near.max(a.min(z));
        far = far.min(a.max(z));
    }
    (near < far).then_some((near, far))
}

pub fn clear_distance(
    target: Vec3,
    back: Vec3,
    distance: f64,
    meshes: &[[Vec3; 2]],
    clear: f64,
) -> f64 {
    let spans: Vec<(f64, f64)> = meshes
        .iter()
        .filter_map(|b| span_inside(target, back, b, clear))
        .filter(|(_, far)| *far > 0.0)
        .collect();
    let mut d = distance;
    let mut outward = false;
    while let Some((near, far)) = spans.iter().find(|(a, z)| *a < d && d < *z) {
        outward |= *near <= 0.0;
        d = if outward { *far + NUDGE } else { *near - NUDGE };
    }
    d
}

impl Scope {
    pub fn follow(
        &mut self,
        entity: &str,
        settings: Settings,
        t: i64,
        cut: bool,
        seen: Sighting,
    ) -> bool {
        if self.rig.flat
            || self.spec.user.pivot == Pivot::Eye
            || seen.radius.partial_cmp(&0.0) != Some(std::cmp::Ordering::Greater)
        {
            return false;
        }
        self.end_reset();
        let pose = self.pose();
        let same = self.follow.as_ref().filter(|f| f.entity == entity);
        let (aim, distance, rate) = match same {
            Some(f) => {
                let (e, v) = f.spring.at(t, &f.settings, f.cut);
                let aim = add(seen.centre, [e[0], e[1], e[2]]);
                (aim, f.settings.multiple() * f.radius + e[3], v)
            }
            None => (pose.target, pose.distance, [0.0; 4]),
        };
        let offset = sub(aim, seen.centre);
        let gap = distance - settings.multiple() * seen.radius;
        self.follow = Some(Follow {
            entity: entity.to_string(),
            settings,
            cut,
            spring: Spring {
                start: t,
                error: [offset[0], offset[1], offset[2], gap],
                rate,
            },
            radius: seen.radius,
            held: false,
        });
        true
    }

    pub fn following(&self) -> Option<(&str, Settings)> {
        self.follow
            .as_ref()
            .map(|f| (f.entity.as_str(), f.settings))
    }

    pub(super) fn follow_picked(&mut self, id: &str) {
        if let Some(f) = self.follow.as_mut().filter(|f| f.entity != id) {
            f.entity = id.to_string();
            f.held = true;
        }
    }

    pub fn unfollow(&mut self) {
        self.follow = None;
    }

    pub fn moved(&self) -> bool {
        self.offsets != Offsets::default()
    }

    pub(super) fn following_json(&self) -> Value {
        match &self.follow {
            Some(f) => json!({"entity": f.entity, "distance": f.settings.distance.name()}),
            None => Value::Null,
        }
    }

    pub(super) fn follow_input(&mut self, event: &Event) {
        let ends = match event {
            Event::Move(p) => self.press.as_ref().is_some_and(|press| {
                !press.text && (press.dragging || apart(press.at, *p) >= DRAG_PX)
            }),
            Event::Scroll { .. } | Event::Pinch { .. } => true,
            _ => false,
        };
        if ends {
            self.follow = None;
            self.end_reset();
        }
    }

    pub(super) fn unfollow_or_back(&mut self) {
        if self.follow.take().is_none() {
            self.back();
        }
    }

    pub fn follow_seen(&mut self, t: i64, seen: Option<Sighting>, meshes: &[[Vec3; 2]]) {
        let Some(seen) = seen.filter(|s| s.radius > 0.0 && s.radius.is_finite()) else {
            self.follow = None;
            return;
        };
        let (pose, pressed) = (self.pose(), self.press.is_some());
        let Some(f) = self.follow.as_mut() else {
            return;
        };
        if pressed {
            f.held = true;
            return;
        }
        if f.held {
            let offset = sub(pose.target, seen.centre);
            let gap = pose.distance - f.settings.multiple() * seen.radius;
            f.spring = Spring {
                start: t,
                error: [offset[0], offset[1], offset[2], gap],
                rate: [0.0; 4],
            };
            f.held = false;
        }
        f.radius = seen.radius;
        let (e, _) = f.spring.at(t, &f.settings, f.cut);
        let target = add(seen.centre, [e[0], e[1], e[2]]);
        let distance = (f.settings.multiple() * seen.radius + e[3]).max(seen.radius);
        let back = orbit_direction(pose.azimuth, pose.elevation);
        let d = clear_distance(target, back, distance, meshes, f.settings.clear);
        self.offsets.pan = sub(target, self.spec.target);
        self.offsets.zoom = self.rig.distance / d;
    }
}
