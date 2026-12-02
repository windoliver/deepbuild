use std::io::Read;

use deep_canvas::document::{check, check_in, CheckResult};
use deep_canvas::registry::{BuildSet, Registry, Sealed};
use deep_canvas_marks::path::Verb;
use deep_canvas_marks::scene::{frame_planted, Mark, Planted, Record, Type};
use serde_json::{json, Map, Value};

fn input() -> Value {
    let mut text = String::new();
    std::io::stdin().read_to_string(&mut text).expect("stdin is text");
    serde_json::from_str(&text).expect("stdin is one JSON value")
}

fn sealed_with_modules() -> Result<Sealed, String> {
    Registry::new(BuildSet::Full)
        .with(deep_canvas_marks::modules::text())
        .with(deep_canvas_marks::modules::look())
        .with(deep_canvas_marks::modules::marks2d())
        .with(deep_canvas_marks::modules::data())
        .with(deep_canvas_graph::module::module())
        .with(deep_canvas_motion::module::module())
        .with(deep_canvas_scene3d::module::module())
        .seal()
        .map_err(|e| format!("{e:?}"))
}

fn sealed_core_and_core_modules() -> Result<Sealed, String> {
    Registry::new(BuildSet::Core)
        .with(deep_canvas_marks::modules::text())
        .with(deep_canvas_marks::modules::look())
        .seal()
        .map_err(|e| format!("{e:?}"))
}

fn issues_of(result: &CheckResult) -> Value {
    json!({
        "ok": result.ok,
        "issues": result.issues.iter().map(|i| json!({
            "code": i.code, "severity": i.severity, "path": i.path, "what": i.what, "actual": i.actual,
        })).collect::<Vec<_>>(),
    })
}

fn check_all(docs: &[Value], by: &dyn Fn(&Value) -> CheckResult) -> Value {
    Value::Array(docs.iter().map(|d| issues_of(&by(d))).collect())
}

fn docs_of(v: &Value) -> Vec<Value> {
    v["docs"].as_array().cloned().unwrap_or_default()
}

fn point(p: [f64; 2]) -> Value {
    json!([(p[0] * 1000.0).round() / 1000.0, (p[1] * 1000.0).round() / 1000.0])
}

fn ends(verbs: &[Verb]) -> Option<(Value, Value)> {
    let at = |v: &Verb| match v {
        Verb::Move(p) | Verb::Line(p) => Some(*p),
        Verb::Quad(_, p) => Some(*p),
        Verb::Cubic(_, _, p) => Some(*p),
        Verb::Close => None,
    };
    let first = verbs.iter().find_map(at)?;
    let last = verbs.iter().rev().find_map(at)?;
    Some((point(first), point(last)))
}

fn breaks(v: &Value) -> Value {
    let doc = v["doc"].as_object().cloned().unwrap_or_default();
    let size = [
        doc["size"][0].as_f64().unwrap_or(0.0),
        doc["size"][1].as_f64().unwrap_or(0.0),
    ];
    let look = match deep_canvas_marks::drawn::read_look(&v["look"], size) {
        Ok(Some(look)) => look,
        Ok(None) => return json!({"blocked": "the drawn look reads as none"}),
        Err(r) => return json!({"blocked": format!("the drawn look is refused: {} at {}", r.code, r.path)}),
    };
    let palette = v["palette"]
        .as_object()
        .map(|m| {
            m.iter()
                .filter_map(|(k, c)| {
                    let c = c.as_array()?;
                    let b = |i: usize| c.get(i).and_then(Value::as_u64).map(|n| n as u8);
                    Some((k.clone(), [b(0)?, b(1)?, b(2)?]))
                })
                .collect()
        })
        .unwrap_or_default();
    let ty = Type {
        drawn: Some(look),
        ..Type::default()
    };
    let items = doc
        .get("items")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    let frame = match frame_planted(&doc, &items, (&palette, &ty), &Record::default(), 1.0, Planted::None) {
        Ok(f) => f,
        Err(r) => return json!({"blocked": format!("the frame is refused: {} at {}", r.code, r.path)}),
    };
    let mut runs: Map<String, Value> = Map::new();
    for layer in &frame.layers {
        for drawn in layer.marks.iter() {
            if let Mark::Shape { item, verbs, stroke: Some(_), fill: None } = &drawn.mark {
                if let Some((a, b)) = ends(verbs) {
                    let list = runs.entry(item.clone()).or_insert_with(|| json!([]));
                    list.as_array_mut().expect("a list").push(json!([a, b]));
                }
            }
        }
    }
    json!({"runs": runs})
}

fn scene3d(v: &Value) -> Value {
    let look = match deep_canvas_scene3d::look::Look3::read(&v["look"]) {
        Ok(look) => look,
        Err(e) => return json!({"blocked": format!("the 3D look is refused: {e}")}),
    };
    let mut labels = deep_canvas_scene3d::label::Labels::new();
    let scene = match deep_canvas_scene3d::scene::evaluate(&v["doc"], 0, &look, &mut labels) {
        Ok(s) => s,
        Err(r) => return json!({"blocked": format!("the scene is refused: {} at {}", r.code, r.path)}),
    };
    let mut seeds = Map::new();
    for layer in &scene.layers {
        for solid in &layer.solids {
            if let Some(op) = &solid.op {
                seeds.insert(solid.id.clone(), json!(op.doc_seed.to_string()));
            }
        }
    }
    json!({"seeds": seeds})
}

fn stagger(v: &Value) -> Value {
    let Some(doc) = v["doc"].as_object() else {
        return json!({"blocked": "no document"});
    };
    let program = match deep_canvas_motion::program::Program::compile(doc) {
        Ok(p) => p,
        Err(r) => return json!({"blocked": format!("the motion program is refused: {r:?}")}),
    };
    let t = v["t"].as_i64().unwrap_or(0);
    let f = deep_canvas_motion::eval::frame(doc, &program, t, deep_canvas_motion::eval::Validity::Full);
    let mut xs = Map::new();
    for id in v["ids"].as_array().into_iter().flatten().filter_map(Value::as_str) {
        xs.insert(id.to_string(), f.items[id]["at"]["pos"][0].clone());
    }
    json!({"x": xs})
}

fn graph(v: &Value) -> Value {
    match deep_canvas_graph::view::place(&v["params"], [0.0, 0.0]) {
        Ok((_, drawn)) => json!({
            "nodes": drawn.nodes.keys().collect::<Vec<_>>(),
            "groups": drawn.groups.keys().collect::<Vec<_>>(),
        }),
        Err(r) => json!({"blocked": format!("the graph is refused: {r:?}")}),
    }
}

fn main() {
    let mode = std::env::args().nth(1).unwrap_or_default();
    let v = input();
    let out = match mode.as_str() {
        "core" => json!({"results": check_all(&docs_of(&v), &|d| check(d))}),
        "core-text-look" => match sealed_core_and_core_modules() {
            Ok(s) => json!({"results": check_all(&docs_of(&v), &|d| check_in(d, &s))}),
            Err(e) => json!({"blocked": format!("the build does not seal: {e}")}),
        },
        "modules" => match sealed_with_modules() {
            Ok(s) => json!({"results": check_all(&docs_of(&v), &|d| check_in(d, &s))}),
            Err(e) => json!({"blocked": format!("the build does not seal: {e}")}),
        },
        "breaks" => breaks(&v),
        "scene3d" => scene3d(&v),
        "stagger" => stagger(&v),
        "graph" => graph(&v),
        other => json!({"blocked": format!("no mode {other}")}),
    };
    println!("{out}");
}
