use std::borrow::Cow;
use std::collections::BTreeSet;

use serde_json::Value;

use super::variants::set_path;
use super::{member, DocShape};
use crate::canon::Shape;
use crate::kinds::Registry;

type Field<'d> = [&'d str; 3];

pub fn with_named_defaults<'d>(mut doc: Cow<'d, Value>, kinds: &Registry) -> Cow<'d, Value> {
    for (path, default) in named_defaults(&doc, kinds) {
        set_path(doc.to_mut(), &path, default);
    }
    doc
}

fn named_defaults(doc: &Value, kinds: &Registry) -> Vec<(String, Value)> {
    let mut named = BTreeSet::new();
    for (section, held) in doc.as_object().into_iter().flatten() {
        let parts_alone = section == "variants";
        names_in(held, parts_alone, &mut named);
    }
    named.retain(|field| leaves_out(doc, field));
    if named.is_empty() {
        return Vec::new();
    }
    let shape = DocShape::new(doc, kinds);
    let mut defaults = Vec::new();
    for [id, section, name] in named {
        let default = shape.default_at(&["items", id, section, name]);
        if let Some(default) = default.filter(|default| !default.is_null()) {
            defaults.push((format!("items/{id}/{section}/{name}"), default.clone()));
        }
    }
    defaults
}

fn names_in<'d>(held: &'d Value, parts_alone: bool, named: &mut BTreeSet<Field<'d>>) {
    match held {
        Value::String(path) => named.extend(named_by(path, parts_alone)),
        Value::Array(list) => {
            for held in list {
                names_in(held, parts_alone, named);
            }
        }
        Value::Object(fields) => {
            for (path, held) in fields {
                named.extend(named_by(path, parts_alone));
                names_in(held, parts_alone, named);
            }
        }
        _ => {}
    }
}

fn named_by(path: &str, parts_alone: bool) -> Option<Field<'_>> {
    let path = path.trim_start_matches('/').strip_prefix("items/")?;
    let mut steps = path.split('/');
    let field = [steps.next()?, steps.next()?, steps.next()?];
    let in_part = steps.next().is_some();
    (matches!(field[1], "at" | "params") && (in_part || !parts_alone)).then_some(field)
}

fn leaves_out(doc: &Value, [id, section, name]: &Field<'_>) -> bool {
    let item = member(doc, "items").and_then(|items| member(items, id));
    let Some(item) = item.filter(|item| item.is_object()) else {
        return false;
    };
    match member(item, section) {
        Some(Value::Object(fields)) => !fields.contains_key(*name),
        Some(_) => false,
        None => true,
    }
}

#[cfg(test)]
mod tests;
