use std::borrow::Cow;
use std::collections::BTreeSet;

use serde_json::Value;

use super::shape::ItemShape;
use super::variants::set_path;
use super::{elements_in, entries_in, member, DocShape};
use crate::canon::Shape;
use crate::kinds::Registry;

const NAMING: [&str; 14] = [
    "bound_values",
    "channels",
    "clips",
    "constraints",
    "controls",
    "drivers",
    "inputs",
    "markers",
    "placements",
    "shots",
    "status_bindings",
    "time_remaps",
    "transitions",
    "worlds",
];

const WORDS: [&str; 7] = [
    "default", "label", "name", "options", "text", "title", "value",
];

type Field<'d> = [&'d str; 3];

struct LeftOut<'d> {
    at: String,
    item: &'d Value,
    field: Field<'d>,
}

pub fn with_named_defaults<'d>(doc: Cow<'d, Value>, kinds: &Registry) -> Cow<'d, Value> {
    let mut left_out = left_out(&doc, named(&doc));
    left_out.extend(left_out_of_created(&doc));
    let defaults = defaults(&doc, left_out, kinds);
    filled(doc, defaults)
}

pub fn with_state_defaults<'d>(doc: &'d Value, kinds: &Registry) -> Cow<'d, Value> {
    let set = set_by_states(member(doc, "placements"));
    let defaults = defaults(doc, left_out(doc, set), kinds);
    filled(Cow::Borrowed(doc), defaults)
}

pub fn with_defaults_at<'d>(
    doc: &'d Value,
    paths: impl Iterator<Item = &'d str>,
    kinds: &Registry,
) -> Cow<'d, Value> {
    let named = paths.filter_map(field_at).collect();
    let defaults = defaults(doc, left_out(doc, named), kinds);
    filled(Cow::Borrowed(doc), defaults)
}

fn filled(mut doc: Cow<'_, Value>, defaults: Vec<(String, Value)>) -> Cow<'_, Value> {
    for (path, default) in defaults {
        set_path(doc.to_mut(), &path, default);
    }
    doc
}

fn defaults(doc: &Value, left_out: Vec<LeftOut<'_>>, kinds: &Registry) -> Vec<(String, Value)> {
    if left_out.is_empty() {
        return Vec::new();
    }
    let shape = DocShape::new(doc, kinds);
    let default_of = |LeftOut { at, item, field }: LeftOut<'_>| {
        let [id, section, name] = field;
        let shape = ItemShape { doc: &shape, item };
        let default = shape.default_at(&["items", id, section, name])?;
        (!default.is_null()).then(|| (format!("{at}/{section}/{name}"), default.clone()))
    };
    left_out.into_iter().filter_map(default_of).collect()
}

fn left_out<'d>(doc: &'d Value, named: BTreeSet<Field<'d>>) -> Vec<LeftOut<'d>> {
    let items = member(doc, "items");
    let left_out = |field: Field<'d>| {
        let [id, ..] = field;
        let item = member(items?, id)?;
        let at = format!("items/{id}");
        leaves_out(item, field).then_some(LeftOut { at, item, field })
    };
    named.into_iter().filter_map(left_out).collect()
}

fn leaves_out(item: &Value, [_, section, name]: Field<'_>) -> bool {
    item.is_object()
        && match member(item, section) {
            Some(Value::Object(fields)) => !fields.contains_key(name),
            Some(_) => false,
            None => true,
        }
}

fn named(doc: &Value) -> BTreeSet<Field<'_>> {
    let mut named = keyed_by_placements(member(doc, "clips"), member(doc, "placements"));
    for section in NAMING {
        if let Some(held) = member(doc, section) {
            names_in(section, held, &mut named);
        }
    }
    for (_, item) in entries_in(member(doc, "items")) {
        vars_in(item, &mut named);
    }
    for (_, patch) in patches(doc) {
        named.extend(patch.iter().filter_map(part_set));
    }
    named
}

fn names_in<'d>(key: &str, held: &'d Value, named: &mut BTreeSet<Field<'d>>) {
    match held {
        Value::String(path) if !WORDS.contains(&key) => named.extend(field_at(path)),
        Value::Array(list) => {
            for held in list {
                names_in(key, held, named);
            }
        }
        Value::Object(fields) => {
            for (path, held) in fields {
                named.extend(field_at(path));
                let key = if key == "vars" { key } else { path.as_str() };
                names_in(key, held, named);
            }
        }
        _ => {}
    }
}

fn vars_in<'d>(held: &'d Value, named: &mut BTreeSet<Field<'d>>) {
    match held {
        Value::Array(list) => list.iter().for_each(|held| vars_in(held, named)),
        Value::Object(fields) => {
            for (key, held) in fields {
                if key == "vars" {
                    names_in(key, held, named);
                } else {
                    vars_in(held, named);
                }
            }
        }
        _ => {}
    }
}

pub fn keyed_by_placements<'d>(
    clips: Option<&'d Value>,
    placements: Option<&'d Value>,
) -> BTreeSet<[&'d str; 3]> {
    let mut named = set_by_states(placements);
    for (_, placement) in entries_in(placements) {
        let posed = placement.pointer("/recipe/anim.states/item");
        let mut played = BTreeSet::new();
        clips_in(placement, &mut played);
        let played = played.into_iter().filter_map(|clip| member(clips?, clip));
        for (_, channel) in played.flat_map(|clip| entries_in(member(clip, "channels"))) {
            let target = member(channel, "target").and_then(Value::as_str);
            let slotted = target.and_then(|target| target.strip_prefix("slot:")?.split_once('/'));
            let Some((slot, rest)) = slotted else {
                continue;
            };
            let bound = posed.or_else(|| member(member(placement, "slots")?, slot));
            let items = bound.into_iter().chain(elements_in(bound));
            let items = items.filter_map(Value::as_str);
            named.extend(items.filter_map(|item| field_of(item, rest)));
        }
    }
    named
}

fn clips_in<'d>(held: &'d Value, clips: &mut BTreeSet<&'d str>) {
    match held {
        Value::Array(list) => list.iter().for_each(|held| clips_in(held, clips)),
        Value::Object(fields) => {
            clips.extend(fields.get("clip").and_then(Value::as_str));
            fields.values().for_each(|held| clips_in(held, clips));
        }
        _ => {}
    }
}

fn set_by_states(placements: Option<&Value>) -> BTreeSet<Field<'_>> {
    let mut named = BTreeSet::new();
    for (_, placement) in entries_in(placements) {
        let states = placement.pointer("/recipe/anim.states");
        let item = states.and_then(|states| member(states, "item")?.as_str());
        let Some((states, item)) = states.zip(item) else {
            continue;
        };
        let sets = entries_in(member(states, "states")).map(|(_, state)| member(state, "set"));
        let set = sets.flat_map(entries_in);
        named.extend(set.filter_map(|(field, _)| field_of(item, field)));
    }
    named
}

fn left_out_of_created(doc: &Value) -> Vec<LeftOut<'_>> {
    let mut left_out = Vec::new();
    for (at, patch) in patches(doc) {
        for (k, op) in patch.iter().enumerate() {
            let Some(item) = member(op, "item").filter(|_| op["op"] == "create") else {
                continue;
            };
            let set = patch[k + 1..].iter().filter_map(part_set);
            let set = set.filter(|field| item["id"] == field[0] && leaves_out(item, *field));
            let at = format!("{at}/{k}/item");
            left_out.extend(set.map(|field| {
                let at = at.clone();
                LeftOut { at, item, field }
            }));
        }
    }
    left_out
}

fn patches(doc: &Value) -> impl Iterator<Item = (String, &[Value])> {
    entries_in(member(doc, "variants")).flat_map(|(set, spec)| {
        let options = elements_in(member(spec, "options")).enumerate();
        options.filter_map(move |(i, option)| {
            let patch = member(option, "patch")?.as_array()?;
            let at = format!("variants/{set}/options/{i}/patch");
            Some((at, patch.as_slice()))
        })
    })
}

fn part_set(op: &Value) -> Option<Field<'_>> {
    let path = member(op, "path")?.as_str()?;
    let in_part = path.trim_matches('/').split('/').count() > 4;
    field_at(path).filter(|_| in_part)
}

fn field_at(path: &str) -> Option<Field<'_>> {
    let path = path.trim_start_matches('/').strip_prefix("items/")?;
    let (id, rest) = path.split_once('/')?;
    field_of(id, rest)
}

fn field_of<'d>(id: &'d str, rest: &'d str) -> Option<Field<'d>> {
    let mut steps = rest.split('/');
    let (section, name) = (steps.next()?, steps.next()?);
    matches!(section, "at" | "params").then_some([id, section, name])
}

#[cfg(test)]
mod tests;
