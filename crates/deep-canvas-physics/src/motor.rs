use std::collections::BTreeMap;

use crate::backend::{rotate, Backend, BodyState, Input, State, Targets, VehicleState};
use crate::doc::{End, Joint, JointKind, Line, Refusal, World};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Falls {
    #[default]
    WithSpeed,
    HeldAtStall,
    NeverPastStall,
}

pub fn cap(line: Line, speed: f64, falls: Falls) -> f64 {
    let along = (line.stall * (1.0 - speed / line.free_speed)).max(0.0);
    match falls {
        Falls::WithSpeed => along,
        Falls::HeldAtStall => line.stall,
        Falls::NeverPastStall => along.min(line.stall),
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Motors {
    falls: Falls,
    lined: bool,
    cars: bool,
}

impl Motors {
    pub fn of(w: &World, falls: Falls) -> Self {
        let cars = w.bodies.values().any(|x| x.vehicle.is_some());
        Self {
            falls,
            lined: lined(w),
            cars,
        }
    }
}

pub fn lined(w: &World) -> bool {
    w.joints
        .values()
        .any(|j| j.motor.as_ref().is_some_and(|m| m.line.is_some()))
}

pub fn step(
    b: &mut (impl Backend + ?Sized),
    w: &World,
    m: Motors,
    inputs: &[Input],
    targets: &Targets,
) -> Result<(), Box<Refusal>> {
    if !m.lined && !m.cars {
        return b.step(inputs, targets);
    }
    let held = if m.cars {
        held(&b.vehicles(), inputs)
    } else {
        Vec::new()
    };
    if !m.lined && held.is_empty() {
        return b.step(inputs, targets);
    }
    let falls = m.falls;
    let mut t = targets.clone();
    let s = b.read();
    aim(w, &s, falls, &mut t);
    for (id, line) in held {
        let Some(x) = s.bodies.iter().find(|x| x.id == id) else {
            continue;
        };
        let speed = dot(x.linear, rotate(x.rot, [0.0, 0.0, 1.0]));
        t.drives.insert(id, cap(line, speed, falls));
    }
    b.step(inputs, &t)
}

fn held(cars: &[VehicleState], inputs: &[Input]) -> Vec<(String, Line)> {
    let mut held: BTreeMap<String, Option<Line>> = cars
        .iter()
        .map(|c| {
            let line = c.free_speed.map(|free_speed| Line {
                stall: c.drive,
                free_speed,
            });
            (c.id.clone(), line)
        })
        .collect();
    for i in inputs.iter().filter(|i| i.kind == "drive") {
        let at = |k: &str| i.data.get(k).and_then(serde_json::Value::as_f64);
        let line = at("stall")
            .zip(at("free_speed"))
            .map(|(stall, free_speed)| Line { stall, free_speed });
        held.insert(i.target.clone(), line);
    }
    held.into_iter()
        .filter_map(|(id, line)| Some((id, line?)))
        .collect()
}

pub fn aim(w: &World, s: &State, falls: Falls, t: &mut Targets) {
    for (id, j) in &w.joints {
        let Some(m) = j.motor.as_ref() else { continue };
        let Some(line) = m.line else { continue };
        let target = t.motors.get(id).copied().unwrap_or(m.target);
        let toward = if target < 0.0 { -1.0 } else { 1.0 };
        t.caps
            .insert(id.clone(), cap(line, toward * speed(j, s), falls));
    }
}

fn speed(j: &Joint, s: &State) -> f64 {
    let body = |e: &End| {
        e.body
            .as_ref()
            .and_then(|b| s.bodies.iter().find(|x| &x.id == b))
    };
    let (a, b) = (body(&j.a), body(&j.b));
    let axis = a.map_or(j.a.axis, |x| rotate(x.rot, j.a.axis));
    let length = deep_canvas::ops::sqrt(dot(axis, axis));
    if length == 0.0 {
        return 0.0;
    }
    let of = |x: Option<&BodyState>| {
        x.map_or([0.0; 3], |x| match j.kind {
            JointKind::Hinge => x.angular,
            _ => x.linear,
        })
    };
    let (va, vb) = (of(a), of(b));
    dot([vb[0] - va[0], vb[1] - va[1], vb[2] - va[2]], axis) / length
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
