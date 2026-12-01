use deep_canvas::schedule::{OpError, Val, View};
use serde_json::{json, Value};

use super::{fields_of, refused};

pub(super) fn is_line_series(_: &Value, _: &str, item: &Value) -> bool {
    let p = item.get("params");
    item.get("kind").and_then(Value::as_str) == Some("series@1")
        && p.and_then(|p| p.get("decimate")).and_then(Value::as_str) != Some("ohlc")
        && !p
            .and_then(|p| p.get("marks"))
            .and_then(Value::as_array)
            .is_some_and(|m| m.iter().any(|m| m == "candle"))
}

fn decimated_rows(v: &mut View<'_>, m4: crate::data::Decimate) -> Result<(), OpError> {
    let fields = fields_of(v)?;
    let id = v.id().unwrap_or_default();
    let how = match fields["params"]["decimate"].as_str() {
        Some("none") => crate::data::Decimate::None,
        _ => m4,
    };
    let d = crate::data::decimated(id, &fields, how).map_err(refused)?;
    let rows: Vec<u64> = d.rows().into_iter().map(|r| r as u64).collect();
    v.write("data.decimated", Val::typed(rows))
}

pub(super) fn decimate(v: &mut View<'_>) -> Result<(), OpError> {
    decimated_rows(v, crate::data::Decimate::M4)
}

pub(super) fn decimate_drops_last(v: &mut View<'_>) -> Result<(), OpError> {
    decimated_rows(v, crate::data::Decimate::DropsLast)
}

pub(super) fn decimated_board() -> Value {
    let le = |bytes: Vec<u8>| deep_canvas::base64::encode(&bytes);
    let t: Vec<u8> = (1..=12i64).flat_map(i64::to_le_bytes).collect();
    let v: Vec<u8> = (0..12)
        .map(|i| [0.5f32, 0.0, 1.0, 0.25][i % 4])
        .flat_map(f32::to_le_bytes)
        .collect();
    json!({
        "format": 1, "profile": "board", "seed": 399, "title": "Decimated",
        "description": "A line of twelve rows in three pixel columns, decimated by m4: the data module's decimation fixture.",
        "size": [320, 200],
        "items": {
            "line": {"id": "line", "kind": "series@1", "name": "Line", "order": "a0",
                     "params": {"t": {"dtype": "i64", "len": 12, "data": le(t)},
                                "v": {"dtype": "f32", "len": 12, "data": le(v)},
                                "window": [0, 12], "decimate": "m4", "bucket": "1px",
                                "marks": ["line"], "box": [20, 20, 3, 60]}}
        }
    })
}
