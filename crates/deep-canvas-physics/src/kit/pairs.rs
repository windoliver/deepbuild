use serde_json::{json, Value};

use super::fixtures::{dynamic, fixture, floor, material, world, G};
use super::{Fixture, Measure, Tolerance};

const SPEED: f64 = 5.0;
const SLIDE_STEPS: u64 = 1440;
const BOXES: [(&str, f64, f64); 3] = [("a", 0.3, -3.0), ("b", 0.05, 0.0), ("c", 0.5, 3.0)];

fn slide_world(rows: Value) -> Value {
    let mut bodies = json!({"floor": floor("f")});
    let mut materials = json!({"f": material(0.5, 0.0)});
    for (id, _, z) in BOXES {
        materials[id] = json!({"friction": 0.5, "restitution": 0, "density": 1});
        let speed = json!({"velocity": {"linear": [SPEED, 0, 0]}});
        bodies[id] = dynamic("box", id, [-15.0, 0.5, z], speed);
    }
    world(
        json!({"combine": {"friction": "geometric", "restitution": "max"},
                 "contact_materials": materials, "contact_pairs": rows,
                 "shapes": {"box": {"kind": "box", "half": [0.5, 0.5, 0.5]}, "floor": {"kind": "box", "half": [30, 0.1, 10]}},
                 "bodies": bodies}),
    )
}

fn slide_rows() -> Value {
    json!([{"between": ["a", "f"], "friction": 0.3}, {"between": ["b", "f"], "friction": 0.05}])
}

fn slides() -> Vec<Fixture> {
    let each = BOXES.iter().map(|&(id, mu, _)| {
        fixture(
            format!("contact_pair_slide_{id}_f"),
            slide_world(slide_rows()),
            SLIDE_STEPS,
            Measure::Travel {
                body: id,
                step: SLIDE_STEPS as usize,
            },
            SPEED * SPEED / (2.0 * mu * G),
            Tolerance::Relative(0.01),
        )
    });
    each.collect()
}

fn bounce(name: &str, row: Value, answer: f64, tolerance: Tolerance) -> Fixture {
    let w = world(
        json!({"combine": {"friction": "geometric", "restitution": "max"},
                         "contact_materials": {"a": material(0.5, 0.0), "f": material(0.5, 0.0)},
                         "contact_pairs": [row],
                         "shapes": {"ball": {"kind": "sphere", "radius": 0.1}, "floor": {"kind": "box", "half": [10, 0.1, 10]}},
                         "bodies": {"floor": floor("f"), "ball": dynamic("ball", "a", [0.0, 1.1, 0.0], json!({}))}}),
    );
    let apex = Measure::Apex {
        body: "ball",
        base: 0.1,
    };
    fixture(name, w, 240, apex, answer, tolerance)
}

pub fn all() -> Vec<Fixture> {
    let mut out = slides();
    let given = json!({"between": ["a", "f"], "restitution": 0.5});
    let friction = json!({"between": ["a", "f"], "friction": 0.3});
    out.push(bounce(
        "contact_pair_bounce_a_f",
        given,
        0.25,
        Tolerance::Relative(0.03),
    ));
    out.push(bounce(
        "contact_pair_no_bounce_a_f",
        friction,
        0.0,
        Tolerance::M(0.001),
    ));
    out.push(super::small::stack_beside_rows());
    out
}
