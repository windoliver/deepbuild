use std::collections::{BTreeMap, BTreeSet};

use deep_canvas::document::Issue;
use deep_canvas::ops;
use serde_json::{json, Map, Value};

use crate::outline;
use crate::path::{self, Verb};
use crate::relations::{self, Bounds, Box4};

const SIDES: [(&str, f64); 4] = [
    ("right", 0.0),
    ("down", 90.0),
    ("left", 180.0),
    ("up", 270.0),
];
const MAX_TARGETS: usize = 16;
const AUTO_RADIUS: f64 = 24.0;
const NO_CROSSING: &str = "angle.no_crossing";

const BRACE_DEPTH: f64 = 12.0;
const BRACKET_DEPTH: f64 = 6.0;
const KAPPA: f64 = 0.552_284_749_830_793_4;
const AROUND_FIELDS: [&str; 8] = [
    "target",
    "shape",
    "side",
    "gap",
    "sharpness",
    "radius",
    "label",
    "label_gap",
];
const ANGLE_FIELDS: [&str; 7] = ["a", "b", "quadrant", "other", "radius", "mark", "dot"];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Shape {
    Brace,
    Box,
    Underline,
    Cross,
    Bracket,
}

#[derive(Clone, Debug, PartialEq)]
struct Around {
    targets: Vec<String>,
    shape: Shape,
    side: f64,
    gap: f64,
    sharpness: f64,
    radius: f64,
    label: Option<String>,
    label_gap: f64,
}

#[derive(Clone, Debug, PartialEq)]
struct Angle {
    a: String,
    b: String,
    quadrant: [f64; 2],
    other: bool,
    radius: Option<f64>,
    elbow: bool,
    dot: bool,
}

#[derive(Clone, Debug, PartialEq)]
enum Annotation {
    Around(Around),
    Angle(Angle),
}

impl Annotation {
    fn reads(&self) -> Vec<&str> {
        match self {
            Annotation::Around(a) => a
                .targets
                .iter()
                .map(|t| t.split_once('#').map_or(t.as_str(), |(id, _)| id))
                .collect(),
            Annotation::Angle(a) => vec![a.a.as_str(), a.b.as_str()],
        }
    }
}

struct Outline {
    verbs: Vec<Verb>,
    tip: [f64; 2],
    along: [f64; 2],
}

fn held(params: &Map<String, Value>, name: &str) -> bool {
    params.get(name).is_some_and(|v| !v.is_null())
}

pub fn annotates(item: &Value) -> bool {
    item.get("kind").and_then(Value::as_str) == Some("path@1")
        && item
            .get("params")
            .and_then(Value::as_object)
            .is_some_and(|p| held(p, "around") || held(p, "angle"))
}

pub fn any(items: &Map<String, Value>) -> bool {
    items.values().any(annotates)
}

fn fault(id: &str, field: &str, value: &Value, why: &str) -> Box<Issue> {
    Box::new(Issue::error(
        "out_of_range",
        id,
        format!("items/{id}/params/{field}"),
        value.clone(),
        why,
    ))
}

fn members<'a>(
    id: &str,
    name: &str,
    value: &'a Value,
    known: &[&str],
) -> Result<&'a Map<String, Value>, Box<Issue>> {
    let Some(map) = value.as_object() else {
        return Err(fault(id, name, value, "not an object"));
    };
    match map.iter().find(|(k, _)| !known.contains(&k.as_str())) {
        Some((k, v)) => Err(Box::new(Issue::error(
            "unknown_field",
            id,
            format!("items/{id}/params/{name}/{k}"),
            v.clone(),
            "not a field of this annotation",
        ))),
        None => Ok(map),
    }
}

fn number(
    id: &str,
    name: &str,
    map: &Map<String, Value>,
    field: &str,
    default: f64,
    least: f64,
) -> Result<f64, Box<Issue>> {
    match map.get(field) {
        None | Some(Value::Null) => Ok(default),
        Some(v) => v
            .as_f64()
            .filter(|n| n.is_finite() && *n >= least)
            .ok_or_else(|| fault(id, &format!("{name}/{field}"), v, "not a number it takes")),
    }
}

fn flag(id: &str, map: &Map<String, Value>, field: &str) -> Result<bool, Box<Issue>> {
    match map.get(field) {
        None | Some(Value::Null) => Ok(false),
        Some(Value::Bool(b)) => Ok(*b),
        Some(v) => Err(fault(id, &format!("angle/{field}"), v, "not a boolean")),
    }
}

fn name_of(
    id: &str,
    name: &str,
    map: &Map<String, Value>,
    field: &str,
) -> Result<String, Box<Issue>> {
    match map.get(field) {
        Some(Value::String(s)) if !s.is_empty() => Ok(s.clone()),
        v => Err(fault(
            id,
            &format!("{name}/{field}"),
            v.unwrap_or(&Value::Null),
            "not an item ID",
        )),
    }
}

fn read_around(id: &str, value: &Value) -> Result<Around, Box<Issue>> {
    let map = members(id, "around", value, &AROUND_FIELDS)?;
    let wrong = |field: &str, why: &str| {
        fault(
            id,
            &format!("around/{field}"),
            map.get(field).unwrap_or(&Value::Null),
            why,
        )
    };
    let targets: Vec<String> = match map.get("target") {
        Some(Value::String(s)) if !s.is_empty() => vec![s.clone()],
        Some(Value::Array(list)) if list.len() > MAX_TARGETS => {
            return Err(wrong("target", "more than 16 targets"))
        }
        Some(Value::Array(list)) if !list.is_empty() => list
            .iter()
            .map(|t| t.as_str().filter(|s| !s.is_empty()).map(str::to_string))
            .collect::<Option<_>>()
            .ok_or_else(|| wrong("target", "not item IDs"))?,
        _ => return Err(wrong("target", "not an item ID or a list of 1 to 16")),
    };
    let shape = match map.get("shape").and_then(Value::as_str) {
        Some("brace") => Shape::Brace,
        Some("box") => Shape::Box,
        Some("underline") => Shape::Underline,
        Some("cross") => Shape::Cross,
        Some("bracket") => Shape::Bracket,
        _ => {
            return Err(wrong(
                "shape",
                "not brace, box, underline, cross or bracket",
            ))
        }
    };
    let side = match map.get("side") {
        None | Some(Value::Null) => 90.0,
        Some(Value::String(s)) => SIDES
            .iter()
            .find(|(name, _)| name == s)
            .map(|(_, deg)| *deg)
            .ok_or_else(|| wrong("side", "not down, up, left, right or degrees"))?,
        Some(v) => v
            .as_f64()
            .filter(|n| n.is_finite())
            .ok_or_else(|| wrong("side", "not down, up, left, right or degrees"))?,
    };
    let label = match map.get("label") {
        None | Some(Value::Null) => None,
        Some(_) => Some(name_of(id, "around", map, "label")?),
    };
    Ok(Around {
        targets,
        shape,
        side,
        gap: number(id, "around", map, "gap", 6.0, f64::NEG_INFINITY)?,
        sharpness: number(id, "around", map, "sharpness", 2.0, 0.0)?,
        radius: number(id, "around", map, "radius", 0.0, 0.0)?,
        label,
        label_gap: number(id, "around", map, "label_gap", 4.0, f64::NEG_INFINITY)?,
    })
}

fn read_angle(id: &str, value: &Value) -> Result<Angle, Box<Issue>> {
    let map = members(id, "angle", value, &ANGLE_FIELDS)?;
    let wrong = |field: &str, why: &str| {
        fault(
            id,
            &format!("angle/{field}"),
            map.get(field).unwrap_or(&Value::Null),
            why,
        )
    };
    let quadrant = match map.get("quadrant") {
        None | Some(Value::Null) => [1.0, 1.0],
        Some(Value::Array(q)) if q.len() == 2 => {
            let sign = |v: &Value| v.as_f64().filter(|n| *n == 1.0 || *n == -1.0);
            match (sign(&q[0]), sign(&q[1])) {
                (Some(a), Some(b)) => [a, b],
                _ => return Err(wrong("quadrant", "not two of 1 and -1")),
            }
        }
        Some(_) => return Err(wrong("quadrant", "not two of 1 and -1")),
    };
    let radius = match map.get("radius") {
        None | Some(Value::Null) => None,
        Some(v) => Some(
            v.as_f64()
                .filter(|r| r.is_finite() && *r > 0.0)
                .ok_or_else(|| wrong("radius", "not a length above 0"))?,
        ),
    };
    let elbow = match map.get("mark").map(Value::as_str) {
        None | Some(Some("arc")) => false,
        Some(Some("elbow")) => true,
        _ => return Err(wrong("mark", "not arc or elbow")),
    };
    Ok(Angle {
        a: name_of(id, "angle", map, "a")?,
        b: name_of(id, "angle", map, "b")?,
        quadrant,
        other: flag(id, map, "other")?,
        radius,
        elbow,
        dot: flag(id, map, "dot")?,
    })
}

fn read(id: &str, params: &Map<String, Value>) -> Result<Option<Annotation>, Box<Issue>> {
    match (held(params, "around"), held(params, "angle")) {
        (false, false) => Ok(None),
        (true, true) => Err(fault(
            id,
            "angle",
            &params["angle"],
            "a path takes around or angle, not both",
        )),
        (true, false) => read_around(id, &params["around"]).map(|a| Some(Annotation::Around(a))),
        (false, true) => read_angle(id, &params["angle"]).map(|a| Some(Annotation::Angle(a))),
    }
}

fn add(a: [f64; 2], b: [f64; 2]) -> [f64; 2] {
    [a[0] + b[0], a[1] + b[1]]
}

fn scaled(a: [f64; 2], k: f64) -> [f64; 2] {
    [a[0] * k, a[1] * k]
}

fn unit(degrees: f64) -> [f64; 2] {
    let quarter = (degrees / 90.0).round();
    if (degrees - quarter * 90.0).abs() < 1e-12 {
        return match quarter.rem_euclid(4.0) as u8 {
            0 => [1.0, 0.0],
            1 => [0.0, 1.0],
            2 => [-1.0, 0.0],
            _ => [0.0, -1.0],
        };
    }
    let a = ops::rad(degrees);
    [ops::cos(a), ops::sin(a)]
}

fn around_outline(a: &Around, [x, y, w, h]: Box4) -> Outline {
    let along = unit(a.side);
    let across = [along[1], -along[0]];
    let corners = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    let on = |axis: [f64; 2]| corners.map(|c| c[0] * axis[0] + c[1] * axis[1]);
    let (s, e) = (on(across), on(along));
    let low = |v: [f64; 4]| v.into_iter().fold(f64::INFINITY, f64::min);
    let high = |v: [f64; 4]| v.into_iter().fold(f64::NEG_INFINITY, f64::max);
    let (s0, s1, far) = (low(s), high(s), high(e) + a.gap);
    let mid = (s0 + s1) / 2.0;
    let at = |s: f64, e: f64| add(scaled(across, s), scaled(along, e));
    let (verbs, reach) = match a.shape {
        Shape::Brace => {
            let half = BRACE_DEPTH / 2.0;
            let quarter = (s1 - s0) / 4.0;
            let curl = if a.sharpness > 0.0 {
                (BRACE_DEPTH / a.sharpness).min(quarter)
            } else {
                quarter
            };
            let (flat, lean) = (far + half, curl * (1.0 - KAPPA));
            let (rise, dip) = (far + half * KAPPA, flat + half * (1.0 - KAPPA));
            let tip = far + BRACE_DEPTH;
            let verbs = vec![
                Verb::Move(at(s0, far)),
                Verb::Cubic(at(s0, rise), at(s0 + lean, flat), at(s0 + curl, flat)),
                Verb::Line(at(mid - curl, flat)),
                Verb::Cubic(at(mid - lean, flat), at(mid, dip), at(mid, tip)),
                Verb::Cubic(at(mid, dip), at(mid + lean, flat), at(mid + curl, flat)),
                Verb::Line(at(s1 - curl, flat)),
                Verb::Cubic(at(s1 - lean, flat), at(s1, rise), at(s1, far)),
            ];
            (verbs, tip)
        }
        Shape::Box => {
            let grown = [x - a.gap, y - a.gap, w + 2.0 * a.gap, h + 2.0 * a.gap];
            (outline::rect(grown, a.radius), far)
        }
        Shape::Underline => (vec![Verb::Move(at(s0, far)), Verb::Line(at(s1, far))], far),
        Shape::Cross => {
            let (x0, y0, x1, y1) = (x - a.gap, y - a.gap, x + w + a.gap, y + h + a.gap);
            let verbs = vec![
                Verb::Move([x0, y0]),
                Verb::Line([x1, y1]),
                Verb::Move([x1, y0]),
                Verb::Line([x0, y1]),
            ];
            (verbs, far)
        }
        Shape::Bracket => {
            let foot = far + BRACKET_DEPTH;
            let verbs = vec![
                Verb::Move(at(s0, far)),
                Verb::Line(at(s0, foot)),
                Verb::Line(at(s1, foot)),
                Verb::Line(at(s1, far)),
            ];
            (verbs, foot)
        }
    };
    Outline {
        verbs,
        tip: at(mid, reach),
        along,
    }
}

fn label_shift(o: &Outline, gap: f64, [x, y, w, h]: Box4) -> [f64; 2] {
    let reach = gap + (o.along[0].abs() * w + o.along[1].abs() * h) / 2.0;
    let centre = add(o.tip, scaled(o.along, reach));
    [centre[0] - (x + w / 2.0), centre[1] - (y + h / 2.0)]
}

struct Crossing {
    at: [f64; 2],
    a: [f64; 2],
    b: [f64; 2],
    a_end: [f64; 2],
    b_end: [f64; 2],
}

fn sub(a: [f64; 2], b: [f64; 2]) -> [f64; 2] {
    [a[0] - b[0], a[1] - b[1]]
}

fn cross(a: [f64; 2], b: [f64; 2]) -> f64 {
    a[0] * b[1] - a[1] * b[0]
}

fn length(a: [f64; 2]) -> f64 {
    ops::hypot(a[0], a[1])
}

fn crossing(a: &[Verb], b: &[Verb], quadrant: [f64; 2]) -> Option<Crossing> {
    let lines = |v: &[Verb]| path::flatten(v, 0.05);
    let (la, lb) = (lines(a), lines(b));
    for pa in &la {
        for i in 1..pa.points.len() {
            let (p, r) = (pa.points[i - 1], sub(pa.points[i], pa.points[i - 1]));
            let mut first: Option<(f64, &path::Polyline, [f64; 2])> = None;
            for pb in &lb {
                for j in 1..pb.points.len() {
                    let (q, s) = (pb.points[j - 1], sub(pb.points[j], pb.points[j - 1]));
                    let (lr, ls) = (length(r), length(s));
                    let den = cross(r, s);
                    if lr == 0.0 || ls == 0.0 || den.abs() <= 1e-9 * lr * ls {
                        continue;
                    }
                    let t = cross(sub(q, p), s) / den;
                    let u = cross(sub(q, p), r) / den;
                    let within = |v: f64, l: f64| v >= -1e-6 / l && v <= 1.0 + 1e-6 / l;
                    if within(t, lr) && within(u, ls) && first.is_none_or(|(best, _, _)| t < best) {
                        first = Some((t, pb, s));
                    }
                }
            }
            if let Some((t, pb, s)) = first {
                let end = |line: &path::Polyline, sign: f64| {
                    if sign > 0.0 {
                        line.points[line.points.len() - 1]
                    } else {
                        line.points[0]
                    }
                };
                return Some(Crossing {
                    at: add(p, scaled(r, t.clamp(0.0, 1.0))),
                    a: scaled(r, quadrant[0] / length(r)),
                    b: scaled(s, quadrant[1] / length(s)),
                    a_end: end(pa, quadrant[0]),
                    b_end: end(pb, quadrant[1]),
                });
            }
        }
    }
    None
}

fn angle_radius(a: &Angle, x: &Crossing) -> f64 {
    if let Some(r) = a.radius {
        return r;
    }
    let near = length(sub(x.a_end, x.at)).min(length(sub(x.b_end, x.at))) * 2.0 / 3.0;
    if near > 1e-9 && near < AUTO_RADIUS {
        near
    } else {
        AUTO_RADIUS
    }
}

fn angle_sweep(a: &Angle, x: &Crossing) -> (f64, f64) {
    let from = ops::deg(ops::atan2(x.a[1], x.a[0]));
    let to = ops::deg(ops::atan2(x.b[1], x.b[0]));
    let turn = (from - to).rem_euclid(360.0);
    if a.other {
        (from, 360.0 - turn)
    } else {
        (from, -turn)
    }
}

fn angle_outline(a: &Angle, x: &Crossing) -> Vec<Verb> {
    let r = angle_radius(a, x);
    let (from, sweep) = angle_sweep(a, x);
    let mut verbs = if a.elbow {
        vec![
            Verb::Move(add(x.at, scaled(x.a, r))),
            Verb::Line(add(x.at, scaled(add(x.a, x.b), r))),
            Verb::Line(add(x.at, scaled(x.b, r))),
        ]
    } else {
        outline::arc(x.at, r, 0.0, from, from + sweep, outline::Close::Open)
    };
    if a.dot {
        let centre = add(x.at, scaled(unit(from + sweep / 2.0), r / 2.0));
        verbs.extend(outline::circle(centre, r / 12.0, 0.0));
    }
    verbs
}

fn written(v: f64) -> String {
    format!("{}", if v == 0.0 { 0.0 } else { v })
}

fn data(verbs: &[Verb], scale: [f64; 2], offset: [f64; 2]) -> String {
    let inverse = |k: usize, v: f64| {
        if scale[k] == 0.0 {
            v - offset[k]
        } else {
            (v - offset[k]) / scale[k]
        }
    };
    let mut d = String::new();
    let mut put = |command: &str, points: &[[f64; 2]]| {
        if !d.is_empty() {
            d.push(' ');
        }
        d.push_str(command);
        for p in points {
            d.push(' ');
            d.push_str(&written(inverse(0, p[0])));
            d.push(' ');
            d.push_str(&written(inverse(1, p[1])));
        }
    };
    for v in verbs {
        match v {
            Verb::Move(p) => put("M", &[*p]),
            Verb::Line(p) => put("L", &[*p]),
            Verb::Quad(c, p) => put("Q", &[*c, *p]),
            Verb::Cubic(c1, c2, p) => put("C", &[*c1, *c2, *p]),
            Verb::Close => put("Z", &[]),
        }
    }
    d
}

fn under(items: &Map<String, Value>, id: &str) -> Vec<String> {
    let mut out = vec![id.to_string()];
    let mut at = 0;
    while at < out.len() {
        let parent = out[at].clone();
        for (cid, c) in items {
            if c.get("parent").and_then(Value::as_str) == Some(parent.as_str())
                && !out.contains(cid)
            {
                out.push(cid.clone());
            }
        }
        at += 1;
    }
    out
}

fn join(a: Option<Box4>, b: Box4) -> Box4 {
    match a {
        None => b,
        Some([x, y, w, h]) => {
            let (x0, y0) = (x.min(b[0]), y.min(b[1]));
            let (x1, y1) = ((x + w).max(b[0] + b[2]), (y + h).max(b[1] + b[3]));
            [x0, y0, x1 - x0, y1 - y0]
        }
    }
}

fn target_box(items: &Map<String, Value>, target: &str, bounds: &mut dyn Bounds) -> Option<Box4> {
    let (id, part) = match target.split_once('#') {
        Some((id, part)) => (id, Some(part)),
        None => (target, None),
    };
    let item = items.get(id)?;
    if part.is_some() {
        return bounds.own(id, item, part);
    }
    let mut out = None;
    for m in under(items, id) {
        if let Some(b) = items.get(&m).and_then(|i| bounds.own(&m, i, None)) {
            out = Some(join(out, b));
        }
    }
    out
}

fn unresolved(id: &str, field: &str, named: &str) -> Box<Issue> {
    Box::new(Issue::error(
        "ref_unresolved",
        id,
        format!("items/{id}/params/{field}"),
        json!(named),
        "names no item, or no part, of the document",
    ))
}

#[derive(Clone, Debug, PartialEq)]
struct Drawn {
    d: String,
    label: Option<(String, [f64; 2])>,
}

fn build(
    items: &Map<String, Value>,
    id: &str,
    annotation: &Annotation,
    bounds: &mut dyn Bounds,
) -> Result<Drawn, Box<Issue>> {
    let (scale, offset) = relations::place_of(&items[id], None);
    match annotation {
        Annotation::Around(a) => {
            let mut all = None;
            for (i, t) in a.targets.iter().enumerate() {
                let field = match a.targets.len() {
                    1 => "around/target".to_string(),
                    _ => format!("around/target/{i}"),
                };
                let b = target_box(items, t, bounds).ok_or_else(|| unresolved(id, &field, t))?;
                all = Some(join(all, b));
            }
            let o = around_outline(a, all.unwrap_or_default());
            let label = match &a.label {
                None => None,
                Some(l) => {
                    let b = target_box(items, l, bounds)
                        .ok_or_else(|| unresolved(id, "around/label", l))?;
                    Some((l.clone(), label_shift(&o, a.label_gap, b)))
                }
            };
            Ok(Drawn {
                d: data(&o.verbs, scale, offset),
                label,
            })
        }
        Annotation::Angle(a) => {
            let line = |name: &str, field: &str| {
                crate::scene::item_outline(items, name).ok_or_else(|| unresolved(id, field, name))
            };
            let (la, lb) = (line(&a.a, "angle/a")?, line(&a.b, "angle/b")?);
            let Some(x) = crossing(&la, &lb, a.quadrant) else {
                return Err(Box::new(Issue {
                    ids: vec![id.to_string(), a.a.clone(), a.b.clone()],
                    fix: "Name two paths that cross, or move one until they do.".into(),
                    ..Issue::error(
                        NO_CROSSING,
                        id,
                        format!("items/{id}/params/angle"),
                        json!({"a": a.a, "b": a.b}),
                        "the two paths don't cross, so there is no angle to mark",
                    )
                }));
            };
            Ok(Drawn {
                d: data(&angle_outline(a, &x), scale, offset),
                label: None,
            })
        }
    }
}

fn shift(items: &mut Map<String, Value>, id: &str, by: [f64; 2]) {
    for m in under(items, id) {
        relations::shift(items, &m, by);
    }
}

fn apply(items: &mut Map<String, Value>, id: &str, drawn: &Drawn) {
    if let Some(params) = items
        .get_mut(id)
        .and_then(|i| i.get_mut("params"))
        .and_then(Value::as_object_mut)
    {
        params.remove("around");
        params.remove("angle");
        params.insert("d".into(), json!(drawn.d));
    }
    if let Some((label, by)) = &drawn.label {
        shift(items, label, *by);
    }
}

fn hide(items: &mut Map<String, Value>, id: &str) {
    if let Some(item) = items.get_mut(id).and_then(Value::as_object_mut) {
        item.insert("visible".into(), json!(false));
    }
    apply(
        items,
        id,
        &Drawn {
            d: "M 0 0".into(),
            label: None,
        },
    );
}

fn order(items: &Map<String, Value>) -> (Vec<(String, Annotation)>, Vec<Issue>) {
    let mut issues = Vec::new();
    let mut waiting: BTreeMap<String, Annotation> = BTreeMap::new();
    for (id, item) in items.iter().filter(|(_, i)| annotates(i)) {
        match read(id, &item["params"].as_object().cloned().unwrap_or_default()) {
            Ok(Some(a)) => {
                waiting.insert(id.clone(), a);
            }
            Ok(None) => {}
            Err(issue) => issues.push(*issue),
        }
    }
    let mut out = Vec::new();
    while !waiting.is_empty() {
        let ready: Vec<String> = waiting
            .iter()
            .filter(|(_, a)| !a.reads().iter().any(|r| waiting.contains_key(*r)))
            .map(|(id, _)| id.clone())
            .collect();
        if ready.is_empty() {
            let chain: BTreeSet<String> = waiting.keys().cloned().collect();
            let first = chain.first().cloned().unwrap_or_default();
            issues.push(Issue {
                ids: chain.into_iter().collect(),
                fix: "Point one annotation of the chain at something outside it.".into(),
                ..Issue::error(
                    relations::CYCLE,
                    &first,
                    format!("items/{first}/params"),
                    Value::Null,
                    "annotations that read each other back",
                )
            });
            break;
        }
        for id in ready {
            if let Some(a) = waiting.remove(&id) {
                out.push((id, a));
            }
        }
    }
    (out, issues)
}

#[derive(Default)]
pub struct Kept(BTreeMap<String, (Vec<u64>, Drawn)>);

struct Recording<'a> {
    inner: &'a mut dyn Bounds,
    read: Vec<u64>,
}

impl Bounds for Recording<'_> {
    fn own(&mut self, id: &str, item: &Value, part: Option<&str>) -> Option<Box4> {
        let b = self.inner.own(id, item, part);
        self.read
            .extend(b.unwrap_or([f64::NAN; 4]).map(f64::to_bits));
        b
    }

    fn baseline(&mut self, id: &str, item: &Value) -> Option<f64> {
        self.inner.baseline(id, item)
    }
}

fn reads(
    items: &Map<String, Value>,
    id: &str,
    annotation: &Annotation,
    bounds: &mut dyn Bounds,
) -> Vec<u64> {
    let mut key: Vec<u64> = Vec::new();
    let mut text = |s: &str| key.extend(s.bytes().map(u64::from).chain([u64::MAX]));
    text(&items[id]["params"].to_string());
    text(&items[id]["at"].to_string());
    let mut seen = Recording {
        inner: bounds,
        read: Vec::new(),
    };
    match annotation {
        Annotation::Around(a) => {
            for t in a.targets.iter().chain(&a.label) {
                let _ = target_box(items, t, &mut seen);
            }
        }
        Annotation::Angle(a) => {
            for name in [&a.a, &a.b] {
                let outline = crate::scene::item_outline(items, name).unwrap_or_default();
                text(&data(&outline, [1.0, 1.0], [0.0, 0.0]));
            }
        }
    }
    key.extend(seen.read);
    key
}

#[derive(Default)]
pub struct Lowered {
    pub issues: Vec<Issue>,
    pub rebuilt: Vec<String>,
}

pub fn lower(items: &mut Map<String, Value>, bounds: &mut dyn Bounds, kept: &mut Kept) -> Lowered {
    let (ordered, issues) = order(items);
    let mut out = Lowered {
        issues,
        rebuilt: Vec::new(),
    };
    for issue in &out.issues {
        for id in &issue.ids {
            if items.get(id).is_some_and(annotates) {
                hide(items, id);
            }
        }
    }
    for (id, annotation) in ordered {
        let key = reads(items, &id, &annotation, bounds);
        let drawn = match kept.0.get(&id) {
            Some((held, drawn)) if *held == key => Ok(drawn.clone()),
            _ => {
                out.rebuilt.push(id.clone());
                build(items, &id, &annotation, bounds)
            }
        };
        match drawn {
            Ok(drawn) => {
                apply(items, &id, &drawn);
                kept.0.insert(id, (key, drawn));
            }
            Err(issue) => {
                hide(items, &id);
                kept.0.remove(&id);
                out.issues.push(*issue);
            }
        }
    }
    kept.0.retain(|id, _| items.contains_key(id));
    out
}
