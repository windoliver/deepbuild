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

fn stepped_i32_tally(prev: Value, before_add: Value, a: &str, by: i64) -> Value {
    let mut steps = json!({"e": {"op": "element@1"}, "x": {"op": "read@1", "args": {"buf": "prev", "i": "e"}},
        "n": {"op": "add@1", "args": {"a": a, "b": by}},
        "w": {"op": "write@1", "args": {"buf": "state", "i": "e", "v": "n"}}});
    if let (Some(m), Value::Object(more)) = (steps.as_object_mut(), before_add) {
        m.extend(more);
    }
    json!({"id": "tally", "kind": "compute", "origin": "composed", "about": "An i32 tally each step.",
        "inputs": {"prev": prev}, "steps": steps,
        "outputs": {"state": {"storage": {"type": "i32", "count": 64}, "carry": {"every": 60, "budget": 65536}}},
        "elements": 64, "workgroup": 64, "stepped": {"rate": 120}, "cost": {"ns_per_element": 1}})
}

fn carried_i32(range: Option<[i64; 2]>) -> Value {
    let mut prev = json!({"type": "i32", "count": 64,
        "from": {"storage": {"op": "tally", "output": "state", "step": "previous"}}});
    if let Some(r) = range {
        prev["range"] = json!(r);
    }
    prev
}

#[test]
fn an_i32_add_whose_declared_range_can_still_leave_the_i32_range_is_refused() {
    let wide = stepped_i32_tally(carried_i32(Some([0, 2_147_483_520])), Value::Null, "x", 128);
    let issues = read_and_check(&wide).expect_err("the add can reach 2^31, one past i32::MAX");
    assert!(
        issues
            .iter()
            .any(|i| i.code == "operator.value" && i.step.as_deref() == Some("n")),
        "{issues:?}"
    );
}

#[test]
fn an_i32_add_after_a_guard_step_that_bounds_its_input_stays_exact() {
    let clamp = json!({"g": {"op": "clamp@1", "args": {"x": "x", "lo": -1000, "hi": 1000}}});
    let checked = read_and_check(&stepped_i32_tally(carried_i32(None), clamp, "g", 1000))
        .expect("the guarded tally checks");
    assert_eq!(checked.class, Class::Exact);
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

fn striped(steps: Value, outputs: Value) -> Value {
    json!({"id": "striped", "kind": "material", "origin": "composed", "about": "Stripes.",
        "steps": steps, "outputs": outputs, "cost": {"ns_per_px": 5000}})
}

#[test]
fn only_the_steps_that_feed_a_derivative_count_three_times_at_a_hit() {
    let noise = json!({"op": "noise@1", "args": {"p": "p", "seed": 1}});
    let steps = json!({"at": {"op": "position@1", "args": {"space": "world"}},
        "flat": {"op": "split@1", "args": {"x": "at", "pick": "xy"}},
        "p": {"op": "clamp@1", "args": {"x": "flat", "lo": -100, "hi": 100}},
        "a": noise, "b": noise, "w": {"op": "fwidth@1", "args": {"x": "a"}},
        "c": {"op": "add@1", "args": {"a": "w", "b": "b"}}});
    let c = read_and_check(&striped(steps, json!({"roughness": "c"}))).expect("it checks");
    let beside: Vec<&str> = c.hit.beside.iter().map(String::as_str).collect();
    assert_eq!(beside, ["a", "at", "flat", "p"]);
    assert!(
        c.hit.estimate > 1.9 * c.estimate && c.hit.estimate < 2.1 * c.estimate,
        "one of two equal noises runs three times: {} of {}",
        c.hit.estimate,
        c.estimate
    );
}

#[test]
fn a_view_step_is_found_through_the_repeat_a_discard_reads_and_not_beside_it() {
    let discarding = |body: Value, cond: &str| {
        json!({"at": {"op": "screen_uv@1"}, "x": {"op": "split@1", "args": {"x": "at", "pick": "x"}},
            "r": {"op": "repeat@1", "args": {"count": 2, "accumulate": {"n": {"type": "f32", "init": 0}}, "body": {"n": body}}},
            "hole": {"op": "lt@1", "args": {"a": cond, "b": 0.5}},
            "gone": {"op": "discard_if@1", "args": {"cond": "hole"}}})
    };
    let reads = |steps: Value| {
        let c = read_and_check(&striped(steps, json!({"alpha": "x"}))).expect("it checks");
        super::discard_reads_view(&c.op)
    };
    let add = |b: Value| json!({"op": "add@1", "args": {"a": "n", "b": b}});
    assert_eq!(
        reads(discarding(add(json!("x")), "r.n")).as_deref(),
        Some("screen_uv@1")
    );
    assert_eq!(reads(discarding(add(json!(0.25)), "r.n")), None);
}

#[test]
fn a_depth_offset_with_no_bound_is_refused_naming_it() {
    let steps = json!({"lift": {"op": "const@1", "args": {"value": 0.02, "type": "f32"}}});
    let mut op = striped(steps, json!({"depth_offset": "lift"}));
    let issues = read_and_check(&op).unwrap_err();
    assert_eq!(issues[0].code, "operator.depth_max_missing");
    op["depth_max"] = json!(0.05);
    assert_eq!(read_and_check(&op).unwrap().op.depth_max, Some(0.05));
}
