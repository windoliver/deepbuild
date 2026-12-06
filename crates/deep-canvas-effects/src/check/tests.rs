use serde_json::{json, Value};

use super::read_and_check;
use crate::graph::Class;

fn answering(light: Value) -> Value {
    json!({"id": "cel", "kind": "material", "origin": "composed", "about": "A response.",
        "steps": {}, "outputs": {}, "cost": {"ns_per_px": 50}, "light": light})
}

fn response(first: Value) -> Value {
    json!({"steps": {"d": first, "c": {"op": "mul@1", "args": {"a": "radiance", "b": "d"}}},
        "outputs": {"radiance": "c"}})
}

#[test]
fn a_light_response_counts_once_for_each_light_a_cluster_holds() {
    let ndl = json!({"op": "dot@1", "args": {"a": "n", "b": "l"}});
    let c = read_and_check(&answering(response(ndl))).expect("it checks");
    let light = &c.responses["light"];
    assert!(light.estimate > 0.0);
    let lights = deep_canvas_scene3d::light::SHADED as f64;
    assert_eq!(c.estimate, light.estimate * lights);
    assert_eq!(c.class, Class::SameMachine);
}

#[test]
fn a_light_response_takes_no_derivative() {
    let ddx = json!({"op": "ddx@1", "args": {"x": "shadow"}});
    let issues = read_and_check(&answering(response(ddx))).unwrap_err();
    assert_eq!(issues[0].reason, Some("derivative_in_divergent_flow"));
    assert_eq!(issues[0].path.as_deref(), Some("light"));
}

fn counter(ty: &str, by: Value) -> Value {
    json!({"id": "count", "kind": "compute", "origin": "composed", "about": "A count each step.",
        "inputs": {"prev": {"type": ty, "count": 64, "range": [-1000, 1000], "from": {"storage": {"op": "count", "output": "state", "step": "previous"}}}},
        "steps": {"e": {"op": "element@1"}, "x": {"op": "read@1", "args": {"buf": "prev", "i": "e"}},
            "n": {"op": "add@1", "args": {"a": "x", "b": by}}, "w": {"op": "write@1", "args": {"buf": "state", "i": "e", "v": "n"}}},
        "outputs": {"state": {"storage": {"type": ty, "count": 64}, "carry": {"every": 60, "budget": 65536}}},
        "elements": 64, "workgroup": 64, "stepped": {"rate": 120}, "cost": {"ns_per_element": 1}})
}

#[test]
fn a_stepped_operator_carries_the_class_of_its_steps() {
    let whole = read_and_check(&counter("i32", json!(3))).expect("the integer counter checks");
    assert_eq!(whole.class, Class::Exact);
    let float = read_and_check(&counter("f32", json!(0.5))).expect("the float counter checks");
    assert_eq!(float.class, Class::SameMachine);
}
