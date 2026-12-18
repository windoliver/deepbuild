use serde_json::json;

use super::super::*;

fn column(values: &[f64]) -> Value {
    let bytes: Vec<u8> = values.iter().flat_map(|v| v.to_le_bytes()).collect();
    json!({"dtype": "f64", "len": values.len(), "data": deep_canvas::base64::encode(&bytes)})
}

fn chart(scale: Option<Value>) -> Value {
    let times: Vec<f64> = (0..40).map(f64::from).collect();
    let heights: Vec<f64> = times.iter().map(|t| (t * 0.4).sin()).collect();
    let mut doc = json!({
        "size": [320, 200],
        "layers": {"main": {"order": "a0"}},
        "items": {
            "x": {"kind": "scale@1", "layer": "main", "order": "a0",
                  "params": {"domain": [0, 10], "range": [20, 120], "nice": false}},
            "axis": {"kind": "axis@1", "layer": "main", "order": "a1",
                     "params": {"scale": "x", "side": "bottom", "at": 40, "title": "Days"},
                     "at": {"pos": [10, 20, 0]}},
            "points": {"kind": "marks@1", "layer": "main", "order": "a2",
                       "params": {"mark": "point", "n": 3, "key": "day",
                                  "columns": {"day": column(&[3.0, 5.0, 7.0])},
                                  "encode": {"x": {"column": "day", "scale": "x"}, "y": 30, "size": 8},
                                  "paint": {"fill": {"role": "ink"}}},
                       "at": {"pos": [30, 50, 0]}},
            "line": {"kind": "series@1", "layer": "main", "order": "a3",
                     "params": {"box": [0, 0, 80, 30], "t": column(&times), "v": column(&heights),
                                "role": "ink"},
                     "at": {"pos": [100, 75, 0]}},
            "words": {"kind": "text@1", "layer": "main", "order": "a4",
                      "params": {"text": "Scaled twice", "size": 12,
                                 "halo": [{"width": 1, "role": "muted"}],
                                 "paint": {"fill": {"role": "ink"}}},
                      "at": {"pos": [60, 60, 0]}},
        },
    });
    if let Some(scale) = scale {
        for id in ["axis", "points", "line", "words"] {
            doc["items"][id]["at"]["scale"] = scale.clone();
        }
    }
    doc
}

fn drawn(doc: &Value) -> Frame {
    let doc = doc.as_object().unwrap();
    let palette: Palette = [
        ("ground".to_string(), [255, 255, 255]),
        ("ink".to_string(), [0, 0, 0]),
        ("muted".to_string(), [128, 128, 128]),
    ]
    .into();
    frame(
        doc,
        doc["items"].as_object().unwrap(),
        &palette,
        &Record::default(),
        1.0,
    )
    .unwrap()
}

fn halo_widths(doc: &Value) -> Vec<f64> {
    let frame = drawn(doc);
    let scopes = (frame.layers.iter().flat_map(|l| &l.marks)).flat_map(|d| &d.scopes);
    let mut widths: Vec<f64> = scopes
        .filter_map(|s| match s {
            Scope::Opacity {
                effect: Some(e), ..
            } => match e.paint.as_deref() {
                Some(crate::fx::Part::Halo(h)) => Some(h.width),
                _ => None,
            },
            _ => None,
        })
        .collect();
    widths.dedup();
    widths
}

fn extents_of(doc: &Value, item: &str) -> Vec<[f64; 4]> {
    let frame = drawn(doc);
    let extents: Vec<[f64; 4]> = (frame.layers.iter().flat_map(|l| &l.marks))
        .filter(|d| d.mark.item() == item || d.mark.item().starts_with(&format!("{item}#")))
        .map(|d| d.extent())
        .collect();
    assert!(!extents.is_empty(), "{item} draws");
    extents
}

fn doubled_about(at: [f64; 2], [x, y, w, h]: [f64; 4]) -> [f64; 4] {
    [
        at[0] + 2.0 * (x - at[0]),
        at[1] + 2.0 * (y - at[1]),
        2.0 * w,
        2.0 * h,
    ]
}

#[test]
fn an_item_s_own_scale_grows_text_an_axis_a_series_and_marks_about_its_position() {
    let plain = chart(None);
    let scaled = chart(Some(json!([2, 2, 1])));
    for (item, at) in [
        ("axis", [10.0, 20.0]),
        ("points", [30.0, 50.0]),
        ("line", [100.0, 75.0]),
        ("words", [60.0, 60.0]),
    ] {
        let want: Vec<[f64; 4]> = (extents_of(&plain, item).into_iter())
            .map(|e| doubled_about(at, e))
            .collect();
        let got = extents_of(&scaled, item);
        assert_eq!(got.len(), want.len(), "{item} draws as many marks");
        for (g, w) in got.iter().zip(&want) {
            assert!(
                g.iter().zip(w).all(|(a, b)| (a - b).abs() <= 0.5),
                "{item} at scale 2 draws {g:?}, not {w:?}"
            );
        }
    }
}

#[test]
fn a_text_s_halo_grows_with_its_own_scale() {
    assert_eq!(halo_widths(&chart(None)), vec![1.0]);
    assert_eq!(halo_widths(&chart(Some(json!([2, 2, 1])))), vec![2.0]);
}
