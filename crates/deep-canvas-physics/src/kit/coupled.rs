use serde_json::{json, Value};

use super::fixtures::{dynamic, fixture, material, world, G};
use super::{body_of, reading, Fixture, Measure, Reading, Tolerance, Trace};
use crate::backend::{rotate, State};
use crate::doc::{Joint, JointKind, World};
use deep_canvas::ops;

const PULLEY_HEIGHT_M: f64 = 2.0;
const HANG_M: f64 = 1.0;
const HALF_APART_M: f64 = 0.25;
const LIGHT_KG: f64 = 1.0;
const MOTOR_NM: f64 = 1.0;
const PAST_REACH_DEG_S: f64 = 1e7;
const GEAR_RATIO: f64 = -0.5;
const RACK_M_PER_RAD: f64 = 0.2;
const BLOCK_KG: f64 = 1.0;
const DISC_HALF_HEIGHT_M: f64 = 0.02;
const MISSES_M: f64 = 1e-4;
const WITHIN: Tolerance = Tolerance::Relative(0.001);

struct Disc {
    kg: f64,
    radius: f64,
    at: [f64; 3],
}

const DRIVER: Disc = Disc {
    kg: 2.0,
    radius: 0.2,
    at: [-0.6, 2.0, 0.0],
};
const DRIVEN: Disc = Disc {
    kg: 4.0,
    radius: 0.4,
    at: [0.6, 2.0, 0.0],
};

impl Disc {
    fn inertia(&self) -> f64 {
        0.5 * self.kg * self.radius * self.radius
    }

    fn shape(&self) -> Value {
        json!({"kind": "cylinder", "half_height": DISC_HALF_HEIGHT_M, "radius": self.radius})
    }

    fn body(&self, shape: &str) -> Value {
        dynamic(shape, "m", self.at, json!({"mass": self.kg}))
    }
}

fn from_world(kind: &str, body: &str, at: [f64; 3], axis: [f64; 3]) -> Value {
    json!({"kind": kind, "a": "world", "b": body, "articulated": true,
           "frame_a": {"anchor": at, "axis": axis}, "frame_b": {"anchor": [0, 0, 0], "axis": axis}})
}

fn turned(disc: &Disc, body: &str) -> Value {
    let mut hinge = from_world("hinge", body, disc.at, [0.0, 1.0, 0.0]);
    hinge["motor"] =
        json!({"mode": "velocity", "target": PAST_REACH_DEG_S, "max_torque": MOTOR_NM, "hz": 10});
    hinge
}

fn coupled(
    name: String,
    steps: u64,
    (joint, coordinate): (&'static str, &'static str),
    answer: f64,
    parts: Value,
) -> Fixture {
    let mut w = world(parts);
    w["contact_materials"] = json!({"m": material(0.0, 0.0)});
    w["checkpoint"] = json!({"every": 16});
    let measure = Measure::Coupled { joint, coordinate };
    let mut f = fixture(name, w, steps, measure, answer, WITHIN);
    f.caps = vec!["articulations"];
    f
}

fn pulley(heavy_kg: f64, steps: u64) -> Fixture {
    let weight = |x: f64, kg: f64| {
        let at = [x, PULLEY_HEIGHT_M - HANG_M, 0.0];
        dynamic("weight", "m", at, json!({"mass": kg}))
    };
    let string = |x: f64, body: &str| {
        from_world("slider", body, [x, PULLEY_HEIGHT_M, 0.0], [0.0, -1.0, 0.0])
    };
    coupled(
        format!("coupled/pulley_{heavy_kg}_1"),
        steps,
        ("pulley", "heavy"),
        (heavy_kg - LIGHT_KG) * G / (heavy_kg + LIGHT_KG),
        json!({"shapes": {"weight": {"kind": "sphere", "radius": 0.05}},
               "bodies": {"heavy": weight(-HALF_APART_M, heavy_kg), "light": weight(HALF_APART_M, LIGHT_KG)},
               "joints": {"heavy": string(-HALF_APART_M, "heavy"), "light": string(HALF_APART_M, "light"),
                          "pulley": {"kind": "pulley", "of": ["heavy", "light"], "ratio": 1}}}),
    )
}

fn gear_pair() -> Fixture {
    let carried = DRIVER.inertia() + GEAR_RATIO * GEAR_RATIO * DRIVEN.inertia();
    coupled(
        "coupled/gear_pair_2_1".into(),
        60,
        ("gear", "driven"),
        GEAR_RATIO * MOTOR_NM / carried,
        json!({"shapes": {"driver": DRIVER.shape(), "driven": DRIVEN.shape()},
               "bodies": {"driver": DRIVER.body("driver"), "driven": DRIVEN.body("driven")},
               "joints": {"driver": turned(&DRIVER, "driver"),
                          "driven": from_world("hinge", "driven", DRIVEN.at, [0.0, 1.0, 0.0]),
                          "gear": {"kind": "gear", "of": ["driver", "driven"], "ratio": GEAR_RATIO}}}),
    )
}

fn rack_pinion() -> Fixture {
    let at = [0.6, 2.0, 0.0];
    let carried = DRIVER.inertia() + RACK_M_PER_RAD * RACK_M_PER_RAD * BLOCK_KG;
    coupled(
        "coupled/rack_pinion".into(),
        60,
        ("rack", "block"),
        RACK_M_PER_RAD * MOTOR_NM / carried,
        json!({"shapes": {"pinion": DRIVER.shape(), "block": {"kind": "box", "half": [0.1, 0.05, 0.05]}},
               "bodies": {"pinion": DRIVER.body("pinion"),
                          "block": dynamic("block", "m", at, json!({"mass": BLOCK_KG}))},
               "joints": {"pinion": turned(&DRIVER, "pinion"),
                          "block": from_world("slider", "block", at, [1.0, 0.0, 0.0]),
                          "rack": {"kind": "rack", "of": ["pinion", "block"], "ratio": RACK_M_PER_RAD}}}),
    )
}

pub fn all() -> Vec<Fixture> {
    vec![
        pulley(2.0, 60),
        pulley(5.0, 60),
        pulley(20.0, 48),
        gear_pair(),
        rack_pinion(),
    ]
}

fn coordinate(s: &State, j: &Joint) -> Option<f64> {
    let b = body_of(s, j.b.body.as_deref()?)?;
    let along = |v: [f64; 3]| (0..3).map(|i| v[i] * j.a.axis[i]).sum::<f64>();
    if j.kind == JointKind::Hinge {
        return Some(2.0 * ops::atan2(along([b.rot[0], b.rot[1], b.rot[2]]), b.rot[3]));
    }
    let held = rotate(b.rot, j.b.point);
    Some(along([0, 1, 2].map(|i| b.pos[i] + held[i] - j.a.point[i])))
}

fn parabola(samples: &[f64], rate: f64) -> Option<f64> {
    let n = samples.len() as f64;
    let mid = (n - 1.0) / 2.0;
    let spread = (n * n - 1.0) / 12.0;
    let (mut bend, mut size) = (0.0, 0.0);
    for (k, x) in samples.iter().enumerate() {
        let curve = (k as f64 - mid) * (k as f64 - mid) - spread;
        bend += curve * x;
        size += curve * curve;
    }
    (size > 0.0).then(|| 2.0 * bend / size * rate * rate)
}

pub(super) fn accelerates(w: &World, t: &Trace, joint: &str, read: &str) -> Reading {
    let j = &w.joints[joint];
    let series = |id: &str| -> Vec<f64> {
        let of = &w.joints[id];
        t.states.iter().filter_map(|s| coordinate(s, of)).collect()
    };
    let (first, second) = (series(&j.coupling.of[0]), series(&j.coupling.of[1]));
    let ratio = j.coupling.ratio;
    let pairs = first.iter().zip(&second);
    let held: Vec<f64> = match j.kind {
        JointKind::Pulley => pairs.map(|(a, b)| a + ratio * b).collect(),
        _ => pairs.map(|(a, b)| b - ratio * a).collect(),
    };
    let off = |x: f64| (x - held[0]).abs();
    let worst = held.iter().copied().enumerate();
    let worst = worst.max_by(|a, b| off(a.1).total_cmp(&off(b.1)));
    let mut r = reading(parabola(&series(read), t.rate), json!({"joint": joint}));
    if let Some((k, x)) = worst.filter(|(_, x)| off(*x).is_nan() || off(*x) > MISSES_M) {
        let unit = if w.joints[&j.coupling.of[1]].kind == JointKind::Hinge {
            "mrad"
        } else {
            "mm"
        };
        r.broke = Some(format!(
            "{} {joint} is {:.3} {unit} off its start at step {k}, more than the {} {unit} it may miss",
            j.kind.name(),
            off(x) * 1e3,
            MISSES_M * 1e3
        ));
    }
    r
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::caps::RAPIER3D;
    use crate::check::check;
    use crate::roles::TABLE;

    #[test]
    fn a_dynamic_coupling_refuses_by_name_each_field_it_cannot_hold_and_an_output_that_reads_it() {
        let shipped = gear_pair().world;
        assert!(check(&shipped, &RAPIER3D, &TABLE).is_ok());
        let written = [
            ("limits", json!({"min": 0, "max": 1})),
            ("spring", json!({"hz": 5, "damping_ratio": 1})),
            (
                "motor",
                json!({"mode": "velocity", "target": 1, "max_torque": 1, "hz": 10}),
            ),
            ("breaks_at", json!({"force": 1})),
            ("active", json!(false)),
        ];
        let paths = |w: &Value| -> Vec<String> {
            let refused = check(w, &RAPIER3D, &TABLE).err().unwrap_or_default();
            refused.into_iter().map(|r| r.path).collect()
        };
        for (field, value) in written {
            let mut w = shipped.clone();
            w["joints"]["gear"][field] = value;
            assert_eq!(paths(&w), [format!("joints/gear/{field}")]);
        }
        let mut w = shipped.clone();
        w["outputs"] = json!({"push": {"from": "gear", "read": "joint_force"}});
        assert_eq!(paths(&w), ["outputs/push/from"]);
    }
}
