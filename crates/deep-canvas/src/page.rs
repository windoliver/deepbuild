use serde_json::{Map, Value};

use crate::grammar::{UnitContext, UnitLiteral};

const MM_PER_INCH: f64 = 25.4;
const PT_PER_INCH: f64 = 72.0;

const WORDS: [&str; 13] = [
    "text", "template", "label", "title", "caption", "name", "notes", "alt", "runs", "columns",
    "graph", "copy", "page",
];

pub fn named_size(name: &str) -> Option<[f64; 2]> {
    match name {
        "a4" => Some([210.0, 297.0]),
        "a3" => Some([297.0, 420.0]),
        "a2" => Some([420.0, 594.0]),
        "letter" => Some([8.5 * MM_PER_INCH, 11.0 * MM_PER_INCH]),
        _ => None,
    }
}

pub fn mm_of(v: &Value) -> Option<f64> {
    match v {
        Value::Number(n) => n.as_f64(),
        Value::String(s) => literal_mm(s),
        _ => None,
    }
    .filter(|x| x.is_finite())
}

fn literal_mm(s: &str) -> Option<f64> {
    if let Some(points) = s.strip_suffix("pt") {
        return Some(literal_mm(&format!("{points}mm"))? * MM_PER_INCH / PT_PER_INCH);
    }
    let literal = UnitLiteral::parse(s).ok()?;
    let mm = literal.convert("mm", &UnitContext::default()).ok()?;
    Some(mm.to_f64())
}

pub fn size_mm(page: &Value) -> Option<[f64; 2]> {
    let size = match page.get("size") {
        None => named_size("a4"),
        Some(Value::String(s)) => named_size(s),
        Some(Value::Array(a)) if a.len() == 2 => Some([mm_of(&a[0])?, mm_of(&a[1])?]),
        Some(_) => None,
    }
    .filter(|s| s.iter().all(|x| *x > 0.0))?;
    match page.get("landscape") {
        None | Some(Value::Bool(false)) => Some(size),
        Some(Value::Bool(true)) => Some([size[0].max(size[1]), size[0].min(size[1])]),
        Some(_) => None,
    }
}

pub fn is_page(item: &Value) -> bool {
    item.get("kind").and_then(Value::as_str) == Some("frame@1")
        && item.pointer("/params/page").is_some_and(Value::is_object)
}

fn u_per_mm(frame: &Value) -> Option<f64> {
    let wide = frame.pointer("/params/box/2")?.as_f64()?;
    let [mm, _] = size_mm(frame.pointer("/params/page")?)?;
    Some(wide / mm).filter(|k| k.is_finite() && *k > 0.0)
}

pub fn scale_at(items: &Map<String, Value>, id: &str) -> Option<f64> {
    let mut at = id;
    for _ in 0..=items.len() {
        let item = items.get(at)?;
        if is_page(item) {
            return u_per_mm(item);
        }
        at = item.get("parent")?.as_str()?;
    }
    None
}

pub fn lower(items: &mut Map<String, Value>) {
    if !items.values().any(is_page) {
        return;
    }
    let scales: Vec<(String, f64)> = items
        .keys()
        .filter_map(|id| Some((id.clone(), scale_at(items, id)?)))
        .collect();
    for (id, scale) in scales {
        for field in ["params", "at"] {
            if let Some(v) = items.get_mut(&id).and_then(|i| i.get_mut(field)) {
                lower_lengths(v, scale);
            }
        }
    }
}

fn lower_lengths(value: &mut Value, u_per_mm: f64) {
    match value {
        Value::String(s) => {
            let printed = s.ends_with("mm") || s.ends_with("pt");
            if let Some(mm) = literal_mm(s).filter(|_| printed) {
                *value = serde_json::json!(mm * u_per_mm);
            }
        }
        Value::Array(list) => list.iter_mut().for_each(|v| lower_lengths(v, u_per_mm)),
        Value::Object(map) => map
            .iter_mut()
            .filter(|(key, _)| !WORDS.contains(&key.as_str()))
            .for_each(|(_, v)| lower_lengths(v, u_per_mm)),
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn items(wide: f64) -> Map<String, Value> {
        json!({
            "sheet": {"kind": "frame@1", "params": {"box": [0, 0, wide, wide / 297.0 * 210.0],
                "page": {"size": "a4", "landscape": true, "margin": "10mm"}}},
            "inner": {"kind": "frame@1", "parent": "sheet", "params": {"box": [0, 0, 40, 40],
                "paint": {"stroke": {"width": "0.5mm"}}}},
            "words": {"kind": "text@1", "parent": "inner", "at": {"pos": ["20mm", 7, 0]},
                "params": {"text": "9pt", "size": "9pt", "box": {"w": "40mm"}}},
            "loose": {"kind": "text@1", "params": {"text": "x", "size": "9pt"}}
        })
        .as_object()
        .cloned()
        .unwrap()
    }

    #[test]
    fn a_length_on_a_page_takes_that_pages_own_scale_and_words_stay_words() {
        for scale in [4.0, 10.0] {
            let mut items = items(297.0 * scale);
            lower(&mut items);
            let words = &items["words"];
            assert_eq!(words["at"]["pos"], json!([20.0 * scale, 7, 0]));
            assert_eq!(words["params"]["box"]["w"], json!(40.0 * scale));
            assert_eq!(words["params"]["text"], "9pt");
            let size = words["params"]["size"].as_f64().unwrap();
            assert!((size - 3.175 * scale).abs() < 1e-9, "{size}");
            assert_eq!(
                items["inner"]["params"]["paint"]["stroke"]["width"],
                json!(0.5 * scale)
            );
            assert_eq!(items["sheet"]["params"]["page"]["margin"], "10mm");
            assert_eq!(items["loose"]["params"]["size"], "9pt");
        }
    }

    #[test]
    fn a_page_size_is_a_name_or_two_lengths_its_longer_side_across_when_landscape() {
        let size = |v: Value| size_mm(&v);
        assert_eq!(
            size(json!({"size": "a3", "landscape": true})),
            Some([420.0, 297.0])
        );
        assert_eq!(size(json!({"size": ["10cm", 50]})), Some([100.0, 50.0]));
        for sides in [[100, 50], [50, 100]] {
            let page = json!({"size": sides, "landscape": true});
            assert_eq!(size(page), Some([100.0, 50.0]), "{sides:?} mm, landscape");
        }
        assert_eq!(size(json!({"size": "a9"})), None);
        assert_eq!(size(json!({"size": [0, 50]})), None);
    }
}
