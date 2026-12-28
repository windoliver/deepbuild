use serde_json::{json, Value};

use super::Scope;
use crate::camera::Offsets;

const SLACK: f64 = 1e-5;

#[derive(Clone, Debug, PartialEq)]
pub struct Clamp {
    pub name: &'static str,
    pub asked: f64,
    pub took: f64,
}

impl Clamp {
    pub fn to_json(&self) -> Value {
        json!({"name": self.name, "asked": self.asked, "took": self.took})
    }
}

fn significant(v: f64) -> f64 {
    if v == 0.0 || !v.is_finite() {
        return if v == 0.0 { 0.0 } else { v };
    }
    format!("{v:.5e}").parse().unwrap_or(v)
}

fn held(name: &'static str, asked: f64, [lo, hi]: [f64; 2], clamps: &mut Vec<Clamp>) -> f64 {
    let slack = SLACK * asked.abs().max(1.0);
    let positive = !matches!(name, "zoom" | "distance") || asked > 0.0;
    if positive && asked >= lo - slack && asked <= hi + slack {
        return asked;
    }
    let took = asked.clamp(lo, hi);
    clamps.push(Clamp { name, asked, took });
    took
}

impl Scope {
    fn view_numbers(&self) -> Vec<f64> {
        let pose = self.pose();
        let numbers = if self.rig.flat {
            vec![pose.target[0], pose.target[1], pose.zoom]
        } else {
            let [x, y, z] = pose.target;
            vec![x, y, z, pose.azimuth, pose.elevation, pose.distance]
        };
        numbers.into_iter().map(significant).collect()
    }

    pub fn view_text(&self) -> String {
        let written: Vec<String> = self.view_numbers().iter().map(|n| format!("{n}")).collect();
        written.join(",")
    }

    pub fn view_json(&self) -> Value {
        match self.view_numbers()[..] {
            [x, y, zoom] => json!({"x": x, "y": y, "zoom": zoom}),
            [x, y, z, yaw, pitch, distance] => {
                json!({"target": [x, y, z], "yaw": yaw, "pitch": pitch, "distance": distance})
            }
            _ => Value::Null,
        }
    }

    pub fn snap_view(&mut self) {
        if !self.moved() {
            return;
        }
        let numbers = self.view_numbers();
        self.put_view(&numbers);
    }

    pub fn read_view(&mut self, doc: &Value, text: &str) -> Option<Vec<Clamp>> {
        let numbers: Vec<f64> = text
            .split(',')
            .map(|n| n.trim().parse::<f64>().ok().filter(|n| n.is_finite()))
            .collect::<Option<_>>()?;
        if numbers.len() != if self.rig.flat { 3 } else { 6 } {
            return None;
        }
        let user = self.spec.user;
        let start = self.spec.target;
        let range = self.pan_range(doc);
        let axis = |k: usize| match range {
            Some(r) => [r[k][0].min(start[k]), r[k][1].max(start[k])],
            None => [f64::MIN, f64::MAX],
        };
        let mut clamps = Vec::new();
        let mut taken = numbers.clone();
        if self.rig.flat {
            taken[0] = held("x", numbers[0], axis(0), &mut clamps);
            taken[1] = held("y", numbers[1], axis(1), &mut clamps);
            taken[2] = held("zoom", numbers[2], user.zoom, &mut clamps);
        } else {
            for k in 0..3 {
                taken[k] = held("target", numbers[k], axis(k), &mut clamps);
            }
            if user.yaw[1] - user.yaw[0] < 360.0 {
                let yaw = user.yaw.map(|a| self.rig.azimuth + a);
                taken[3] = held("yaw", numbers[3], yaw, &mut clamps);
            }
            taken[4] = held("pitch", numbers[4], user.pitch, &mut clamps);
            let reach = [
                self.rig.distance / user.zoom[1],
                self.rig.distance / user.zoom[0],
            ];
            taken[5] = held("distance", numbers[5], reach, &mut clamps);
        }
        self.put_view(&taken);
        Some(clamps)
    }

    fn put_view(&mut self, numbers: &[f64]) {
        let target = self.spec.target;
        self.still();
        self.offsets = match *numbers {
            [x, y, zoom] => Offsets {
                zoom,
                pan: [x - target[0], y - target[1], self.offsets.pan[2]],
                ..Offsets::default()
            },
            [x, y, z, yaw, pitch, distance] => Offsets {
                azimuth: yaw - self.rig.azimuth,
                elevation: pitch - self.rig.elevation,
                zoom: self.rig.distance / distance,
                pan: [x - target[0], y - target[1], z - target[2]],
                ..Offsets::default()
            },
            _ => return,
        };
        self.nav_still();
    }
}
