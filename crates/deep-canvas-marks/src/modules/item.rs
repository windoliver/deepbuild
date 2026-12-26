use std::collections::BTreeMap;

use deep_canvas::schedule::core_ops::{Fields, Transform};
use deep_canvas::schedule::{OpError, Val, View};
use serde_json::{Map, Value};

pub fn item_json(fields: &Fields, world: Option<&Transform>) -> Value {
    let mut item = fields.to_json();
    let Some(map) = item.as_object_mut() else {
        return item;
    };
    let edited = map.remove("at");
    let Some(at) = world else {
        if let Some(e) = edited {
            map.insert("at".into(), e);
        }
        return item;
    };
    let mut placed = at.to_json();
    let own = fields.lowered.get("at");
    if let Some(out) = placed.as_object_mut() {
        for k in ["place", "align", "anchor"] {
            let edit = edited.as_ref().and_then(|e| e.get(k));
            let v = match (own.and_then(|o| o.get(k)), edit) {
                (Some(v), edit) => {
                    let mut v = v.clone();
                    if let Some(e) = edit {
                        overlay(&mut v, e);
                    }
                    v
                }
                (None, Some(e)) if k == "anchor" => e.clone(),
                (None, _) => continue,
            };
            out.insert(k.into(), v);
        }
        if let Some(p) = own.and_then(|o| o.get("pivot")).filter(|p| p.is_string()) {
            out.insert("pivot".into(), p.clone());
        }
    }
    map.insert("at".into(), placed);
    item
}

pub(crate) fn item_as_written(
    fields: &Fields,
    world: Option<&Transform>,
    written: &Value,
) -> Value {
    let mut item = item_json(fields, world);
    crate::data::geo::restored(&mut item, written);
    item
}

fn overlay(base: &mut Value, edit: &Value) {
    match (base, edit) {
        (Value::Object(b), Value::Object(e)) => {
            for (k, v) in e {
                match b.get_mut(k) {
                    Some(slot) => overlay(slot, v),
                    None => {
                        b.insert(k.clone(), v.clone());
                    }
                }
            }
        }
        (Value::Array(b), Value::Array(e)) => {
            for (slot, v) in b.iter_mut().zip(e) {
                if !v.is_null() {
                    overlay(slot, v);
                }
            }
        }
        (slot, v) => *slot = v.clone(),
    }
}

pub(crate) fn of_items<T: Clone>(
    v: &mut View<'_>,
    name: &str,
    items: &Map<String, Value>,
    read: impl Fn(&Val) -> Option<T>,
) -> Result<BTreeMap<String, T>, OpError> {
    let written = v.every(name)?.into_iter();
    let written = written.filter_map(|(id, val)| Some((id.to_string(), read(&val)?)));
    let mut out: BTreeMap<String, T> = written.collect();
    let copied = |id: &String| Some((id.clone(), out.get(id.split_once('#')?.0)?.clone()));
    let copies: Vec<(String, T)> = items.keys().filter_map(copied).collect();
    out.extend(copies);
    Ok(out)
}
