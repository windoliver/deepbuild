use serde_json::{json, Value};

use super::{distance, Scope};
use crate::camera::{deg, dot, rad, Move, Pivot, Vec3};
use crate::ops::{asin, atan2, cos, sin};

pub const AXES: &str = "canvas.axes";
const MARKERS: [(&str, Vec3); 6] = [
    ("+x", [1.0, 0.0, 0.0]),
    ("-x", [-1.0, 0.0, 0.0]),
    ("+y", [0.0, 1.0, 0.0]),
    ("-y", [0.0, -1.0, 0.0]),
    ("+z", [0.0, 0.0, 1.0]),
    ("-z", [0.0, 0.0, -1.0]),
];
const CORNER: f64 = 44.0;
const REACH: f64 = 28.0;
pub const DOT: f64 = 8.0;

#[derive(Clone, Debug, PartialEq)]
pub struct Marker {
    pub id: String,
    pub axis: &'static str,
    pub name: String,
    pub pos: [f64; 2],
    pub focused: bool,
}

impl Marker {
    pub fn plus(&self) -> bool {
        self.axis.starts_with('+')
    }

    pub fn json(&self) -> Value {
        json!({"id": self.id, "axis": self.axis, "name": self.name, "pos": self.pos, "focused": self.focused})
    }
}

pub fn axis_places(
    (right, up, forward): (Vec3, Vec3, Vec3),
    [cos, sin]: [f64; 2],
    centre: [f64; 2],
) -> Vec<(&'static str, [f64; 2])> {
    let mut axes = MARKERS;
    axes.sort_by(|(_, a), (_, b)| dot(*b, forward).total_cmp(&dot(*a, forward)));
    let place = |(axis, a): (&'static str, Vec3)| {
        let (x, y) = (REACH * dot(a, right), -REACH * dot(a, up));
        let turned = [x * cos - y * sin, x * sin + y * cos];
        (axis, [centre[0] + turned[0], centre[1] + turned[1]])
    };
    axes.into_iter().map(place).collect()
}

pub(super) fn wrapped(degrees: f64) -> f64 {
    (degrees + 180.0).rem_euclid(360.0) - 180.0
}

impl Scope {
    fn axes_shown(&self) -> bool {
        let user = &self.spec.user;
        user.written && !self.rig.flat && user.moves == Move::Orbit && user.pivot != Pivot::Free
    }

    pub fn drawn(&self) -> [f64; 4] {
        let r = self.rect();
        let [w, h] = self.fitted([r[2], r[3]]);
        if self.rig.flat && self.roams {
            return [r[0] + (r[2] - w) / 2.0, r[1] + (r[3] - h) / 2.0, w, h];
        }
        [r[0], r[1], w, h]
    }

    pub fn markers(&self) -> Vec<Marker> {
        if !self.axes_shown() {
            return Vec::new();
        }
        let r = self.drawn();
        let pose = self.pose();
        let roll = [cos(rad(pose.roll)), sin(rad(pose.roll))];
        let centre = [r[0] + CORNER, r[1] + r[3] - CORNER];
        let focus = self.focus.as_ref().map(|(id, _)| id.as_str());
        axis_places(pose.basis(), roll, centre)
            .into_iter()
            .map(|(axis, pos)| {
                let id = format!("{AXES}/{axis}");
                Marker {
                    focused: focus == Some(id.as_str()),
                    id,
                    axis,
                    name: format!("View from {}", axis.to_uppercase()),
                    pos,
                }
            })
            .collect()
    }

    pub(super) fn marker_at(&self, p: [f64; 2]) -> Option<&'static str> {
        let markers = self.markers();
        let mut near = markers.iter().filter(|m| distance(m.pos, p) <= DOT);
        near.next_back().map(|m| m.axis)
    }

    pub(super) fn marker_stops(&self) -> Vec<(String, Option<String>)> {
        let shown = self.axes_shown();
        let stops = MARKERS.iter().filter(|_| shown);
        stops
            .map(|(axis, ..)| (format!("{AXES}/{axis}"), None))
            .collect()
    }

    pub(super) fn face_focused(&mut self) {
        let focus = self.focus.as_ref().map(|(id, _)| id.clone());
        let axis = focus
            .as_deref()
            .and_then(|id| id.strip_prefix(AXES)?.strip_prefix('/'));
        let axis = MARKERS.iter().find(|(name, ..)| Some(*name) == axis);
        if let Some((axis, ..)) = axis.filter(|_| self.axes_shown()) {
            self.face(axis);
        }
    }

    pub(super) fn face(&mut self, axis: &str) {
        let Some((.., a)) = MARKERS.iter().find(|(name, ..)| *name == axis) else {
            return;
        };
        let pose = self.pose();
        let pitch = self.spec.user.pitch;
        let elevation = deg(asin(a[1])).clamp(pitch[0], pitch[1]);
        let azimuth = if a[1] == 0.0 {
            deg(atan2(a[0], a[2]))
        } else {
            pose.azimuth
        };
        let from = [self.offsets.azimuth, self.offsets.elevation];
        let to = [
            from[0] + wrapped(azimuth - pose.azimuth),
            elevation - self.rig.elevation,
        ];
        self.nav_face(from, to);
    }
}
