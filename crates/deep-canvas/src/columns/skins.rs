use std::collections::BTreeSet;

use serde_json::{json, Map, Value};

use crate::document::{elements_in, entries_in};

pub fn placed(array: &Value, t: i64) -> (i64, i64, i64) {
    let spans = array["clock"].as_array().into_iter().flatten();
    let span = spans.take_while(|s| s[0].as_i64().is_some_and(|from| from <= t));
    let t = span.last().map_or(t, |s| {
        let (child, rate) = (s[1].as_f64().unwrap_or(0.0), s[2].as_f64().unwrap_or(0.0));
        (child + rate * (t - s[0].as_i64().unwrap_or(0)) as f64).floor() as i64
    });
    let every = array["every"].as_i64().unwrap_or(1).max(1);
    (every, t.div_euclid(every), t.rem_euclid(every))
}

fn rows(array: &Value, k: i64) -> Option<&Vec<Value>> {
    let steps = array["steps"].as_array()?;
    let i = steps.partition_point(|s| s["step"].as_i64().is_some_and(|x| x <= k));
    steps
        .get(i.checked_sub(1)?)?
        .pointer("/values/0/1")?
        .as_array()
}

fn positions(array: &Value, t: i64) -> Option<Vec<Value>> {
    let (every, k, rem) = placed(array, t);
    let a = rows(array, k)?;
    let b = rows(array, k + 1).filter(|_| rem != 0 && array["hold"] != json!(true));
    let alpha = rem as f64 / every as f64;
    let f = |v: &Value, i: usize| v.get(i).and_then(Value::as_f64).unwrap_or(f64::NAN);
    Some(
        a.iter()
            .enumerate()
            .map(|(r, p)| {
                let q = b.and_then(|b| b.get(r));
                json!([0, 1, 2].map(|i| {
                    let x = f(p, i);
                    let y = q.map_or(x, |q| f(q, i));
                    f64::from((x + alpha * (y - x)) as f32)
                }))
            })
            .collect(),
    )
}

pub fn begins(array: &Value) -> i64 {
    let (every, ..) = placed(array, 0);
    let first = array["steps"][0]["step"].as_i64().unwrap_or(0);
    let blended = first > 0 && array["linear"] == true;
    (first + i64::from(blended)) * every
}

pub fn jumps(array: &Value, a_frame: i64) -> Vec<i64> {
    fn is_lost(row: &Value) -> bool {
        row.is_null() || elements_in(Some(row)).any(is_lost)
    }
    let (every, ..) = placed(array, 0);
    let blended = array["linear"] == true;
    let (mut at, mut lost, mut last) = (Vec::new(), BTreeSet::new(), None);
    for step in elements_in(array.get("steps")).filter(|_| array["hold"].is_null()) {
        let was_hidden = !lost.is_empty();
        for run in elements_in(step.get("values")) {
            let first = run[0].as_u64().unwrap_or(0);
            for (row, value) in (first..).zip(elements_in(run.get(1))) {
                match is_lost(value) {
                    true => lost.insert(row),
                    false => lost.remove(&row),
                };
            }
        }
        let k = step["step"].as_i64().unwrap_or(0);
        let turns = was_hidden == lost.is_empty();
        let rested = last
            .replace(k)
            .is_some_and(|last: i64| (k - last) * every > a_frame);
        if turns || !step["cut"].is_null() || rested && !blended {
            at.push(k * every);
        }
        if turns && was_hidden && blended {
            at.push((k + 1) * every);
        }
    }
    at
}

pub fn state(array: &Value, t: i64) -> (usize, i64) {
    let (_, k, rem) = placed(array, t);
    let steps = array["steps"].as_array().map_or(&[][..], Vec::as_slice);
    let by = |k: i64| steps.partition_point(|s| s["step"].as_i64().is_some_and(|x| x <= k));
    let shown = by(k);
    match array["hold"].as_bool() {
        Some(false) if by(k + 1) > shown => (shown, rem),
        None if array["linear"] == true && k > 0 && by(k - 1) < shown => (shown - 1, rem + 1),
        _ => (shown, 0),
    }
}

pub fn drawn(form: &Value, when: impl Fn(&str, &Value) -> Option<i64>) -> Map<String, Value> {
    let mut out = Map::new();
    for a in entries_in(form.get("arrays")).map(|(_, a)| a) {
        let Some(skin) = a.get("skin") else { continue };
        let id = skin["item"].as_str();
        let positions = id.and_then(|id| positions(a, when(id, a)?));
        let (Some(id), Some(positions)) = (id, positions) else {
            continue;
        };
        let own = out.get(id).or_else(|| form.get("items")?.get(id));
        let Some(mut item) = own
            .or(Some(&skin["auto"]).filter(|a| !a.is_null()))
            .cloned()
        else {
            continue;
        };
        let Some(fields) = item.as_object_mut() else {
            continue;
        };
        if skin["as"] == "dent" {
            let still = |o: &Value| elements_in(Some(o)).all(|x| *x == 0.0);
            if !positions.iter().all(still) {
                fields.insert("dent".into(), json!({ "offsets": positions }));
                out.insert(id.to_string(), item);
            }
            continue;
        }
        fields.remove("at");
        fields.remove("parent");
        if skin["as"] == "path" {
            if let Some(params) = fields.get_mut("params").and_then(Value::as_object_mut) {
                params.insert("path".into(), Value::Array(positions));
            }
        } else {
            fields.insert("skin".into(), json!({ "positions": positions }));
        }
        out.insert(id.to_string(), item);
    }
    out
}
