use std::collections::BTreeSet;

use serde_json::Value;

use super::GEOMETRY_AUDIT;

fn ids_in(v: Option<&Value>) -> BTreeSet<String> {
    v.and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .map(str::to_string)
        .collect()
}

pub(super) fn exceptions_of(input: &Value) -> (BTreeSet<String>, BTreeSet<(String, String)>) {
    let mut floating = ids_in(input.get("floating"));
    floating.extend(ids_in(input.pointer("/support/floating")));
    floating.extend(ids_in(input.get("except")));
    let relations = input
        .get("relations")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|p| {
            let p = p.as_array()?;
            let (a, b) = (p.first()?.as_str()?, p.get(1)?.as_str()?);
            Some(if a <= b {
                (a.to_string(), b.to_string())
            } else {
                (b.to_string(), a.to_string())
            })
        })
        .collect();
    (floating, relations)
}

pub(crate) fn own_exceptions(doc: &Value) -> (BTreeSet<String>, BTreeSet<(String, String)>) {
    let (mut floating, mut relations) = doc.get("audit").map(exceptions_of).unwrap_or_default();
    for c in doc
        .get("checks")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
    {
        if c.get("kind").and_then(Value::as_str) == Some(GEOMETRY_AUDIT) {
            let (f, r) = exceptions_of(c);
            floating.extend(f);
            relations.extend(r);
        }
    }
    (floating, relations)
}

pub(crate) fn structure(doc: &Value) -> BTreeSet<(String, String)> {
    let mut out = BTreeSet::new();
    for (id, item) in doc
        .get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
        for rel in ["seated_on", "joined_to", "fixed_to"] {
            for other in ids_in(item.pointer(&format!("/relations/{rel}"))) {
                out.insert(if *id <= other {
                    (id.clone(), other)
                } else {
                    (other, id.clone())
                });
            }
        }
    }
    out
}

pub(super) fn parents(doc: &Value) -> BTreeSet<(String, String)> {
    let items = doc.get("items").and_then(Value::as_object);
    items
        .into_iter()
        .flatten()
        .filter_map(|(id, item)| Some((id.clone(), item.get("parent")?.as_str()?.to_string())))
        .collect()
}
