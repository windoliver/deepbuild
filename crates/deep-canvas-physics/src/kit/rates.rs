use std::collections::BTreeSet;

use serde_json::{json, Value};

use super::fixtures::{G, HZ};
use super::walks::{self, Rule};
use super::{counts_excluded, one, Fixture, Measure, Planted, Report, Tolerance};
use crate::backend::Backend;
use crate::caps::Caps;
use deep_canvas::ops;

pub const RATES: [f64; 4] = [60.0, 120.0, 240.0, 480.0];
const FALL_WITHIN: f64 = 2e-5;
pub const RATE_MISS: &str = "physics.rate_out_of_tolerance";

fn fall(rate: f64) -> f64 {
    let n = 4.0 * rate;
    let h = 1.0 / n;
    0.5 * G * h * h * n * (n + 1.0)
}

pub fn ccd_bounce() -> Fixture {
    let mut f = super::all()
        .into_iter()
        .find(|f| f.name == "bounce_min")
        .expect("the kit holds bounce_min");
    f.name = "ccd/bounce_min".into();
    f.world["bodies"]["ball"]["ccd"] = json!(true);
    f.caps = vec!["ccd"];
    f
}

fn all() -> Vec<Fixture> {
    let mut out = super::all();
    out.push(ccd_bounce());
    out
}

fn at(f: &Fixture, rate: f64) -> Result<Fixture, String> {
    let own = f.world["step_rate"].as_f64().unwrap_or(HZ);
    if own != HZ {
        return if own == rate {
            Ok(f.clone())
        } else {
            Err(format!(
                "{} fixes its own rate, {own} Hz, so it isn't run at {rate} Hz",
                f.name
            ))
        };
    }
    let s = rate / HZ;
    let k = |n: usize| (n as f64 * s).ceil() as usize;
    let down = |n: usize| (n as f64 * s).floor() as usize;
    let mut g = f.clone();
    g.world["step_rate"] = json!(rate);
    let most = 16;
    let held = rate * f64::from(most) / 4.0;
    let mut need = 0;
    let soft = g.world.get_mut("soft").and_then(Value::as_object_mut);
    for (_, b) in soft.into_iter().flatten() {
        for part in ["stretch", "shear", "bend"] {
            if let Some(hz) = b.get(part).and_then(|p| p["hz"].as_f64()) {
                b[part]["hz"] = json!(hz.min(held));
                need = need.max((4.0 * hz.min(held) / rate).ceil() as u32);
            }
        }
    }
    if g.world["substeps"]
        .as_u64()
        .is_some_and(|n| n < u64::from(need))
    {
        g.world["substeps"] = json!(need);
    }
    g.steps = k(f.steps as usize) as u64;
    g.track = Value::Array(
        f.track
            .as_array()
            .into_iter()
            .flatten()
            .flat_map(|e| moved(e, s))
            .collect(),
    );
    for (_, _, steps) in g.ramps.iter_mut().chain(g.lifts.iter_mut()) {
        *steps = k(*steps as usize) as u64;
    }
    match &mut g.measure {
        Measure::Travel { step, .. }
        | Measure::Spin { step, .. }
        | Measure::Read { step, .. }
        | Measure::Sag { step, .. }
        | Measure::Stop { step, .. }
        | Measure::Speed { step, .. }
        | Measure::Circle { step, .. }
        | Measure::Carried { step, .. }
        | Measure::Sink { step, .. }
        | Measure::Rotated(super::ragdolls::Rotated { step, .. })
        | Measure::Along { step, .. }
        | Measure::Apart { step, .. }
        | Measure::Dip { step, .. }
        | Measure::Height { step, .. }
        | Measure::Enclosed { step, .. } => *step = k(*step),
        Measure::Load { from, to, .. }
        | Measure::Force { from, to, .. }
        | Measure::Parked { from, to, .. } => (*from, *to) = (down(*from), k(*to)),
        Measure::Angle { from, .. } | Measure::Held { from, .. } => *from = down(*from),
        Measure::Kept { asleep, .. } => *asleep = k(*asleep),
        Measure::Tyres(m) => m.rescale(&k),
        Measure::Bikes(m) => m.rescale(&k),
        Measure::Cell { enter, exit, .. } => {
            let first = |n: f64| ((n - 1.0) * s).floor() + 1.0;
            let at = |n: f64| {
                if f.tolerance == Tolerance::Steps(0.0) {
                    first(n)
                } else {
                    (n * s).ceil()
                }
            };
            (*enter, *exit) = (at(*enter), at(*exit));
            g.answer = *enter;
        }
        Measure::SleepSteps { .. } => g.answer = f.answer * s,
        Measure::Walks(cases) => {
            for c in cases {
                match &mut c.rule {
                    Rule::Climbs { by, .. } => *by = k(*by),
                    Rule::Peaks { rise, .. } => *rise = walks::jump_peak(G, 1.0, rate),
                    Rule::Behind { from, .. } => *from = down(*from),
                    Rule::Flies { from, up, rise, .. } => {
                        *from = down(*from);
                        *rise = walks::flight_peak(ops::sqrt(2.0 * G) + *up, G, rate);
                    }
                    _ => {}
                }
            }
        }
        _ => {}
    }
    if f.name == "free_fall" {
        (g.answer, g.tolerance) = (fall(rate), Tolerance::M(FALL_WITHIN));
    }
    Ok(g)
}

fn moved(e: &Value, s: f64) -> Vec<Value> {
    let step = e["step"].as_u64().unwrap_or(0) as f64;
    if e["kind"] != "poke" {
        let mut e = e.clone();
        e["step"] = json!((step * s).floor() as u64);
        return vec![e];
    }
    if s < 1.0 {
        let mut e = e.clone();
        e["step"] = json!((step * s).floor() as u64);
        return vec![e];
    }
    let n = s as u64;
    (0..n)
        .map(|i| {
            let mut e = e.clone();
            e["step"] = json!(step as u64 * n + i);
            if let Some(v) = e["data"]["impulse"].as_array_mut() {
                for x in v.iter_mut() {
                    *x = json!(x.as_f64().unwrap_or(0.0) / s);
                }
            }
            e
        })
        .collect()
}

pub fn run(
    new: &dyn Fn() -> Box<dyn Backend>,
    fixtures: &[Fixture],
    rates: &[f64],
    planted: Planted,
) -> Report {
    let mut report = super::admit(new, fixtures, planted);
    if !report.refused.is_empty() {
        return report;
    }
    let probe = new();
    let claims = probe.caps().claims;
    for f in fixtures {
        for &rate in rates {
            let mut row = match at(f, rate) {
                Ok(g) => {
                    let mut row = one(
                        new,
                        &planted_at(f, g, rate, planted),
                        &report.backend,
                        claims,
                        planted,
                    );
                    row["what"] = json!(format!(
                        "at {rate} Hz, {}",
                        row["what"].as_str().unwrap_or_default()
                    ));
                    row
                }
                Err(why) => {
                    json!({"backend": report.backend, "fixture": f.name, "result": "left_out", "what": why,
                                   "measured": Value::Null})
                }
            };
            row["rate"] = json!(rate);
            if counts_excluded(f, &row, claims) && !report.miscounted.contains(&f.name) {
                report.miscounted.push(f.name.clone());
            }
            report.results.push(row);
        }
    }
    report
}

fn planted_at(f: &Fixture, mut g: Fixture, rate: f64, planted: Planted) -> Fixture {
    match planted {
        Planted::EveryRateAt120 if f.world["step_rate"] == json!(HZ) => {
            (g.world, g.steps, g.track, g.measure) =
                (f.world.clone(), f.steps, f.track.clone(), f.measure.clone());
            (g.ramps, g.lifts) = (f.ramps.clone(), f.lifts.clone());
        }
        Planted::KeepsFreeFallAnswer if f.name == "free_fall" && rate == 60.0 => {
            g.answer = fall(HZ)
        }
        _ => {}
    }
    g
}

fn tags(doc: &Value) -> BTreeSet<String> {
    let mut out = BTreeSet::new();
    let each = |k: &str| doc[k].as_object().into_iter().flatten().map(|(_, v)| v);
    let rule = doc["combine"]["restitution"].as_str().unwrap_or("default");
    for m in each("contact_materials") {
        if m["restitution"].as_f64().is_some_and(|e| e > 0.0) {
            out.insert(format!("restitution:{rule}"));
        }
        for k in ["friction_static", "tangent_speed"] {
            if m.get(k).is_some() {
                out.insert(k.to_string());
            }
        }
    }
    for b in each("bodies") {
        out.insert(format!("body:{}", b["kind"].as_str().unwrap_or_default()));
        if b["ccd"] == true {
            out.insert("ccd".into());
        }
        let wheels = b["vehicle"]["wheels"].as_object();
        if wheels.is_some_and(|w| w.values().any(|w| w.get("tyre").is_some())) {
            out.insert("tyre".into());
        }
        if b["vehicle"].get("balance").is_some() {
            out.insert("balance".into());
        }
        let spin = &b["velocity"]["angular"];
        if spin
            .as_array()
            .into_iter()
            .flatten()
            .any(|x| x.as_f64().is_some_and(|x| x != 0.0))
        {
            out.insert("spinning".into());
        }
        if b["shapes"]
            .as_array()
            .into_iter()
            .flatten()
            .any(|u| u["sensor"] == true)
        {
            out.insert("sensor".into());
        }
    }
    for (key, field) in [("joints", "kind"), ("soft", "shape"), ("forces", "kind")] {
        for v in each(key) {
            let kind = format!("{key}:{}", v[field].as_str().unwrap_or_default());
            if v.get("motor").is_some() {
                out.insert(format!("{kind}:motor"));
            }
            out.insert(kind);
        }
    }
    out
}

pub fn warnings(doc: &Value, caps: &Caps) -> Vec<Value> {
    let Some(rate) = doc["step_rate"].as_f64() else {
        return Vec::new();
    };
    let misses: Vec<_> = caps
        .rate_misses
        .iter()
        .filter(|(_, r, _)| f64::from(*r) == rate)
        .collect();
    if misses.is_empty() {
        return Vec::new();
    }
    let (held, used) = (all(), tags(doc));
    misses
        .into_iter()
        .filter(|(name, _, _)| held.iter().any(|f| f.name == *name && tags(&f.world).is_subset(&used)))
        .map(|(name, _, miss)| {
            let what = format!("the world steps at {rate} Hz, where {}'s {name} reads {miss}, outside the behavior kit's tolerance (caps' declared list)", caps.backend);
            json!({"check": "document.validate", "code": RATE_MISS, "severity": "warning", "ids": [name],
                   "path": "step_rate", "actual": rate, "t": Value::Null, "what": what,
                   "fix": crate::check::fix(RATE_MISS)})
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::caps::RAPIER3D;

    fn boxed(angular: [f64; 3]) -> Value {
        json!({"step_rate": 480, "contact_materials": {"m": {"friction": 0.5, "restitution": 0}},
               "bodies": {"floor": {"kind": "static"},
                          "box": {"kind": "dynamic", "velocity": {"angular": angular}}}})
    }

    fn named(doc: &Value) -> Vec<String> {
        warnings(doc, &RAPIER3D)
            .iter()
            .map(|w| w["ids"][0].as_str().unwrap_or_default().to_string())
            .collect()
    }

    #[test]
    fn a_480_hz_world_of_resting_boxes_reads_no_spin_warning() {
        assert!(!named(&boxed([0.0; 3])).contains(&"spin_long_axis".to_string()));
    }

    fn car(wheel: Value) -> Value {
        json!({"step_rate": 240, "bodies": {"floor": {"kind": "static"},
               "car": {"kind": "vehicle", "vehicle": {"wheels": {"fl": wheel}}}}})
    }

    #[test]
    fn a_240_hz_car_reads_the_tyre_warning_only_with_a_tyre() {
        let warned = |wheel| named(&car(wheel)).contains(&"tyre_four_wheel_lock".to_string());
        assert!(warned(json!({"tyre": {}})));
        assert!(!warned(json!({"grip": 1})));
    }

    #[test]
    fn a_60_hz_vehicle_reads_the_wheel_lift_warning_only_with_balance() {
        let warned = |vehicle| {
            let doc = json!({"step_rate": 60, "bodies": {"floor": {"kind": "static"},
                             "bike": {"kind": "vehicle", "vehicle": vehicle}}});
            named(&doc).contains(&"balance_stoppie".to_string())
        };
        assert!(warned(json!({"wheels": {}, "balance": {}})));
        assert!(!warned(json!({"wheels": {}})));
    }

    #[test]
    fn a_480_hz_world_with_a_spinning_box_reads_the_spin_warning() {
        assert!(named(&boxed([0.0, 0.0, 3.0])).contains(&"spin_long_axis".to_string()));
    }
}
