use std::collections::BTreeMap;

use deep_canvas::cost::{estimate, Coefficients, Terms};
use deep_canvas::registry::{BuildSet, Registry};
use serde_json::{json, Map, Value};

fn orbit_over_still_rects(still: usize) -> Value {
    let rect = || json!({"kind": "rect@1", "params": {"box": [0, 0, 1, 1]}});
    let mut items = Map::new();
    for i in 0..still {
        items.insert(format!("s{i}"), rect());
    }
    items.insert("spun".into(), rect());
    json!({
        "format": 1,
        "size": [100, 100],
        "items": items,
        "channels": {"spin": {"target": "items/spun/params/box/0", "type": "f32", "keys": {
            "k0": {"t": "0s", "value": 0, "interp": "linear"},
            "k1": {"t": "60s", "value": 360, "interp": "linear"}}}}
    })
}

#[test]
fn a_channel_driven_frame_charges_the_item_it_moves_and_not_the_still_ones() {
    let sealed = Registry::new(BuildSet::Full)
        .with(deep_canvas_motion::module::module())
        .seal()
        .expect("motion seals");
    let coefficients = Coefficients {
        fingerprint: Value::Null,
        build: Value::Null,
        terms: BTreeMap::from([(
            "core.fields".to_string(),
            Terms {
                ns_per_item: 1000.0,
                ..Terms::default()
            },
        )]),
        ..Coefficients::default()
    };
    let e = estimate(&orbit_over_still_rects(100), &sealed, &coefficients);
    let charged: Vec<&str> = e
        .items
        .iter()
        .filter(|i| i.cpu_ns > 0.0)
        .map(|i| i.id.as_str())
        .collect();
    assert_eq!(charged, ["spun"], "cpu {} ms", e.cpu_ms);
}
