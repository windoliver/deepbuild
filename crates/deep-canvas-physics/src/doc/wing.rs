use serde_json::{json, Map, Value};

use super::{join, Body, BodyKind, Force, ForceKind, Reader};
use crate::wind::{cross, dot};
use deep_canvas::ops;
use std::collections::{BTreeMap, BTreeSet};

#[derive(Clone, Debug, PartialEq)]
pub struct Wing {
    pub at: [f64; 3],
    pub chord: [f64; 3],
    pub span: [f64; 3],
    pub area: f64,
    pub lift_slope: f64,
    pub stall: f64,
    pub after_stall: f64,
    pub drag_zero: f64,
    pub aspect: f64,
    pub efficiency: f64,
    pub deflect: f64,
    pub deflect_by: Option<String>,
    pub deflect_max: f64,
    pub air: Option<String>,
    pub air_density: f64,
}

pub const FIELDS: [(&str, &str); 14] = [
    ("at", "local point, m"),
    ("chord", "local direction = +Z"),
    ("span", "local direction = +X"),
    ("area", "m²"),
    ("lift_slope", "1/rad = 5"),
    ("stall", "deg = 15"),
    ("after_stall", "0..1 = 0.6"),
    ("drag_zero", "number = 0.02"),
    ("aspect", "number = 6"),
    ("efficiency", "0..1 = 0.8"),
    (
        "deflect",
        "deg = 0, or the ID of the set input that sets it",
    ),
    ("deflect_max", "deg = 25"),
    ("air", "wind force ID | none = none"),
    ("air_density", "kg/m³ = 1.225"),
];

impl Force {
    pub fn wing(&self) -> Option<&Wing> {
        match &self.kind {
            ForceKind::Wing(w) => Some(w),
            _ => None,
        }
    }

    pub fn set_from(&self, field: &str) -> Option<&String> {
        match field {
            "strength" => self.set_by.as_ref(),
            "deflect" => self.wing()?.deflect_by.as_ref(),
            _ => None,
        }
    }

    pub fn past_deflect_max(&self, field: &str, value: f64) -> Option<f64> {
        let most = self.wing().filter(|_| field == "deflect")?.deflect_max;
        (value.abs() > most).then_some(most)
    }

    pub fn set(&mut self, field: &str, value: f64) {
        match (field, &mut self.kind) {
            ("deflect", ForceKind::Wing(w)) => {
                w.deflect = value.clamp(-w.deflect_max, w.deflect_max);
            }
            _ => self.strength = value,
        }
    }
}

pub(super) fn winds(m: &Map<String, Value>) -> BTreeSet<String> {
    let forces = m.get("forces").and_then(Value::as_object);
    let blows = |f: &Value| f["kind"] == "wind" || f["kind"].get("wind").is_some();
    let winds = forces.into_iter().flatten().filter(|(_, f)| blows(f));
    winds.map(|(id, _)| id.clone()).collect()
}

fn unit(v: [f64; 3]) -> Option<[f64; 3]> {
    let size = ops::sqrt(dot(v, v));
    (size > 1e-9 && size.is_finite()).then(|| v.map(|x| x / size))
}

impl Reader {
    fn frame(&mut self, m: &Map<String, Value>, p: &str) -> ([f64; 3], [f64; 3]) {
        let (ahead, side) = ([0.0, 0.0, 1.0], [1.0, 0.0, 0.0]);
        let written = [
            self.vec3(m, "chord", p, ahead),
            self.vec3(m, "span", p, side),
        ];
        for (key, v) in ["chord", "span"].into_iter().zip(written) {
            if unit(v).is_none() {
                let at = join(p, key);
                let what = format!("{at} is {v:?}; a wing's {key} is a direction, not zero");
                self.refuse("out_of_range", at, &json!(v), what);
                return (ahead, side);
            }
        }
        let [chord, span] = written.map(|v| unit(v).expect("a direction"));
        let along = dot(chord, span);
        match unit([0, 1, 2].map(|k| chord[k] - along * span[k])) {
            Some(chord) => (chord, span),
            None => {
                let at = join(p, "span");
                let what = format!(
                    "{at} is {span:?}, along the wing's chord; a wing's span runs across its chord"
                );
                self.refuse("out_of_range", at, &json!(span), what);
                (ahead, side)
            }
        }
    }

    pub(super) fn wing(&mut self, fields: &Value, p: &str) -> ForceKind {
        let m = &self.obj(fields, p, &FIELDS.map(|(key, _)| key));
        for (key, why) in [
            ("at", "where on its body the wing pushes"),
            ("area", "the wing's area, m²"),
        ] {
            if !m.contains_key(key) {
                let at = join(p, key);
                self.refuse(
                    "physics.missing_field",
                    at,
                    &Value::Null,
                    format!("{p} needs {key}: {why}"),
                );
            }
        }
        let (chord, span) = self.frame(m, p);
        let least = f64::MIN_POSITIVE;
        let deflect_max = self.num(m, "deflect_max", p, 25.0, 0.0, 90.0);
        let deflect_by = m.get("deflect").and_then(Value::as_str).map(String::from);
        let deflect = match deflect_by {
            Some(_) => 0.0,
            None => self.num(m, "deflect", p, 0.0, -deflect_max, deflect_max),
        };
        let air = self.text(m, "air", p).filter(|a| a != "none");
        if let Some(name) = air.as_ref().filter(|a| !self.winds.contains(*a)) {
            let what = format!("{name} is not a wind force of this world, whose air a wing reads");
            self.refuse("ref_unresolved", join(p, "air"), &json!(name), what);
        }
        ForceKind::Wing(Wing {
            at: self.vec3(m, "at", p, [0.0; 3]),
            chord,
            span,
            area: self.num(m, "area", p, 1.0, least, f64::MAX),
            lift_slope: self.num(m, "lift_slope", p, 5.0, 0.0, f64::MAX),
            stall: self.num(m, "stall", p, 15.0, least, 80.0),
            after_stall: self.num(m, "after_stall", p, 0.6, 0.0, 1.0),
            drag_zero: self.num(m, "drag_zero", p, 0.02, 0.0, f64::MAX),
            aspect: self.num(m, "aspect", p, 6.0, least, f64::MAX),
            efficiency: self.num(m, "efficiency", p, 0.8, least, 1.0),
            deflect,
            deflect_by,
            deflect_max,
            air,
            air_density: self.num(m, "air_density", p, 1.225, 0.0, f64::MAX),
        })
    }

    pub(super) fn lifted(&mut self, p: &str, on: &[String], bodies: &BTreeMap<String, Body>) {
        let at = join(p, "applies_to");
        if on.len() != 1 {
            let what = format!(
                "{p} is a wing, which lifts one dynamic or vehicle body, and {at} names {}",
                on.len()
            );
            self.refuse("out_of_range", at, &json!(on), what);
            return;
        }
        let is = match bodies[&on[0]].kind {
            BodyKind::Dynamic => return,
            BodyKind::Static => "static",
            BodyKind::Kinematic => "kinematic",
            BodyKind::Character => "a character body, which flies by its own fly",
        };
        let what = format!(
            "{p} is a wing, which lifts one dynamic or vehicle body, and {} is {is}",
            on[0]
        );
        self.refuse("out_of_range", format!("{at}/0"), &json!(on[0]), what);
    }
}
