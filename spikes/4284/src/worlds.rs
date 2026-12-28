use serde_json::{json, Map, Value};

pub const STEP_RATE: f64 = 120.0;
pub const EVERY: u64 = 60;

fn world(capacity: Value, parts: Value) -> Value {
    let mut w = json!({"kind": "physics.world@1", "dimensions": 3, "step_rate": STEP_RATE, "substeps": 4,
                       "gravity": [0, -9.81, 0], "mode": "dynamic", "capacity": capacity,
                       "checkpoint": {"every": EVERY},
                       "contact_materials": {"m": {"friction": 0.5, "restitution": 0, "density": 1000}}});
    for (k, v) in parts.as_object().into_iter().flatten() {
        w[k] = v.clone();
    }
    w
}

fn body(shape: &str, pos: [f64; 3], extra: Value) -> Value {
    let mut b = json!({"kind": "dynamic", "shapes": [{"shape": shape, "contact_material": "m"}],
                       "pose": {"pos": pos}, "sleep": false});
    for (k, v) in extra.as_object().into_iter().flatten() {
        b[k] = v.clone();
    }
    b
}

fn floor(half: f64) -> (Value, Value) {
    (
        json!({"kind": "box", "half": [half, 0.1, half]}),
        json!({"kind": "static", "shapes": [{"shape": "floor", "contact_material": "m"}], "pose": {"pos": [0, -0.1, 0]}}),
    )
}

pub fn cart(copy: u32) -> Value {
    let tilt: f64 = 2.0;
    let r = tilt.to_radians();
    let pole = [-0.5 * r.sin(), 1.1 + 0.5 * r.cos(), 0.0];
    world(
        json!({"bodies": 4, "shapes": 4, "joints": 4, "contacts": 16, "particles": 0}),
        json!({
            "shapes": {"cart": {"kind": "box", "half": [0.25, 0.1, 0.15]}, "pole": {"kind": "box", "half": [0.025, 0.5, 0.025]}},
            "bodies": {
                "cart": body("cart", [0.0, 1.0, 0.0], json!({"velocity": {"linear": [0.001 * f64::from(copy), 0, 0]}})),
                "pole": body("pole", pole, json!({"pose": {"pos": pole, "rot": [0, 0, tilt]}}))
            },
            "joints": {
                "rail": {"kind": "slider", "a": "world", "b": "cart",
                         "frame_a": {"anchor": [0, 1, 0], "axis": [1, 0, 0]}, "frame_b": {"anchor": [0, 0, 0], "axis": [1, 0, 0]}},
                "pin": {"kind": "hinge", "a": "cart", "b": "pole",
                        "frame_a": {"anchor": [0, 0.1, 0], "axis": [0, 0, 1]}, "frame_b": {"anchor": [0, -0.5, 0], "axis": [0, 0, 1]}}
            }
        }),
    )
}

pub fn figure(copy: u32) -> Value {
    let (floor_shape, floor_body) = floor(20.0);
    let lean = 0.01 + 1e-5 * f64::from(copy);
    let (mut bodies, mut joints) = (Map::new(), Map::new());
    bodies.insert("floor".into(), floor_body);
    let link = |i: usize| format!("link_{i:02}");
    for i in 0..30 {
        let pos = [lean * i as f64, 0.2 + 0.3 * i as f64, 0.0];
        bodies.insert(link(i), body("link", pos, json!({})));
        if i > 0 {
            joints.insert(
                format!("joint_{i:02}"),
                json!({"kind": "ball", "a": link(i - 1), "b": link(i),
                       "frame_a": {"anchor": [0, 0.15, 0]}, "frame_b": {"anchor": [0, -0.15, 0]}}),
            );
        }
    }
    world(
        json!({"bodies": 32, "shapes": 32, "joints": 32, "contacts": 256, "particles": 0}),
        json!({"shapes": {"floor": floor_shape, "link": {"kind": "capsule", "half_height": 0.1, "radius": 0.05}},
               "bodies": bodies, "joints": joints}),
    )
}

pub fn boxes(copy: u32) -> Value {
    let (floor_shape, floor_body) = floor(10.0);
    let mut bodies = Map::new();
    bodies.insert("floor".into(), floor_body);
    for i in 0..800 {
        let (row, col) = ((i / 20) as f64, (i % 20) as f64);
        let nudge = if i == 0 { 1e-5 * f64::from(copy) } else { 0.0 };
        let pos = [-2.85 + 0.3 * col + nudge, 0.1, -5.85 + 0.3 * row];
        bodies.insert(format!("box_{i:03}"), body("box", pos, json!({})));
    }
    world(
        json!({"bodies": 801, "shapes": 801, "joints": 0, "contacts": 4096, "particles": 0}),
        json!({"shapes": {"floor": floor_shape, "box": {"kind": "box", "half": [0.1, 0.1, 0.1]}}, "bodies": bodies}),
    )
}

pub fn kit(name: &str, copy: u32) -> Option<Value> {
    let f = deep_canvas_physics::kit::all().into_iter().find(|f| f.name == name)?;
    let mut w = f.world;
    let bodies = w["bodies"].as_object_mut()?;
    let moving = bodies.iter_mut().find(|(_, b)| b["kind"] == "dynamic")?.1;
    let pos = moving["pose"]["pos"].as_array_mut()?;
    pos[2] = json!(1e-6 * f64::from(copy));
    Some(w)
}

pub fn named(name: &str, copy: u32) -> Option<Value> {
    match name {
        "cart" => Some(cart(copy)),
        "figure" => Some(figure(copy)),
        "boxes" => Some(boxes(copy)),
        other => kit(other, copy),
    }
}
