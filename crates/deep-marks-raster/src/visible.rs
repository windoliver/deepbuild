use serde_json::{json, Value};

pub const VISIBLE_ROWS: usize = 200;

pub fn visible(boxes: Vec<(String, [f64; 4])>, scale: f64, size: [u16; 2]) -> Value {
    let (w, h) = (f64::from(size[0]), f64::from(size[1]));
    let mut rows: Vec<(String, [f64; 4])> = boxes
        .into_iter()
        .map(|(id, b)| (id, b.map(|v| v * scale)))
        .filter(|(_, b)| b[0] < w && b[1] < h && b[0] + b[2] > 0.0 && b[1] + b[3] > 0.0)
        .collect();
    rows.sort_by(|a, b| a.0.cmp(&b.0));
    rows.truncate(VISIBLE_ROWS);
    Value::Array(
        rows.into_iter()
            .map(|(id, b)| json!({"id": id, "box": b}))
            .collect(),
    )
}
