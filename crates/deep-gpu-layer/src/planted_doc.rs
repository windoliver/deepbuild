use serde_json::Value;

use crate::{bump_unbounded, Planted};

pub(crate) const PLANTED: [&str; 1] = ["slab_depth_unchecked"];

pub(crate) fn plant(payload: Value, planted: Option<Planted>) -> Value {
    let mut doc = bump_unbounded::plant(payload, planted);
    if planted != Some(Planted::Named(PLANTED[0])) {
        return doc;
    }
    let items = doc.get_mut("items").and_then(Value::as_object_mut);
    for item in items.into_iter().flat_map(|m| m.values_mut()) {
        let slabs = item.pointer_mut("/params/slabs");
        if let Some(slabs) = slabs.and_then(Value::as_array_mut) {
            slabs.truncate(4);
        }
    }
    doc
}
