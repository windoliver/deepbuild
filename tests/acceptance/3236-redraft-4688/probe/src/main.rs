use std::hint::black_box;
use std::process::ExitCode;
use std::time::{Duration, Instant};

use deep_canvas_marks::scene::{frame, Palette, Record};
use serde_json::{json, Map, Value};

const ROWS: usize = 100_000;
const SET: &str = "scatter";

fn column(values: &[f64], unit: &str) -> Value {
    let bytes: Vec<u8> = values.iter().flat_map(|v| v.to_le_bytes()).collect();
    json!({"dtype": "f64", "len": values.len(), "data": deep_canvas::base64::encode(&bytes), "unit": unit})
}

fn document(missing: bool) -> Map<String, Value> {
    let x: Vec<f64> = (0..ROWS).map(|i| i as f64).collect();
    let y: Vec<f64> = (0..ROWS)
        .map(|i| {
            if missing && i % 1_000 == 0 {
                f64::NAN
            } else {
                2.0 + (i % 39) as f64
            }
        })
        .collect();
    let set = json!({"id": SET, "kind": "marks@1", "name": "Scatter", "layer": "main", "order": "a0",
        "params": {"mark": "point", "n": ROWS,
            "columns": {"x": column(&x, "seconds"), "y": column(&y, "metres")},
            "encode": {"x": {"column": "x"}, "y": {"column": "y"}}}});
    let mut items = Map::new();
    items.insert(SET.to_string(), set);
    let doc = json!({"format": 1, "profile": "figure", "title": "A scatter of 100,000 rows",
        "description": "x in seconds, y in metres.", "size": [640, 360],
        "layers": {"main": {"order": "a0"}}, "items": Value::Object(items)});
    match doc {
        Value::Object(map) => map,
        _ => Map::new(),
    }
}

fn items_of(doc: &Map<String, Value>) -> Map<String, Value> {
    doc.get("items")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default()
}

fn timed<F: FnMut() -> Result<Value, String>>(target: Duration, mut once: F) -> Value {
    let mut reps: u64 = 0;
    let mut spent = Duration::ZERO;
    let mut last = Value::Null;
    while reps == 0 || spent < target {
        let started = Instant::now();
        let out = once();
        spent += started.elapsed();
        reps += 1;
        match out {
            Ok(v) => last = v,
            Err(why) => return json!({"ok": false, "blocked": why}),
        }
    }
    let mut out = json!({"ok": true, "reps": reps, "ms": spent.as_secs_f64() * 1_000.0});
    if let Value::Object(fields) = last {
        for (k, v) in fields {
            out[k.as_str()] = v;
        }
    }
    out
}

#[cfg(feature = "value")]
fn value(target: Duration) -> Value {
    use deep_canvas_marks::data::holds::{holds, Walk};
    use deep_canvas_marks::data::BoundRows;
    use deep_canvas_marks::scene::bound_rows;
    let doc = document(true);
    let items = items_of(&doc);
    let record = Record::default();
    let unbound = BoundRows::new();
    timed(target, || {
        let readings = bound_rows(&doc, &record);
        let bound = readings.get(SET).unwrap_or(&unbound);
        let item = items.get(SET).ok_or("the document holds no set")?;
        match holds(SET, item, &items, bound, Walk::Reading) {
            Some(Ok((held, stops))) => {
                Ok(json!({"text": black_box(held.text()), "stops": stops.len()}))
            }
            Some(Err(refused)) => Err(format!("the set's value was refused: {refused:?}")),
            None => Err("the set holds no value".to_string()),
        }
    })
}

#[cfg(not(feature = "value"))]
fn value(_: Duration) -> Value {
    json!({"ok": false, "blocked": "this probe was built without its value mode"})
}

fn drawn(target: Duration) -> Value {
    let doc = document(false);
    let items = items_of(&doc);
    let palette: Palette = [
        ("ground".to_string(), [255u8, 255, 255]),
        ("ink".to_string(), [0u8, 0, 0]),
    ]
    .into();
    let record = Record::default();
    timed(target, || match frame(&doc, &items, &palette, &record, 1.0) {
        Ok(f) => Ok(json!({"layers": black_box(f).layers.len()})),
        Err(refused) => Err(format!("the frame was refused: {refused:?}")),
    })
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().collect();
    let mode = args.get(1).map(String::as_str).unwrap_or("");
    let ms: u64 = args.get(2).and_then(|a| a.parse().ok()).unwrap_or(400);
    let target = Duration::from_millis(ms);
    let mut out = match mode {
        "value" => value(target),
        "frame" => drawn(target),
        _ => json!({"ok": false, "blocked": format!("unknown mode {mode:?}: value or frame")}),
    };
    out["mode"] = json!(mode);
    println!("{out}");
    ExitCode::SUCCESS
}
