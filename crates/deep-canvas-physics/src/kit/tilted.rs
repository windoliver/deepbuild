use serde_json::json;

use super::fixtures::{dynamic, fixture, material, world};
use super::{Fixture, Measure, Tolerance};
use deep_canvas::ops;

pub fn cross_coupling() -> Fixture {
    let (a, b, c) = (0.055, -0.045, 0.1);
    let angular_impulse = 1.0 / 120.0;
    let w = world(json!({
        "gravity": [0, 0, 0],
        "contact_materials": {"m": material(0.0, 0.0)},
        "shapes": {"box": {"kind": "box", "half": [0.1, 0.1, 0.1]}},
        "bodies": {"tilted": dynamic("box", "m", [0.0; 3], json!({"mass": 1, "inertia": [a, a, c, b, 0, 0]}))},
        "inputs": {"poke": {"kind": "poke", "targets": ["tilted"]}}}));
    let det = a * a - b * b;
    let spin = [a * angular_impulse / det, -b * angular_impulse / det];
    let answer = ops::deg(ops::sqrt(spin[0] * spin[0] + spin[1] * spin[1]));
    let measure = Measure::Spin {
        body: "tilted",
        step: 1,
    };
    let mut f = fixture(
        "tilted_cross_coupling",
        w,
        1,
        measure,
        answer,
        Tolerance::Relative(0.01),
    );
    f.track = json!([{"step": 0, "kind": "poke", "target": "tilted",
                      "data": {"point": [0, 0.5, 0], "impulse": [0, 0, 2.0 * angular_impulse]}}]);
    f
}
