use deep_canvas_motion::eval::{items, Validity};
use deep_canvas_motion::program::Program;
use serde_json::{json, Value};

const S: i64 = 705_600_000;

#[test]
fn a_driver_eases_its_var_through_the_named_ease() {
    let doc = json!({"format": 1, "id": "eased", "size": [400, 300], "layers": {"main": {"order": "a0"}},
        "transport": {"span": "4s"},
        "items": {"dot": {"id": "dot", "kind": "rect@1", "layer": "main", "params": {"box": [0, 0, 4, 4]}}},
        "drivers": {"x": {"target": "items/dot/at/pos/0", "expr": "100 * ease(in_out_cubic, t / 2)",
                          "vars": {"t": "time"}}}});
    let map = doc.as_object().expect("an object");
    let program = Program::compile(map).expect("a driver may call ease by name");
    let mut state = program.state();
    let mut x = Vec::new();
    for t in [S / 2, S, 2 * S] {
        program.evaluate_local(t, Validity::Full, &mut state);
        let out = items(map, &program, &state);
        x.push(out["dot"]["at"]["pos"][0].as_f64().expect("a number"));
    }
    let want = [100.0 * 4.0 * 0.25 * 0.25 * 0.25, 50.0, 100.0];
    for (got, want) in x.iter().zip(want) {
        assert!((got - want).abs() < 1e-9, "x {x:?}, want {want}");
    }
}

#[test]
fn a_lag_in_frames_is_read_at_the_documents_rate_however_it_is_written() {
    let follower_at_1s = |transport: Value| {
        let doc = json!({"format": 1, "id": "lagged", "size": [400, 300], "layers": {"main": {"order": "a0"}},
            "transport": transport,
            "items": {
                "lead": {"id": "lead", "kind": "rect@1", "layer": "main", "params": {"box": [0, 0, 4, 4]}},
                "dot": {"id": "dot", "kind": "rect@1", "layer": "main", "params": {"box": [0, 0, 4, 4]}}},
            "channels": {"run": {"target": "items/lead/at/pos/0", "type": "f32", "keys": {
                "k0": {"t": "0s", "value": 0, "interp": "linear"},
                "k1": {"t": "2s", "value": 120, "interp": "linear"}}}},
            "drivers": {"x": {"target": "items/dot/at/pos/0", "expr": "lag(lead, \"3f\")",
                              "vars": {"lead": "items/lead/at/pos/0"}}}});
        let map = doc.as_object().expect("an object");
        let program = Program::compile(map).unwrap_or_else(|why| panic!("{transport}: {why:?}"));
        let mut state = program.state();
        program.evaluate_local(S, Validity::Full, &mut state);
        let x = items(map, &program, &state)["dot"]["at"]["pos"][0].as_f64();
        x.expect("a number").round()
    };
    let rates = [json!([30, 1]), json!("30/1"), json!(30)];
    let at_30 = rates.map(|rate| follower_at_1s(json!({"span": "4s", "frame_rate": rate})));
    assert_eq!(at_30, [54.0; 3]);
    assert_eq!(follower_at_1s(json!({"span": "4s"})), 57.0);
}
