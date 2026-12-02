//! The #1859 acceptance probe: the document check in a build sealed with the vector module, the
//! vector@1 kind as the kinds listing reads it with its interface digest, and the sealed build's
//! own fixtures checked in that build. It prints one JSON line.
use std::io::Read;

use deep_canvas::document::{check_in, CheckResult};
use deep_canvas::registry::{BuildSet, Registry, Sealed};
use serde_json::{json, Value};

fn input() -> Value {
    let mut text = String::new();
    std::io::stdin().read_to_string(&mut text).expect("stdin is text");
    if text.trim().is_empty() {
        return Value::Null;
    }
    serde_json::from_str(&text).expect("stdin is one JSON value")
}

/// The build: the canvas modules #1858's suite sealed, plus vector, which needs marks2d.
fn sealed() -> Result<Sealed, String> {
    Registry::new(BuildSet::Full)
        .with(deep_canvas_marks::modules::text())
        .with(deep_canvas_marks::modules::look())
        .with(deep_canvas_marks::modules::marks2d())
        .with(deep_canvas_marks::modules::data())
        .with(deep_canvas_graph::module::module())
        .with(deep_canvas_motion::module::module())
        .with(deep_canvas_scene3d::module::module())
        .with(deep_canvas_vector::module::module())
        .seal()
        .map_err(|e| format!("{e:?}"))
}

fn issues_of(result: &CheckResult) -> Value {
    json!({
        "ok": result.ok,
        "issues": result.issues.iter().map(|i| json!({
            "code": i.code, "severity": i.severity, "path": i.path, "what": i.what,
        })).collect::<Vec<_>>(),
    })
}

/// vector@1 as the kinds listing reads it: the kind registry's entry (every version's params,
/// with their forms, units, defaults, bounds, minors and evaluating modules), the kind's
/// description, draws and draws_as, and the module's interface with its digest.
fn listing(s: &Sealed) -> Value {
    let Some(entry) = s.kinds().entry("vector").cloned() else {
        return json!({"blocked": "the sealed build's kind registry has no vector entry"});
    };
    let versions: Vec<Value> = entry
        .versions
        .iter()
        .map(|v| {
            json!({
                "major": v.major, "minor": v.minor,
                "params": v.params.iter().map(|p| json!({
                    "name": p.name, "form": p.ty.form(), "type": format!("{:?}", p.ty),
                    "unit": p.unit, "default": p.default, "min": p.min, "max": p.max,
                    "minor": p.minor, "module": p.module, "operator": p.operator,
                })).collect::<Vec<_>>(),
            })
        })
        .collect();
    let kind = s
        .modules
        .iter()
        .flat_map(|m| m.shapes.kinds.iter().map(move |k| (m, k)))
        .find(|(_, k)| k.entry.full_name() == "vector");
    let Some((module, kind)) = kind else {
        return json!({"blocked": "no sealed module registers the vector kind"});
    };
    let Some(interface) = s.interface_of(&module.name) else {
        return json!({"blocked": format!("the {} module implements no interface in this build", module.name)});
    };
    json!({
        "kind": {
            "name": entry.full_name(), "versions": versions,
            "migrations": entry.migrations.len(),
            "description": kind.description, "draws": kind.draws, "draws_as": kind.draws_as,
            "module": module.name, "module_version": module.version.to_string(),
        },
        "interface": {"name": interface.name, "digest": interface.digest, "module_digest": module.digest},
    })
}

fn main() {
    let mode = std::env::args().nth(1).unwrap_or_default();
    let v = input();
    let s = match sealed() {
        Ok(s) => s,
        Err(e) => {
            println!("{}", json!({"blocked": format!("the build does not seal: {e}")}));
            return;
        }
    };
    let out = match mode.as_str() {
        "check" => {
            let docs = v["docs"].as_array().cloned().unwrap_or_default();
            json!({"results": docs.iter().map(|d| issues_of(&check_in(d, &s))).collect::<Vec<_>>()})
        }
        "listing" => listing(&s),
        "fixtures" => json!({"fixtures": s.fixtures.iter().map(|(module, f)| json!({
            "module": module, "name": f.name, "planted": f.planted,
            "vector": f.document["items"].as_object().is_some_and(|items| items.values().any(|i| i["kind"] == "vector@1")),
            "result": issues_of(&check_in(&f.document, &s)),
        })).collect::<Vec<_>>()}),
        other => json!({"blocked": format!("no mode {other}")}),
    };
    println!("{out}");
}
