use deep_canvas::registry::{BuildSet, Registry};
use deep_canvas::schedule::{default_view, Options, Scheduler, Session};
use serde_json::{json, Value};

use crate::modules::{data, look, marks2d, text, tokens, Drawing};
use crate::scene::{Mark, Palette};

fn text_item(id: &str, size: f64, at: Value) -> Value {
    json!({"id": id, "kind": "text@1", "layer": "main", "name": id, "order": "a0", "at": at,
           "params": {"text": "Baseline", "size": size, "paint": {"fill": {"role": "ink"}}}})
}

fn origins_y(scale: f64, size: f64) -> (f64, f64) {
    let mut registry = Registry::new(BuildSet::R1);
    for m in [text(), look(), data(), marks2d()] {
        registry = registry.with(m);
    }
    let sealed = registry.seal().expect("seals");
    let doc = json!({"format": 1, "profile": "film", "title": "Baselines", "description": "d", "size": [400, 200],
    "layers": {"main": {"writer": "agent:t", "title": "Main", "order": "a0"}},
    "items": {
        "a": text_item("a", 12.0, json!({"pos": [20, 60, 0], "scale": [scale, scale, 1]})),
        "b": text_item("b", size, json!({"pos": [0, 0, 0],
            "place": {"beside": "a", "side": "e", "gap": 10, "align": "baseline"}})),
    }});
    let mut s = Scheduler::new(&sealed, Options::default());
    let palette: Palette = [
        ("ground".to_string(), [255, 255, 255]),
        ("ink".to_string(), [0, 0, 0]),
    ]
    .into();
    let mut session = Session::new(0, tokens(&palette));
    session.load(&mut s, &doc);
    session.frame(&mut s, 0, &default_view(&doc));
    let drawing = session
        .value(&s, "marks2d.frame", None)
        .and_then(|v| v.as_typed::<Drawing>())
        .expect("a drawing");
    let y = |id: &str| {
        (drawing.frame.layers.iter().flat_map(|l| &l.marks))
            .find_map(|d| match &d.mark {
                Mark::Text { item, origin, .. } if item == id => Some(origin[1]),
                _ => None,
            })
            .expect("the text draws")
    };
    (y("a"), y("b"))
}

#[test]
fn a_text_aligned_by_baseline_to_a_scaled_text_meets_its_grown_baseline() {
    let (a, b) = origins_y(1.0, 12.0);
    assert_eq!(a, b, "two equal texts share their origin's row");
    let (a, b) = origins_y(2.0, 24.0);
    assert!(
        (a - b).abs() <= 1.0,
        "a text at size 24 sits on the baseline of one at size 12 grown twice: origins {a} and {b}"
    );
}
