//! #1977: a driver that calls `ease(name, x)`, on the closed function list drivers share, reads
//! its first argument as the ease's name, not as a var it must declare.

use deep_canvas_motion::eval::{items, Validity};
use deep_canvas_motion::program::Program;
use serde_json::json;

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
    // in_out_cubic is 4u³ below a half and 1 − (−2u + 2)³ ÷ 2 above.
    let want = [100.0 * 4.0 * 0.25f64.powi(3), 50.0, 100.0];
    for (got, want) in x.iter().zip(want) {
        assert!((got - want).abs() < 1e-9, "x {x:?}, want {want}");
    }
}
