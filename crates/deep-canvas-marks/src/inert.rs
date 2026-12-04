use std::collections::BTreeSet;
use std::sync::Arc;

use deep_canvas::schedule::core_ops::Fields;
use deep_canvas::schedule::{Key, OpError, Val, View};
use serde_json::{Map, Value};

use crate::modules::Drawing;

const OWN: [&str; 5] = ["id", "name", "kind", "layer", "order"];

#[derive(Default)]
struct Held(Option<(Key, BTreeSet<String>, Val)>);

pub(crate) fn frame(v: &mut View<'_>) -> Result<(), OpError> {
    if let Some(last) = kept(v)? {
        return v.write("marks2d.frame", last);
    }
    crate::modules::frame(v)?;
    let whole = v
        .written("marks2d.frame")
        .and_then(|d| d.as_typed::<Drawing>())
        .is_some_and(|d| d.basis.is_none() && d.damage.is_empty());
    match whole && v.planted().is_none() {
        true => keep(v),
        false => {
            v.retain(Held(None));
            Ok(())
        }
    }
}

fn kept(v: &mut View<'_>) -> Result<Option<Val>, OpError> {
    if v.planted().is_some() {
        return Ok(None);
    }
    let doc = v.document_key()?;
    let held: Held = v.retained();
    let last = v.last("marks2d.frame");
    let same = match (&held.0, &last) {
        (Some((key, inert, Val::Typed(out))), Some(Val::Typed(last))) => {
            *key == doc && Arc::ptr_eq(out, last) && v.moved_only(|id| inert.contains(id))
        }
        _ => false,
    };
    v.retain(held);
    Ok(last.filter(|_| same))
}

fn keep(v: &mut View<'_>) -> Result<(), OpError> {
    let key = v.document_key()?;
    let Some(out) = v.written("marks2d.frame").cloned() else {
        return Ok(());
    };
    let mut held: Held = v.retained();
    let inert = match held.0.take() {
        Some((was, inert, _)) if was == key => inert,
        _ => {
            let doc = v.document()?;
            let fields: Vec<(&str, Val)> = v.every("core.fields")?;
            inert_of(doc, &fields)
        }
    };
    held.0 = Some((key, inert, out));
    v.retain(held);
    Ok(())
}

fn inert_of(doc: &Value, fields: &[(&str, Val)]) -> BTreeSet<String> {
    let mut named = BTreeSet::new();
    names(doc, &mut named);
    fields
        .iter()
        .filter(|(id, f)| {
            let Some(f) = f.as_typed::<Fields>() else {
                return false;
            };
            let params = f.lowered.get("params").and_then(Value::as_object);
            f.edits.is_empty()
                && f.lowered.get("kind").and_then(Value::as_str) == Some("group@1")
                && params.is_some_and(Map::is_empty)
                && !id.is_empty()
                && id.chars().all(word)
                && !named.contains(*id)
        })
        .map(|(id, _)| id.to_string())
        .collect()
}

fn names<'v>(doc: &'v Value, out: &mut BTreeSet<&'v str>) {
    let Some(map) = doc.as_object() else {
        return;
    };
    for (section, value) in map {
        tokens(section, out);
        match section.as_str() {
            "items" => {
                for item in value.as_object().into_iter().flat_map(Map::values) {
                    match item.as_object() {
                        Some(fields) => fields
                            .iter()
                            .filter(|(k, _)| !OWN.contains(&k.as_str()))
                            .for_each(|(k, v)| {
                                tokens(k, out);
                                walk(v, out);
                            }),
                        None => walk(item, out),
                    }
                }
            }
            "channels" => {
                for (id, channel) in value.as_object().into_iter().flatten() {
                    tokens(id, out);
                    match channel.as_object() {
                        Some(fields) => fields.iter().for_each(|(k, v)| {
                            tokens(k, out);
                            if !(k == "target" && v.as_str().is_some_and(moves_only)) {
                                walk(v, out);
                            }
                        }),
                        None => walk(channel, out),
                    }
                }
            }
            _ => walk(value, out),
        }
    }
}

fn moves_only(target: &str) -> bool {
    let mut steps = target.split('/');
    steps.next() == Some("items") && steps.next().is_some() && steps.next() == Some("at")
}

fn walk<'v>(value: &'v Value, out: &mut BTreeSet<&'v str>) {
    match value {
        Value::String(s) => tokens(s, out),
        Value::Array(list) => list.iter().for_each(|v| walk(v, out)),
        Value::Object(map) => map.iter().for_each(|(k, v)| {
            tokens(k, out);
            walk(v, out);
        }),
        _ => {}
    }
}

fn word(c: char) -> bool {
    c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-')
}

fn tokens<'v>(text: &'v str, out: &mut BTreeSet<&'v str>) {
    for run in text.split(|c: char| !word(c)).filter(|r| !r.is_empty()) {
        let soft: Vec<usize> = run.match_indices(['.', '_', '-']).map(|(i, _)| i).collect();
        let starts = std::iter::once(0).chain(soft.iter().map(|i| i + 1));
        for a in starts {
            let ends = soft.iter().copied().chain(std::iter::once(run.len()));
            for b in ends.filter(|&b| b > a) {
                out.insert(&run[a..b]);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn named(doc: &Value) -> BTreeSet<&str> {
        let mut out = BTreeSet::new();
        names(doc, &mut out);
        out
    }

    #[test]
    fn an_item_named_anywhere_but_its_own_fields_and_a_move_of_it_is_named() {
        let doc = json!({
            "items": {
                "a.b": {"id": "a.b", "name": "a.b", "kind": "mark.box@1", "order": "a0"},
                "c": {"id": "c", "kind": "text@1", "params": {"template": "{items/d#top}"}},
                "e": {"id": "e", "kind": "rect@1", "parent": "f"}
            },
            "channels": {
                "slide": {"target": "items/a.b/at/pos/0", "type": "f32"},
                "tint": {"target": "items/g/params/paint", "type": "f32"}
            },
            "collections": {"set": {"members": ["h-1"]}}
        });
        let names = named(&doc);
        for id in ["d", "f", "g", "h-1", "h"] {
            assert!(names.contains(id), "{id}");
        }
        for id in ["a.b", "b", "c", "e"] {
            assert!(!names.contains(id), "{id}");
        }
    }
}
