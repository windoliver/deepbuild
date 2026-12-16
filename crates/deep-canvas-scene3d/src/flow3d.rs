use std::collections::BTreeSet;
use std::sync::Arc;

use deep_canvas::camera::FLICKS_PER_SECOND;
use deep_canvas::refs::{kind as names, Decl, Holds};
use deep_canvas::registry::Registrar;
use deep_canvas::schedule::core_ops::{Datum, Edit, Edits};
use deep_canvas::schedule::{OpError, Val, View};
use deep_canvas_motion::array::Read;
use deep_canvas_motion::doc::DriverInput;
use deep_canvas_motion::eval::Validity;
use deep_canvas_motion::program::Program;
use serde_json::{json, Map, Value};

use crate::curve::Sampled;
use crate::geom::{add, cross, length, scale, sub, unit, Mesh, V3};
use crate::spec::{p, Spec as KindSpec};

pub const KIND: &str = "mesh.ribbon@1";

const ARC: usize = 24;
const STEPS: usize = 48;
const AROUND: usize = 12;
const MAX_DASHES: f64 = 1024.0;
const TINT: [&str; 3] = ["color.r", "color.g", "color.b"];
const VALUE: [&str; 2] = ["params", "value"];

pub(crate) struct Params {
    pub from: String,
    pub to: String,
    pub via: Option<String>,
    pub value: f64,
    pub scale: f64,
    pub round: bool,
    pub dash: Option<(f64, f64)>,
}

impl Params {
    pub(crate) fn read(params: &Value) -> Result<Params, &'static str> {
        let text = |k: &str| params.get(k).and_then(Value::as_str);
        let finite = |k: &str| {
            params
                .get(k)
                .and_then(Value::as_f64)
                .filter(|x| x.is_finite())
        };
        let round = match text("profile").unwrap_or("flat") {
            "flat" => false,
            "round" => true,
            _ => return Err("profile"),
        };
        let dash = match params.get("dash") {
            None | Some(Value::Null) => None,
            Some(Value::String(s)) if s == "none" => None,
            Some(d) => {
                let of = |k: &str| d.get(k).and_then(Value::as_f64).filter(|x| x.is_finite());
                let length = of("length").filter(|l| *l > 0.0).ok_or("dash/length")?;
                Some((length, of("speed").ok_or("dash/speed")?))
            }
        };
        Ok(Params {
            from: text("from").ok_or("from")?.to_string(),
            to: text("to").ok_or("to")?.to_string(),
            via: text("via").filter(|v| *v != "auto").map(str::to_string),
            value: finite("value").ok_or("value")?,
            scale: finite("scale").filter(|s| *s >= 0.0).ok_or("scale")?,
            round,
            dash,
        })
    }
}

pub(crate) fn value_at(program: &Program, derived: &str, t: i64) -> Option<f64> {
    let mut state = program.state();
    program.evaluate_local(t, Validity::Full, &mut state);
    let (_, fields) = program.item_values(&state, derived)?;
    fields
        .into_iter()
        .find(|(path, _)| path == &VALUE)
        .and_then(|(_, d)| match d {
            Datum::Num(x) => Some(x),
            _ => None,
        })
}

fn bound_array(map: &Map<String, Value>, program: &Program, derived: &str) -> Option<Read> {
    let driver = program
        .motion
        .drivers
        .iter()
        .find(|d| d.target.owner == derived && d.target.field == VALUE)?;
    let [(name, DriverInput::Array(var))] = driver.inputs.as_slice() else {
        return None;
    };
    if !driver.vars.is_empty() || driver.text.trim() != name {
        return None;
    }
    Read::of_var(map.get("arrays")?, var)
}

fn carried(map: &Map<String, Value>, program: &Program, derived: &str, value: f64, t: i64) -> f64 {
    let start = program.motion.transport.start;
    if let Some(read) = bound_array(map, program, derived) {
        return read.integral(start, t);
    }
    let keyed = program.scalar_keys(derived, &VALUE);
    if keyed.is_none() && value_at(program, derived, t).is_none() {
        return value * (t - start).max(0) as f64;
    }
    let (num, den) = program.motion.frame_rate;
    let step = (FLICKS_PER_SECOND * i64::from(den) / i64::from(num.max(1))).max(1);
    let at = |t| match &keyed {
        Some(sample) => sample(t),
        None => value_at(program, derived, t).unwrap_or(value),
    };
    let (mut sum, mut a, mut va) = (0.0, start, at(start));
    while a < t {
        let b = (a + step).min(t);
        let vb = at(b);
        sum += (va + vb) / 2.0 * (b - a) as f64;
        (a, va) = (b, vb);
    }
    sum
}

pub(crate) fn travel(
    map: &Map<String, Value>,
    program: &Program,
    derived: &str,
    (value, speed): (f64, f64),
    t: i64,
    reduced: bool,
) -> f64 {
    let transport = program.motion.transport;
    let t = match transport.holds && reduced {
        true => transport.start,
        false => t,
    };
    speed * carried(map, program, derived, value, t) / FLICKS_PER_SECOND as f64
}

pub(crate) fn course(start: V3, end: V3, via: &[V3]) -> Vec<V3> {
    if !via.is_empty() {
        let mut out = vec![start];
        out.extend_from_slice(via);
        out.push(end);
        return out;
    }
    let rise = [0.0, 0.35 * length(sub(end, start)), 0.0];
    let top = add(scale(add(start, end), 0.5), rise);
    (0..=ARC)
        .map(|k| {
            let u = k as f64 / ARC as f64;
            let a = scale(start, (1.0 - u) * (1.0 - u));
            add(add(a, scale(top, 2.0 * u * (1.0 - u))), scale(end, u * u))
        })
        .collect()
}

pub(crate) struct Section {
    pub width: f64,
    pub round: bool,
    pub dash: Option<(f64, f64)>,
    pub colors: [[f64; 3]; 2],
}

pub(crate) fn mesh(course: &[V3], s: &Section) -> Result<Mesh, &'static str> {
    let line = Sampled::bare(course.to_vec(), false);
    let total = line.length();
    let mut cuts: Vec<f64> = (0..=STEPS)
        .map(|k| total * k as f64 / STEPS as f64)
        .collect();
    let mut m = Mesh::default();
    if let Some((len, travel)) = s.dash {
        if total / len > MAX_DASHES {
            return Err("dash/length");
        }
        let mut at = travel.rem_euclid(len);
        while at < total {
            cuts.push(at);
            at += len;
        }
        for name in TINT {
            m.attributes.insert(name.to_string(), Vec::new());
        }
    }
    cuts.sort_by(f64::total_cmp);
    cuts.dedup_by(|a, b| (*a - *b).abs() < 1e-9);
    let frame = |at: f64| {
        let (p, t) = line.at(at);
        let c = cross(t, [0.0, 1.0, 0.0]);
        let side = match length(c) < 1e-9 {
            true => [1.0, 0.0, 0.0],
            false => unit(c),
        };
        (p, side, cross(side, t))
    };
    let half = s.width / 2.0;
    for w in cuts.windows(2) {
        let mid = (w[0] + w[1]) / 2.0;
        let on = s
            .dash
            .is_some_and(|(len, travel)| (mid - travel).rem_euclid(2.0 * len) < len);
        let color = s.colors[usize::from(on)];
        let [(p0, s0, n0), (p1, s1, n1)] = [frame(w[0]), frame(w[1])];
        let face = m.next_face();
        if !s.round {
            let a = tinted(&mut m, sub(p0, scale(n0, half)), s0, color);
            let b = tinted(&mut m, add(p0, scale(n0, half)), s0, color);
            let c = tinted(&mut m, add(p1, scale(n1, half)), s1, color);
            let d = tinted(&mut m, sub(p1, scale(n1, half)), s1, color);
            m.quad(a, b, c, d, face);
            continue;
        }
        let ring = |m: &mut Mesh, p: V3, side: V3, n: V3| -> Vec<u32> {
            (0..AROUND)
                .map(|j| {
                    let a = std::f64::consts::TAU * j as f64 / AROUND as f64;
                    let out = add(
                        scale(side, deep_canvas::ops::cos(a)),
                        scale(n, deep_canvas::ops::sin(a)),
                    );
                    tinted(m, add(p, scale(out, half)), out, color)
                })
                .collect()
        };
        let (r0, r1) = (ring(&mut m, p0, s0, n0), ring(&mut m, p1, s1, n1));
        for j in 0..AROUND {
            let k = (j + 1) % AROUND;
            m.quad(r0[j], r1[j], r1[k], r0[k], face);
        }
    }
    Ok(m)
}

fn tinted(m: &mut Mesh, p: V3, n: V3, color: [f64; 3]) -> u32 {
    let i = m.vertex(p, n);
    for (name, c) in TINT.iter().zip(color) {
        if let Some(v) = m.attributes.get_mut(*name).and_then(|a| a.last_mut()) {
            *v = c;
        }
    }
    i
}

pub(crate) fn spec() -> KindSpec {
    let param =
        |name, ty, unit, default, from, to| p(name, ty, unit, default, "geometry", from, to);
    let boxed = |pos: [i32; 3]| json!({"kind": "mark.box@1", "params": {"size": [0.5, 0.5, 0.5]}, "at": {"pos": pos}});
    KindSpec {
        kind: KIND,
        module: "scene3d",
        params: vec![
            param("from", "ID", "", Value::Null, json!("src"), json!("far"))
                .takes("ID (or ID#anchor)"),
            param("to", "ID", "", Value::Null, json!("dst"), json!("far"))
                .takes("ID (or ID#anchor)"),
            param(
                "via",
                "curve ID | auto",
                "",
                json!("auto"),
                json!("auto"),
                json!("path"),
            ),
            param("value", "number", "", Value::Null, json!(1), json!(2)),
            param("scale", "number", "m", Value::Null, json!(0.1), json!(0.2)),
            param(
                "profile",
                "flat | round",
                "",
                json!("flat"),
                json!("flat"),
                json!("round"),
            ),
            param(
                "dash",
                "{length: m, speed: m/s} | none",
                "",
                json!("none"),
                json!("none"),
                json!({"length": 0.2, "speed": 0.5}),
            ),
        ],
        reads: None,
        fixture: json!({
            "src": boxed([0, 0, 0]),
            "dst": boxed([3, 0, 0]),
            "far": boxed([0, 0, 3]),
            "path": {"kind": "curve@1", "params": {"points": [[0, 0, 0], [1.5, 1, 0], [3, 0, 0]]}},
            "it": {"kind": KIND, "parent": "src", "params": {"from": "src", "to": "dst", "value": 1, "scale": 0.1}},
        }),
    }
}

fn hangs_a_ribbon(doc: &Value, id: &str, _: &Value) -> bool {
    ribbon_of(doc, id).is_some()
}

fn ribbon_of<'a>(doc: &'a Value, id: &str) -> Option<(&'a String, &'a Value)> {
    doc.get("items")?
        .as_object()?
        .iter()
        .find(|(_, i)| parent_of_ribbon(i) == Some(id))
}

fn ribbon_parents(doc: &Value) -> BTreeSet<String> {
    let items = doc.get("items").and_then(Value::as_object);
    items
        .into_iter()
        .flat_map(|items| items.values())
        .filter_map(parent_of_ribbon)
        .map(str::to_string)
        .collect()
}

fn parent_of_ribbon(item: &Value) -> Option<&str> {
    (item.get("kind").and_then(Value::as_str) == Some(KIND))
        .then(|| item.get("parent").and_then(Value::as_str))
        .flatten()
}

fn point(map: &Map<String, Value>, program: &Program, handle: &str, t: i64) -> Option<V3> {
    let (id, anchor) = match handle.split_once('#') {
        Some((id, a)) => (id, Some(a)),
        None => (handle, None),
    };
    let item = map.get("items")?.get(id)?;
    let local = match anchor {
        Some(a) => {
            let pos = item.pointer(&format!("/anchors/{a}/pos"))?.as_array()?;
            let at = |k: usize| pos.get(k).and_then(Value::as_f64);
            [at(0)?, at(1)?, at(2)?]
        }
        None => [0.0; 3],
    };
    Some(crate::scene::apply(
        &crate::scene::world_at(map, program, id, t),
        local,
    ))
}

fn ribbon(v: &mut View<'_>) -> Result<(), OpError> {
    let id = v.id().unwrap_or_default().to_string();
    let t = v.t()?;
    let reduced = v.reduced_motion()?;
    let Some(program) = v.typed::<Arc<Program>>("motion.program")? else {
        return Ok(());
    };
    let doc = v.document()?;
    let (Some(map), Some((derived, item))) = (doc.as_object(), ribbon_of(doc, &id)) else {
        return Ok(());
    };
    let Ok(p) = Params::read(item.get("params").unwrap_or(&Value::Null)) else {
        return Ok(());
    };
    let value = value_at(&program, derived, t).unwrap_or(p.value);
    let (Some(start), Some(end)) = (
        point(map, &program, &p.from, t),
        point(map, &program, &p.to, t),
    ) else {
        return Ok(());
    };
    let speed = p.dash.map_or(0.0, |(_, speed)| speed);
    let travel = travel(map, &program, derived, (p.value, speed), t, reduced);
    let shown =
        json!({"width": value * p.scale, "start": start, "end": end, "dash_travel": travel});
    v.write(
        "scene3d.ribbon",
        Val::typed(Edits(vec![Edit {
            add: false,
            path: vec!["ribbon".into()],
            value: Datum::Typed(Val::json(shown)),
        }])),
    )
}

pub fn register(r: &mut Registrar) {
    let Some(spec) = crate::spec::of(KIND) else {
        return;
    };
    r.kind(crate::spec::entry(&spec, "mesh", "ribbon"), &[], "");
    crate::descriptions::describe(r, KIND);
    r.refs(&[
        Decl::new("params/from", Holds::Item, names::TARGET),
        Decl::new("params/to", Holds::Item, names::TARGET),
    ]);
    r.contribution(
        "scene3d.ribbon",
        "fields",
        "item",
        "geometry",
        "items",
        "core.fields",
    );
    r.operator(
        "ribbon",
        "items",
        &[
            "self",
            "refs",
            "t",
            "motion.program",
            "view(reduced_motion)",
        ],
        &["scene3d.ribbon"],
    )
    .applies_by_place(hangs_a_ribbon)
    .applies_ids(ribbon_parents)
    .run(ribbon);
}
