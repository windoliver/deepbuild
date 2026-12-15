use serde_json::{json, Map, Value};

use crate::refused;

pub fn crosshair(doc: &Map<String, Value>, item: &str, x: f64) -> Value {
    let run = || -> Result<Value, Value> {
        let s = doc
            .get("items")
            .and_then(|i| i.get(item))
            .filter(|i| i["kind"] == "series@1")
            .ok_or_else(|| refused("ref_unresolved", "item"))?;
        let d = deep_canvas_marks::data::decimated(item, s, deep_canvas_marks::data::Decimate::M4)
            .map_err(|r| refused(r.code, &r.path))?;
        let b = &s["params"]["box"];
        let pos = s
            .pointer("/at/pos/0")
            .and_then(Value::as_f64)
            .unwrap_or(0.0);
        let (bx, bw) = (
            b[0].as_f64().unwrap_or(0.0) + pos,
            b[2].as_f64().unwrap_or(0.0),
        );
        let (t0, t1) = d.window;
        let at = t0 + (x - bx) / bw.max(f64::MIN_POSITIVE) * (t1 - t0);
        let row = d.nearest(at).ok_or_else(|| refused("out_of_range", "x"))?;
        Ok(json!({"ok": true, "row": row, "t": d.t[row], "v": d.v[row]}))
    };
    match run() {
        Ok(v) | Err(v) => v,
    }
}
