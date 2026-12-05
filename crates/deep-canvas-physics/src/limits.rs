use std::collections::BTreeSet;

use deep_canvas::ops;
use serde_json::{json, Value};

use crate::backend::{product, rotate, JointState};
use crate::doc::{Joint, JointKind, World};

pub const LIMIT_START: &str = "physics.limit_start";

pub const DEGREES: f64 = 0.01;
pub const METRES: f64 = 0.00001;

#[derive(Clone, Debug, PartialEq)]
pub struct Past {
    pub joint: String,
    pub hinge: bool,
    pub coordinate: f64,
    pub limit: f64,
    pub bound: &'static str,
    pub patch: Result<Vec<Value>, String>,
}

impl Past {
    pub fn unit(&self) -> &'static str {
        if self.hinge {
            "°"
        } else {
            " m"
        }
    }

    pub fn by(&self) -> f64 {
        self.limit - self.coordinate
    }

    pub fn what(&self) -> String {
        let (j, c, l, b, u) = (
            &self.joint,
            self.coordinate,
            self.limit,
            self.bound,
            self.unit(),
        );
        let past = if self.hinge {
            format!("{:.4}°", self.by().abs())
        } else {
            format!("{:.4} mm", self.by().abs() * 1000.0)
        };
        format!("joint {j} is written at {c:.4}{u}, {past} outside its limits, past its {b} of {l}{u}, so the solver moves it in before anything else happens")
    }

    pub fn fix(&self) -> Value {
        match &self.patch {
            Ok(ops) => json!(ops),
            Err(why) => {
                let (j, u) = (&self.joint, self.unit());
                json!(format!("Write joint {j}'s second body at its {} of {}{u} by hand: no patch is given, since {why}", self.bound, self.limit))
            }
        }
    }
}

pub fn outside(j: &Joint, coordinate: f64) -> Option<(f64, f64, &'static str)> {
    let [lo, hi] = j.limits?;
    let (tolerance, wraps) = match j.kind {
        JointKind::Hinge => (
            DEGREES,
            [coordinate - 360.0, coordinate, coordinate + 360.0],
        ),
        JointKind::Slider => (METRES, [coordinate; 3]),
        _ => return None,
    };
    if wraps
        .iter()
        .any(|x| *x >= lo - tolerance && *x <= hi + tolerance)
    {
        return None;
    }
    wraps
        .iter()
        .flat_map(|x| [(*x, lo, "min"), (*x, hi, "max")])
        .min_by(|a, b| (a.1 - a.0).abs().total_cmp(&(b.1 - b.0).abs()))
}

pub fn past(w: &World, joints: &[JointState]) -> Vec<Past> {
    let coordinate = |id: &str| joints.iter().find(|s| s.id == id)?.coordinate;
    let found = w.joints.iter().filter_map(|(id, j)| {
        let (coordinate, limit, bound) = outside(j, coordinate(id)?)?;
        Some(Past {
            joint: id.clone(),
            hinge: j.kind == JointKind::Hinge,
            coordinate,
            limit,
            bound,
            patch: patch(w, id, j, limit - coordinate),
        })
    });
    found.collect()
}

pub fn issues(found: &[Past]) -> Vec<Value> {
    found
        .iter()
        .map(|p| {
            json!({"check": LIMIT_START, "code": LIMIT_START, "severity": "warning", "ids": [p.joint],
                   "path": format!("joints/{}/limits", p.joint), "measured": p.coordinate,
                   "limit": p.limit, "t": Value::Null, "what": p.what(), "fix": p.fix()})
        })
        .collect()
}

fn held(w: &World, id: &str, j: &Joint) -> Result<BTreeSet<String>, String> {
    let Some(first) = j.b.body.clone() else {
        return Err("its second end is the world".into());
    };
    let mut moved = BTreeSet::from([first]);
    loop {
        let below = w.joints.values().filter_map(|k| {
            k.a.body.as_ref().filter(|a| moved.contains(*a))?;
            k.b.body.clone().filter(|b| !moved.contains(b))
        });
        let below: Vec<String> = below.collect();
        if below.is_empty() {
            break;
        }
        moved.extend(below);
    }
    let within = |e: &Option<String>| e.as_ref().is_some_and(|b| moved.contains(b));
    if let Some(other) = w
        .joints
        .iter()
        .find(|(k, x)| *k != id && within(&x.a.body) != within(&x.b.body))
    {
        return Err(format!(
            "joint {} closes a loop through the bodies it would move",
            other.0
        ));
    }
    if within(&j.a.body) {
        return Err(format!("joint {id}'s own first body is held below it"));
    }
    if let Some((b, x)) = moved
        .iter()
        .find_map(|b| Some((b, w.bodies.get(b)?.follow.as_ref()?)))
    {
        return Err(format!("a channel places body {b}, by {x}"));
    }
    Ok(moved)
}

fn patch(w: &World, id: &str, j: &Joint, by: f64) -> Result<Vec<Value>, String> {
    let moved = held(w, id, j)?;
    let (pos_a, rot_a) = match j.a.body.as_ref().and_then(|a| w.bodies.get(a)) {
        Some(a) => (a.pose.pos, crate::nav::turn(&a.pose.rot)),
        None => ([0.0; 3], [0.0, 0.0, 0.0, 1.0]),
    };
    let add = |p: [f64; 3], q: [f64; 3]| [p[0] + q[0], p[1] + q[1], p[2] + q[2]];
    let pivot = add(pos_a, rotate(rot_a, j.a.point));
    let axis = rotate(rot_a, j.a.axis);
    let length = ops::sqrt(axis.iter().map(|x| x * x).sum());
    let axis = axis.map(|x| x / length);
    let half = ops::rad(by) / 2.0;
    let (turn, slide) = match j.kind {
        JointKind::Hinge => (
            [
                axis[0] * ops::sin(half),
                axis[1] * ops::sin(half),
                axis[2] * ops::sin(half),
                ops::cos(half),
            ],
            [0.0; 3],
        ),
        _ => ([0.0, 0.0, 0.0, 1.0], axis.map(|x| x * by)),
    };
    let ops = moved.iter().filter_map(|b| {
        let pose = &w.bodies.get(b)?.pose;
        let from = [0, 1, 2].map(|i| pose.pos[i] - pivot[i]);
        let pos = add(add(pivot, rotate(turn, from)), slide);
        let rot = product(turn, crate::nav::turn(&pose.rot));
        let value = if w.dimensions == 2 {
            json!({"pos": [pos[0], pos[1]], "rot": ops::deg(2.0 * ops::atan2(rot[2], rot[3]))})
        } else {
            json!({"pos": pos, "rot": rot})
        };
        Some(json!({"op": "set", "path": format!("bodies/{b}/pose"), "value": value}))
    });
    Ok(ops.collect())
}
