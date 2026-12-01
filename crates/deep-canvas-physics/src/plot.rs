use std::collections::BTreeMap;
use std::sync::Mutex;

use serde_json::{json, Map, Value};

use crate::doc::World;
use crate::occurrence::step_flicks;

fn series(form: &Value) -> impl Iterator<Item = (&str, &str)> {
    let items = form.get("items").and_then(Value::as_object);
    items.into_iter().flatten().filter_map(|(id, item)| {
        let source = item.pointer("/params/source")?.as_str()?;
        let plots = item["kind"] == "series@1" && output_named(form, source);
        plots.then_some((id.as_str(), source))
    })
}

fn output_named(form: &Value, source: &str) -> bool {
    let worlds = form.get("worlds").and_then(Value::as_object);
    worlds.into_iter().flatten().any(|(_, w)| {
        w.pointer("/outputs")
            .is_some_and(|o| o.get(source).is_some())
    })
}

pub fn plots(form: &Value) -> bool {
    series(form).next().is_some()
}

pub fn sampled(id: &str, w: &World, form: &Value, reply: &Value) -> Map<String, Value> {
    let step = step_flicks(w);
    let mut out = Map::new();
    for (_, source) in series(form) {
        let (Some(o), Some(after_each_step)) =
            (w.outputs.get(source), reply["values"][source].as_array())
        else {
            continue;
        };
        let sampling = o.sampled.as_ref();
        let every = sampling.map_or(1, |s| s.every.max(1)) as usize;
        let average = sampling.map_or(1, |s| s.average.max(1)) as usize;
        let read = |k: usize| after_each_step[k].get(0).and_then(Value::as_f64);
        let (mut t, mut v) = (Vec::new(), Vec::new());
        for k in (every..after_each_step.len()).step_by(every) {
            let first = (k + 1).saturating_sub(average).max(1);
            let averaged: Vec<f64> = (first..=k).filter_map(read).collect();
            t.push(k as i64 * step);
            v.push(averaged.iter().sum::<f64>() / averaged.len().max(1) as f64);
        }
        let keep = sampling.and_then(|s| s.keep);
        out.insert(
            format!("{id}.{source}"),
            json!({"t": t, "v": v, "keep": keep, "step": step}),
        );
    }
    out
}

static FRAMES_DRAWN: Mutex<BTreeMap<String, Vec<i64>>> = Mutex::new(BTreeMap::new());

fn rows_at(item: &str, rows: &Value, t: i64) -> (Vec<i64>, Vec<f64>) {
    let times: Vec<i64> = (rows["t"].as_array().into_iter().flatten())
        .filter_map(Value::as_i64)
        .collect();
    let values: Vec<f64> = (rows["v"].as_array().into_iter().flatten())
        .filter_map(Value::as_f64)
        .collect();
    if crate::planted("series_samples_at_frames") {
        let mut drawn = FRAMES_DRAWN.lock().unwrap_or_else(|e| e.into_inner());
        let frames = drawn.entry(item.to_string()).or_default();
        if !frames.contains(&t) {
            frames.push(t);
            frames.sort_unstable();
        }
        let held = |at: &i64| {
            let before = times.partition_point(|x| x <= at);
            before.checked_sub(1).map_or(0.0, |i| values[i])
        };
        return (frames.clone(), frames.iter().map(held).collect());
    }
    let to = times.partition_point(|x| *x <= t);
    let from = rows["keep"]
        .as_i64()
        .map_or(0, |keep| times.partition_point(|x| *x <= t - keep));
    (times[from..to].to_vec(), values[from..to].to_vec())
}

pub fn write(form: &mut Value, t: i64) {
    let mut drawn = Vec::new();
    for (item, source) in series(form) {
        let sampled = form.get("sampled").and_then(Value::as_object);
        let names_source = |name: &&String| name.rsplit_once('.').is_some_and(|(_, o)| o == source);
        let Some(rows) = sampled.and_then(|all| Some(&all[all.keys().find(names_source)?])) else {
            continue;
        };
        let (times, values) = rows_at(item, rows, t);
        let t_bytes: Vec<u8> = times.iter().flat_map(|x| x.to_le_bytes()).collect();
        let v_bytes: Vec<u8> = (values.iter())
            .flat_map(|x| (*x as f32).to_le_bytes())
            .collect();
        let column = |dtype: &str, bytes: &[u8]| json!({"dtype": dtype, "len": times.len(), "data": deep_canvas::base64::encode(bytes)});
        drawn.push((
            item.to_string(),
            column("i64", &t_bytes),
            column("f32", &v_bytes),
        ));
    }
    for (item, times, values) in drawn {
        if let Some(params) = form.pointer_mut(&format!("/items/{item}/params")) {
            params["t"] = times;
            params["v"] = values;
        }
    }
}
