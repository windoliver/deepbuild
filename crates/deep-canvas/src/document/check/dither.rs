use serde_json::Value;

use crate::document::member;
use crate::grammar::{Path, Section};

pub(super) fn moves_a_dither(doc: &Value, path: &Path) -> bool {
    fn holds(v: &Value) -> bool {
        match v {
            Value::Object(map) => {
                map.get("fill").is_some_and(|f| f.get("dither").is_some())
                    || map.values().any(holds)
            }
            Value::Array(list) => list.iter().any(holds),
            _ => false,
        }
    }
    if path.section() != Section::Items {
        return false;
    }
    let fields = path.fields();
    if fields
        .windows(2)
        .any(|w| w[0] == "fill" && w[1] == "dither")
    {
        return true;
    }
    let mut reached = member(doc, "items").and_then(|m| member(m, path.id().as_str()));
    for field in fields {
        reached = reached.and_then(|v| v.get(field.as_str()));
    }
    match (fields.last().map(String::as_str), reached) {
        (Some("fill"), Some(v)) => v.get("dither").is_some(),
        (_, Some(v)) => holds(v),
        _ => false,
    }
}
