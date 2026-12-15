use serde_json::{json, Map, Value};

pub fn frame_color(input: &Value) -> bool {
    let t = &input["from"]["texture"]["target"];
    input["type"] == "texture" && t["op"] == "core" && t["output"] == "color"
}

pub fn blend_in(g: &Value) -> Option<Value> {
    let blend = g["outputs"]["blend"].as_str().unwrap_or("replace");
    let (Some(steps), Some(inputs), Some(color)) = (
        g["steps"].as_object(),
        g["inputs"].as_object(),
        g["outputs"]["color"].as_str(),
    ) else {
        return None;
    };
    if g["kind"] != "pass" || !matches!(blend, "over" | "add" | "multiply" | "screen") {
        return None;
    }
    let mut steps = steps.clone();
    let mut inputs = inputs.clone();
    let fresh = |base: &str, steps: &Map<String, Value>, inputs: &Map<String, Value>| {
        let mut n = format!("blend_{base}");
        while steps.contains_key(&n) || inputs.contains_key(&n) {
            n.push('_');
        }
        n
    };
    let tex = match inputs.iter().find(|(_, i)| frame_color(i)) {
        Some((name, _)) => name.clone(),
        None => {
            let n = fresh("under", &steps, &inputs);
            inputs.insert(
                n.clone(),
                json!({"type": "texture", "from": {"texture": {"target": {"op": "core", "output": "color"}}}}),
            );
            n
        }
    };
    let mut step = |base: &str, op: &str, args: Value| {
        let id = fresh(base, &steps, &inputs);
        steps.insert(id.clone(), json!({"op": op, "args": args}));
        id
    };
    let d = if g["resolution"] == "full" {
        let px = step("px", "pixel@1", json!({}));
        step("d", "load@1", json!({"tex": tex, "ixy": px}))
    } else {
        let uv = step("uv", "screen_uv@1", json!({}));
        step("d", "sample@1", json!({"tex": tex, "uv": uv, "lod": 0.0}))
    };
    let keep = |step: &mut dyn FnMut(&str, &str, Value) -> String| {
        let sa = step("sa", "split@1", json!({"x": color, "pick": "w"}));
        step("keep", "sub@1", json!({"a": 1.0, "b": sa}))
    };
    let (over, under) = match blend {
        "over" => {
            let k = keep(&mut step);
            (
                color.to_string(),
                step("under", "mul@1", json!({"a": d, "b": k})),
            )
        }
        "add" => (color.to_string(), d),
        "multiply" => {
            let k = keep(&mut step);
            (
                step("over", "mul@1", json!({"a": color, "b": d})),
                step("under", "mul@1", json!({"a": d, "b": k})),
            )
        }
        _ => {
            let k = step("k", "sub@1", json!({"a": 1.0, "b": color}));
            (
                color.to_string(),
                step("under", "mul@1", json!({"a": d, "b": k})),
            )
        }
    };
    let out_id = step("out", "add@1", json!({"a": over, "b": under}));
    let mut out = g.clone();
    out["steps"] = Value::Object(steps);
    out["inputs"] = Value::Object(inputs);
    out["outputs"]["color"] = json!(out_id);
    out["outputs"]["blend"] = json!("replace");
    Some(out)
}
