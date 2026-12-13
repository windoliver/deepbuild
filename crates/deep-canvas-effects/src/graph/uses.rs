use serde_json::{Map, Value};

use super::{function, Functions, Shipped, USE_DEPTH};

pub fn called_from(op: &Value, step: &str, functions: &Functions) -> Option<(String, String)> {
    fn find<'a>(steps: &'a Map<String, Value>, id: &str) -> Option<&'a Value> {
        steps.get(id).or_else(|| {
            steps
                .values()
                .find_map(|s| s["args"]["body"].as_object().and_then(|b| find(b, id)))
        })
    }
    let shipped = Shipped::default();
    let mut parts = step.split("__");
    let mut call = find(op["steps"].as_object()?, parts.next()?)?;
    let mut found = None;
    for inner in parts {
        let name = call["args"]["name"].as_str()?;
        let f = function(functions, &shipped, name)?;
        found = Some((name.to_string(), inner.to_string()));
        match find(f["steps"].as_object()?, inner) {
            Some(next) if next["op"] == "use@1" => call = next,
            _ => break,
        }
    }
    found
}

pub(super) fn kind_word(kind: u8) -> &'static str {
    match kind {
        1 => "material",
        2 => "pass",
        _ => "compute",
    }
}

pub(super) fn function_kind_misses(
    f: &Value,
    functions: &Functions,
    shipped: &Shipped,
    kind: u8,
    depth: usize,
) -> Option<(String, String)> {
    fn walk(
        steps: &Map<String, Value>,
        functions: &Functions,
        shipped: &Shipped,
        kind: u8,
        depth: usize,
    ) -> Option<(String, String)> {
        for (id, s) in steps {
            let op = s["op"].as_str().unwrap_or("");
            if op == "use@1" {
                if depth < USE_DEPTH {
                    let inner = s["args"]["name"]
                        .as_str()
                        .and_then(|n| function(functions, shipped, n));
                    if let Some(found) = inner
                        .and_then(|g| function_kind_misses(g, functions, shipped, kind, depth + 1))
                    {
                        return Some(found);
                    }
                }
                continue;
            }
            if crate::table::def(op).is_some_and(|d| d.kinds & kind == 0) {
                return Some((id.clone(), op.to_string()));
            }
            if let Some(b) = s["args"]["body"].as_object() {
                if let Some(found) = walk(b, functions, shipped, kind, depth) {
                    return Some(found);
                }
            }
        }
        None
    }
    walk(f["steps"].as_object()?, functions, shipped, kind, depth)
}

fn written_steps(steps: &Value) -> usize {
    steps.as_object().map_or(0, |m| {
        m.values()
            .map(|s| 1 + written_steps(&s["args"]["body"]))
            .sum()
    })
}

pub(super) fn past_written(name: &str, steps: &Value) -> Option<String> {
    let n = written_steps(steps);
    let cap = crate::check::MAX_STEPS;
    (n > cap).then(|| format!("{name}: {n} steps as written, past {cap}"))
}
