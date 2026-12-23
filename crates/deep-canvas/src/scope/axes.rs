use serde_json::{json, Map, Value};

use super::{distance, Scope};
use crate::camera::{deg, dot, Move, Pivot, Pose, Refused, Vec3};
use crate::ops::{asin, atan2};

pub const AXES: &str = "canvas.axes";
const MARKERS: [(&str, &str, Vec3); 6] = [
    ("+x", "+X", [1.0, 0.0, 0.0]),
    ("-x", "-X", [-1.0, 0.0, 0.0]),
    ("+y", "+Y", [0.0, 1.0, 0.0]),
    ("-y", "-Y", [0.0, -1.0, 0.0]),
    ("+z", "+Z", [0.0, 0.0, 1.0]),
    ("-z", "-Z", [0.0, 0.0, -1.0]),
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
    pub front: f64,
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
        [r[0], r[1], w, h]
    }

    pub fn moving_camera(&mut self, posed: Option<&Map<String, Value>>) -> Result<(), Refused> {
        let resting = self.resting.take().unwrap_or_else(|| self.rig.clone());
        let read = self.shot_camera(posed);
        self.resting = Some(resting);
        read
    }

    fn marked_pose(&self) -> Pose {
        let resting = self.resting.as_ref().filter(|_| !self.moved());
        self.spec.pose(resting.unwrap_or(&self.rig), &self.offsets)
    }

    pub fn markers(&self) -> Vec<Marker> {
        if !self.axes_shown() {
            return Vec::new();
        }
        let (right, up, forward) = self.marked_pose().basis();
        let r = self.drawn();
        let centre = [r[0] + CORNER, r[1] + r[3] - CORNER];
        let focus = self.focus.as_ref().map(|(id, _)| id.as_str());
        let mut markers: Vec<Marker> = MARKERS
            .iter()
            .map(|(axis, label, a)| {
                let id = format!("{AXES}/{axis}");
                Marker {
                    focused: focus == Some(id.as_str()),
                    id,
                    axis,
                    name: format!("View from {label}"),
                    pos: [
                        centre[0] + REACH * dot(*a, right),
                        centre[1] - REACH * dot(*a, up),
                    ],
                    front: -dot(*a, forward),
                }
            })
            .collect();
        markers.sort_by(|a, b| a.front.total_cmp(&b.front));
        markers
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
