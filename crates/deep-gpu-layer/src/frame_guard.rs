use serde_json::{json, Value};

pub const COLORS: usize = 32;
pub const OFF_MODAL: f64 = 0.05;
pub const WRITTEN: f64 = 0.9;

pub struct Held {
    pub colors: usize,
    pub off_modal: f64,
}

pub fn held(pixels: &[u8]) -> Held {
    let mut counts = std::collections::HashMap::<[u8; 4], u32>::new();
    for p in pixels.as_chunks::<4>().0 {
        *counts.entry(*p).or_default() += 1;
    }
    let total = (pixels.len() / 4).max(1) as f64;
    let modal = counts.values().copied().max().unwrap_or(0);
    Held {
        colors: counts.len(),
        off_modal: (total - f64::from(modal)) / total,
    }
}

pub fn written(frame: &[u8], empty: &[u8]) -> f64 {
    let pairs = frame
        .as_chunks::<4>()
        .0
        .iter()
        .zip(empty.as_chunks::<4>().0);
    let total = (frame.len() / 4).max(1) as f64;
    pairs.filter(|(a, b)| a != b).count() as f64 / total
}

pub fn reading(frame: &[u8], written: f64, declared: f64) -> Value {
    let h = held(frame);
    let fails: Vec<&str> = [
        ("colors", h.colors < COLORS),
        ("off_modal", h.off_modal < OFF_MODAL),
        ("written", written < declared),
    ]
    .into_iter()
    .filter_map(|(name, under)| under.then_some(name))
    .collect();
    json!({
        "colors": h.colors,
        "off_modal": h.off_modal,
        "written": written,
        "written_share": declared,
        "fails": fails,
    })
}

pub fn emptied(doc: &Value) -> Value {
    let mut empty = doc.clone();
    for item in empty["items"]
        .as_object_mut()
        .into_iter()
        .flat_map(|m| m.values_mut())
    {
        let camera = item["kind"]
            .as_str()
            .is_some_and(|k| k.starts_with("camera@"));
        if !camera {
            item["visible"] = json!(false);
        }
    }
    empty
}

#[cfg(test)]
mod tests {
    use super::*;

    fn frame(colors: &[[u8; 4]], n: usize) -> Vec<u8> {
        (0..n).flat_map(|i| colors[i % colors.len()]).collect()
    }

    #[test]
    fn a_flat_frame_falls_under_the_golden_floor() {
        let flat = frame(&[[9, 9, 9, 255]], 100);
        let r = reading(
            &flat,
            written(&flat, &frame(&[[0, 0, 0, 255]], 100)),
            WRITTEN,
        );
        assert_eq!(r["colors"], 1);
        assert_eq!(r["fails"], json!(["colors", "off_modal"]));
    }

    #[test]
    fn a_tenth_written_falls_under_the_full_screen_share() {
        let colors: Vec<[u8; 4]> = (0..64).map(|i| [i, 255 - i, i / 2, 255]).collect();
        let full = frame(&colors, 1000);
        let mut tenth = frame(&[[0, 0, 0, 255]], 1000);
        tenth[..400].copy_from_slice(&full[..400]);
        let empty = frame(&[[0, 0, 0, 255]], 1000);
        let low = reading(&tenth, written(&tenth, &empty), WRITTEN);
        assert!((low["written"].as_f64().unwrap() - 0.1).abs() < 1e-9);
        assert_eq!(low["fails"], json!(["written"]));
        assert_eq!(
            reading(&full, written(&full, &empty), WRITTEN)["fails"],
            json!([])
        );
    }
}
