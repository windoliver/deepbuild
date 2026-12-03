use serde_json::{Map, Value};

pub(crate) fn counter_of(item: &Value) -> Option<&Map<String, Value>> {
    item.get("params")?.get("text")?.get("counter")?.as_object()
}

pub(crate) fn template_of(item: &Value) -> Option<&str> {
    item.get("params")?.get("template")?.as_str()
}
