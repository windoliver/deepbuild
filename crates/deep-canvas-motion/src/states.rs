use std::sync::atomic::{AtomicI64, Ordering};

use deep_canvas::document::entries_in;
use deep_canvas::grammar::FLICKS_PER_SECOND;
use serde_json::{json, Map, Value};

use crate::blend2::array_path;
use crate::doc::Refused;
use crate::program::Planted;

const RECIPE: &str = "anim.states";
pub const KIND: &str = "anim.states@1";

pub(crate) const ONE_SHOT_LATE: &str = "states_one_shot_late";
pub(crate) const FADE_DROPPED: &str = "states_fade_dropped";
const ONE_SHOT_HOLDS: &str = "states_one_shot_holds";
pub const MIX_NORMALIZED: &str = "states_mix_normalized";
const LARGEST_WEIGHT: &str = "states_largest_weight";
const FADE_FROM_SEEK: &str = "states_fade_from_seek";
pub const PLANTED: [&str; 6] = [
    ONE_SHOT_LATE,
    FADE_DROPPED,
    ONE_SHOT_HOLDS,
    MIX_NORMALIZED,
    LARGEST_WEIGHT,
    FADE_FROM_SEEK,
];

const LOOPS: u32 = 1 << 20;

pub fn planted_named(name: &str) -> Option<Planted> {
    Some(match name {
        ONE_SHOT_LATE => Planted::StatesOneShotLate,
        FADE_DROPPED => Planted::StatesFadeDropped,
        ONE_SHOT_HOLDS => Planted::StatesOneShotHolds,
        LARGEST_WEIGHT => Planted::StatesLargestWeight,
        FADE_FROM_SEEK => Planted::StatesFadeFromSeek,
        _ => return None,
    })
}

pub(crate) fn late_by(list: &str, planted: Planted) -> i64 {
    let late = planted == Planted::StatesOneShotLate && list.ends_with(".occurrences");
    i64::from(late) * FLICKS_PER_SECOND / 60
}

pub(crate) fn listed() -> Value {
    json!({"name": format!("placement.recipe.{RECIPE}"), "kind": KIND,
        "form": {RECIPE: {"item": "<item ID>", "state": "<logic>.<name> (i32)", "from": "element, 0",
            "fade": "s, 0.2", "states": {"<name>": {"value": "i32", "clip": "<clip ID>",
                "blend": {"by": "<logic>.<name> (f64)", "points": [{"clip": "<clip ID>", "at": "f64"}]},
                "loop": "bool, true", "set": {"<item param>": "a value that can't blend"}}},
            "one_shots": {"<name>": {"clip": "<clip ID>", "on": {"list": "<logic>.occurrences", "kinds": ["<kind>"]},
                "blend": "replace | add", "mask": "[bone | chain]"}}}},
        "expands_into": ["placements", "drivers", "switch", "start_on"]})
}

pub struct Expansion {
    pub placement: String,
    pub placements: Map<String, Value>,
    pub drivers: Map<String, Value>,
    pub switch: Map<String, Value>,
}

fn refused(path: String, why: &str) -> Refused {
    Refused {
        code: "bad_doc",
        path,
        detail: Some(Box::new(json!({ "why": why }))),
    }
}

fn seconds(v: Option<&Value>, path: &str) -> Result<i64, Refused> {
    match v {
        None => Ok(FLICKS_PER_SECOND / 5),
        Some(Value::Number(n)) => n
            .as_f64()
            .filter(|s| s.is_finite() && *s > 0.0)
            .map(|s| (s * FLICKS_PER_SECOND as f64).round() as i64)
            .ok_or_else(|| refused(path.to_string(), "a fade of more than 0 s")),
        Some(_) => Err(refused(path.to_string(), "a fade in seconds")),
    }
}

pub fn expansions(doc: &Map<String, Value>, planted: Planted) -> Result<Vec<Expansion>, Refused> {
    let mut out = Vec::new();
    for (pid, p) in entries_in(doc.get("placements")) {
        let Some(body) = p.pointer("/recipe").and_then(Value::as_object) else {
            continue;
        };
        let Some(body) = body.get(RECIPE).filter(|_| body.len() == 1) else {
            continue;
        };
        out.push(expand(pid, body, doc, planted)?);
    }
    Ok(out)
}

fn expand(
    pid: &str,
    body: &Value,
    doc: &Map<String, Value>,
    planted: Planted,
) -> Result<Expansion, Refused> {
    let clips = doc.get("clips").and_then(Value::as_object);
    let at = format!("placements/{pid}/recipe/{RECIPE}");
    let body = body
        .as_object()
        .ok_or_else(|| refused(at.clone(), "{item, state, states, fade, one_shots}"))?;
    let item = body.get("item").and_then(Value::as_str);
    let item =
        item.ok_or_else(|| refused(format!("{at}/item"), "the skinned item the states play on"))?;
    if doc.get("items").and_then(|i| i.get(item)).is_none() {
        return Err(refused(format!("{at}/item"), "an item of this document"));
    }
    let state = body
        .get("state")
        .and_then(Value::as_str)
        .filter(|s| array_path(s) && !s.contains('['));
    let state = state
        .ok_or_else(|| refused(format!("{at}/state"), "a logic i32 array, `<logic>.<name>`"))?;
    let from = match body.get("from") {
        None => 0,
        Some(v) => v
            .as_u64()
            .ok_or_else(|| refused(format!("{at}/from"), "an element index"))?,
    };
    let on = format!("{state}[{from}]");
    let fade = seconds(body.get("fade"), &format!("{at}/fade"))?;
    let slots = |clip: &str| -> Value {
        let declared = clips.and_then(|c| c.get(clip)).and_then(|c| c.get("slots"));
        let named: Map<String, Value> = entries_in(declared)
            .map(|(s, _)| (s.clone(), json!(item)))
            .collect();
        match named.is_empty() {
            true => json!({"item": item}),
            false => Value::Object(named),
        }
    };
    let mut out = Expansion {
        placement: pid.to_string(),
        placements: Map::new(),
        drivers: Map::new(),
        switch: Map::new(),
    };
    let mut sets = Vec::new();
    for (name, s) in entries_in(body.get("states")) {
        let path = format!("{at}/states/{name}");
        let value = s
            .get("value")
            .filter(|v| v.as_i64().is_some_and(|v| i32::try_from(v).is_ok()));
        let value = value
            .ok_or_else(|| refused(format!("{path}/value"), "an i32 the state array holds"))?;
        if out.switch.values().any(|case| &case["case"] == value) {
            return Err(refused(
                format!("{path}/value"),
                "a value no other state has",
            ));
        }
        let mut set = Map::new();
        for (param, v) in entries_in(s.get("set")) {
            if !(v.is_boolean() || v.is_number()) {
                return Err(refused(format!("{path}/set/{param}"), "a bool or a number"));
            }
            set.insert(format!("items/{item}/{param}"), v.clone());
        }
        sets.push((name, s.get("set")));
        let looped = s.get("loop").map_or(Some(true), Value::as_bool);
        let looped = looped.ok_or_else(|| refused(format!("{path}/loop"), "true or false"))?;
        let mut switch = json!({"on": on, "case": value, "span": fade, "ease": "linear"});
        if !looped {
            switch["restart"] = json!(true);
        }
        if !set.is_empty() {
            switch["set"] = Value::Object(set);
        }
        let placed = |clip: &str| {
            let mut one = json!({"clip": clip, "slots": slots(clip), "start": 0, "blend": "mix", "switch": switch});
            match looped {
                true => one["repeat"] = json!({"count": LOOPS, "mode": "wrap"}),
                false => one["extend"] = json!({"after": "hold"}),
            }
            one
        };
        let mut cased = Vec::new();
        match (s.get("clip").and_then(Value::as_str), s.get("blend")) {
            (Some(clip), None) => {
                let id = format!("{pid}.{name}");
                take(&mut out.placements, id.clone(), placed(clip), &path)?;
                cased.push(id);
            }
            (None, Some(blend)) => {
                let by = blend
                    .get("by")
                    .and_then(Value::as_str)
                    .filter(|b| array_path(b));
                let by = by.ok_or_else(|| {
                    refused(
                        format!("{path}/blend/by"),
                        "a logic f64 array, `<logic>.<name>`",
                    )
                })?;
                let points = points_of(blend.get("points"), &format!("{path}/blend/points"))?;
                for (i, (clip, _)) in points.iter().enumerate() {
                    let id = format!("{pid}.{name}.{clip}");
                    take(&mut out.placements, id.clone(), placed(clip), &path)?;
                    let driver = json!({"target": format!("placements/{id}/influence"), "expr": weight(&points, i), "vars": {"x": by}});
                    out.drivers.insert(id.clone(), driver);
                    cased.push(id);
                }
            }
            _ => return Err(refused(path, "a state takes a clip or a blend")),
        }
        let mut case = switch.clone();
        case["placements"] = json!(cased);
        out.switch.insert(name.clone(), case);
    }
    if out.switch.is_empty() {
        return Err(refused(format!("{at}/states"), "at least one state"));
    }
    for (param, _) in sets.iter().flat_map(|(_, set)| entries_in(*set)) {
        let own = (doc.get("items")).and_then(|i| i.pointer(&format!("/{item}/{param}")));
        let left_out = sets
            .iter()
            .find(|(_, set)| set.and_then(|s| s.get(param)).is_none());
        if let (None, Some((name, _))) = (own, left_out) {
            let path = format!("{at}/states/{name}/set/{param}");
            return Err(refused(path, "a value: the item writes none to return to"));
        }
    }
    for (name, o) in entries_in(body.get("one_shots")) {
        let path = format!("{at}/one_shots/{name}");
        let clip = o.get("clip").and_then(Value::as_str);
        let clip =
            clip.ok_or_else(|| refused(format!("{path}/clip"), "the clip the one-shot plays"))?;
        let list = o
            .pointer("/on/list")
            .and_then(Value::as_str)
            .filter(|l| l.ends_with(".occurrences"));
        let list = list
            .ok_or_else(|| refused(format!("{path}/on"), "{list: <logic>.occurrences, kinds}"))?;
        let blend = match o.get("blend").and_then(Value::as_str) {
            None | Some("replace") => "replace",
            Some("add") => "add",
            Some(_) => return Err(refused(format!("{path}/blend"), "replace or add")),
        };
        let mut start_on = json!({"on": list, "policy": "restart"});
        if let Some(kinds) = o.pointer("/on/kinds") {
            start_on["kinds"] = kinds.clone();
        }
        let mut one = json!({"clip": clip, "slots": slots(clip), "blend": blend, "start_on": start_on, "fade_in": fade, "fade_out": fade});
        if planted == Planted::StatesOneShotHolds {
            if let Some(o) = one.as_object_mut() {
                o.remove("fade_out");
            }
            one["extend"] = json!({"after": "hold"});
        }
        if let Some(mask) = o.get("mask") {
            one["only"] = mask.clone();
        }
        take(&mut out.placements, format!("{pid}.{name}"), one, &path)?;
    }
    Ok(out)
}

fn take(
    placements: &mut Map<String, Value>,
    id: String,
    v: Value,
    at: &str,
) -> Result<(), Refused> {
    match placements.insert(id, v) {
        None => Ok(()),
        Some(_) => Err(refused(
            at.into(),
            "an ID no other entry of this table takes",
        )),
    }
}

fn points_of<'a>(v: Option<&'a Value>, path: &str) -> Result<Vec<(&'a str, f64)>, Refused> {
    let mut points: Vec<(&str, f64)> = Vec::new();
    for (k, point) in v
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .enumerate()
    {
        let clip = point.get("clip").and_then(Value::as_str);
        let x = point
            .get("at")
            .and_then(Value::as_f64)
            .filter(|x| x.is_finite());
        let one = clip
            .zip(x)
            .filter(|(c, x)| points.iter().all(|(o, a)| o != c && a != x));
        points.push(one.ok_or_else(|| {
            refused(
                format!("{path}/{k}"),
                "{clip, at: f64}, each clip and point once",
            )
        })?);
    }
    if points.is_empty() {
        return Err(refused(path.to_string(), "at least one point"));
    }
    points.sort_by(|a, b| a.1.total_cmp(&b.1));
    Ok(points)
}

fn num(v: f64) -> String {
    format!("{v:?}")
}

fn weight(points: &[(&str, f64)], i: usize) -> String {
    let rise = |i: usize| {
        let (a, b) = (points[i - 1].1, points[i].1);
        format!("(x - {}) / {}", num(a), num(b - a))
    };
    let fall = |i: usize| {
        let (b, c) = (points[i].1, points[i + 1].1);
        format!("({} - x) / {}", num(c), num(c - b))
    };
    match (i, points.len()) {
        (_, 1) => "1".to_string(),
        (0, _) => format!("clamp({}, 0, 1)", fall(0)),
        (i, n) if i == n - 1 => format!("clamp({}, 0, 1)", rise(i)),
        (i, _) => format!("max(0, min({}, {}))", rise(i), fall(i)),
    }
}

pub fn expanded(
    doc: &Map<String, Value>,
    planted: Planted,
) -> Result<Option<Map<String, Value>>, Refused> {
    let all = expansions(doc, planted)?;
    if all.is_empty() {
        return Ok(None);
    }
    let mut out = doc.clone();
    for e in all {
        if let Some(ps) = out.get_mut("placements").and_then(Value::as_object_mut) {
            ps.remove(&e.placement);
        }
        for (section, entries) in [("placements", e.placements), ("drivers", e.drivers)] {
            let held = out.entry(section).or_insert_with(|| json!({}));
            let held = held
                .as_object_mut()
                .ok_or_else(|| refused(section.into(), "a map"))?;
            for (id, v) in entries {
                if held.insert(id.clone(), v).is_some() {
                    return Err(refused(
                        format!("{section}/{id}"),
                        "an anim.states entry's ID is taken",
                    ));
                }
            }
        }
    }
    Ok(Some(out))
}

pub fn blend_rates(
    doc: &Map<String, Value>,
    span_of: impl Fn(&str) -> Option<i64>,
) -> Vec<(String, Value)> {
    let mut out = Vec::new();
    for (pid, p) in entries_in(doc.get("placements")) {
        let Some(body) = p.pointer(&format!("/recipe/{RECIPE}")) else {
            continue;
        };
        for (name, s) in entries_in(body.get("states")) {
            let Ok(points) = points_of(s.pointer("/blend/points"), "") else {
                continue;
            };
            let Some(first) = span_of(points[0].0).filter(|s| *s > 0) else {
                continue;
            };
            for (clip, _) in &points {
                if let Some(span) = span_of(clip).filter(|s| *s > 0 && *s != first) {
                    out.push((format!("{pid}.{name}.{clip}"), json!([span, first])));
                }
            }
        }
    }
    out
}

fn folded(first: &Value, changes: &[(i64, Value)], span: i64, t: i64) -> Vec<(Value, f64)> {
    let upto = changes.partition_point(|c| c.0 <= t);
    let Some(((tc, value), older)) = changes[..upto].split_last() else {
        return vec![(first.clone(), 1.0)];
    };
    let f = ((t - tc) as f64 / span as f64).min(1.0);
    let mut out: Vec<(Value, f64)> = (folded(first, older, span, *tc).into_iter())
        .map(|(v, w)| (v, w * (1.0 - f)))
        .collect();
    match out.iter_mut().find(|(v, _)| v == value) {
        Some(one) => one.1 += f,
        None => out.push((value.clone(), f)),
    }
    out
}

fn largest(weights: Vec<(Value, f64)>) -> Value {
    (weights.into_iter())
        .fold((Value::Null, f64::NEG_INFINITY), |a, b| {
            if b.1 > a.1 {
                b
            } else {
                a
            }
        })
        .0
}

pub(crate) fn set_channels(
    doc: &Map<String, Value>,
    planted: Planted,
) -> Option<Map<String, Value>> {
    let mut cases: Map<String, Value> = Map::new();
    for (_, p) in entries_in(doc.get("placements")) {
        let Some(switch) = p.get("switch").filter(|s| s.get("set").is_some()) else {
            continue;
        };
        let (Some(on), Some(case)) = (switch.get("on").and_then(Value::as_str), switch.get("case"))
        else {
            continue;
        };
        let span = switch
            .get("span")
            .and_then(Value::as_i64)
            .unwrap_or(1)
            .max(1);
        for (target, v) in entries_in(switch.get("set")) {
            let entry = cases
                .entry(target.clone())
                .or_insert_with(|| json!({"on": on, "span": span, "cases": []}));
            entry["cases"].as_array_mut()?.push(json!([case, v]));
        }
    }
    if cases.is_empty() {
        return None;
    }
    let arrays = doc
        .get("arrays")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    let mut channels = doc
        .get("channels")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    for (n, (target, c)) in cases.iter().enumerate() {
        let on = c["on"].as_str()?;
        let (first, changes) = crate::blend2::array_changes(&arrays, on);
        let span = c["span"].as_i64()?;
        let mut path = target.split('/');
        let own = (path.next().and_then(|k| doc.get(k)))
            .and_then(|v| path.try_fold(v, |v, k| v.get(k)))
            .cloned();
        let value_of = |case: &Value| {
            (c["cases"].as_array()?.iter())
                .find(|kv| &kv[0] == case)
                .map(|kv| kv[1].clone())
                .or_else(|| own.clone())
        };
        let mut at: Vec<(i64, Value)> = vec![(0, first.clone())];
        for (tc, case) in &changes {
            match planted == Planted::StatesLargestWeight {
                false => at.push((*tc, case.clone())),
                true => (0..=12).map(|j| tc + span * j / 12).for_each(|t| {
                    at.push((t, largest(folded(&first, &changes, span, t))));
                }),
            }
        }
        let mut keys = Map::new();
        let mut held = Value::Null;
        for (k, (t, case)) in at.into_iter().enumerate() {
            let Some(v) = value_of(&case).filter(|v| *v != held) else {
                continue;
            };
            held = v.clone();
            keys.insert(format!("k{k}"), json!({"t": t, "value": v}));
        }
        if !held.is_boolean() {
            keys.values_mut().for_each(|k| k["interp"] = json!("hold"));
        }
        let ty = match held {
            Value::Bool(_) => "bool",
            _ => "f32",
        };
        channels.insert(
            format!("{RECIPE}.set.{n}"),
            json!({"target": target, "type": ty, "keys": keys}),
        );
    }
    let mut out = doc.clone();
    out.insert("channels".into(), Value::Object(channels));
    Some(out)
}

#[derive(Debug)]
pub struct LastAsked(AtomicI64);

impl Default for LastAsked {
    fn default() -> LastAsked {
        LastAsked(AtomicI64::new(i64::MIN))
    }
}

impl Clone for LastAsked {
    fn clone(&self) -> LastAsked {
        LastAsked(AtomicI64::new(self.0.load(Ordering::Relaxed)))
    }
}

impl PartialEq for LastAsked {
    fn eq(&self, _: &LastAsked) -> bool {
        true
    }
}

impl LastAsked {
    pub(crate) fn seek_to(&self, t: i64, planted: Planted) -> Option<i64> {
        if planted != Planted::StatesFadeFromSeek {
            return None;
        }
        let last = self.0.swap(t, Ordering::Relaxed);
        let jumped = last != i64::MIN && (t - last).abs() > FLICKS_PER_SECOND / 30;
        jumped.then_some(t)
    }
}
