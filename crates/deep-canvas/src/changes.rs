use std::collections::{BTreeMap, BTreeSet};

use serde_json::{json, Value};

use crate::canon::{canonical_value, CanonError};
use crate::document::{member, DocShape, ITEM_OPTIONAL_FIELDS, ITEM_OWN_FIELDS};
use crate::kinds::Registry;
use crate::show::{held, Diff};

pub const KIND: &str = "document.changes";
pub const DESCRIPTION: &str = "Compares the document with a revision named by since: any item changed or removed outside the items within names, or one created where created says refuse, is raised by name.";
pub const CHANGED_OUTSIDE: &str = "document.changed_outside";

const ITEMS: &str = "items";
const COLLECTIONS: &str = "collections";
const STAMPED_FIELDS: [&str; 3] = ["id", "kind", "layer"];
const WHOLE_OBJECT_FIELDS: [&str; 2] = ["params", "at"];

pub struct Bound<'a> {
    pub within: &'a [String],
    pub refuses_created: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Change {
    Changed,
    Removed,
    Created,
}

impl Change {
    pub fn name(self) -> &'static str {
        match self {
            Change::Changed => "changed",
            Change::Removed => "removed",
            Change::Created => "created",
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Outside {
    pub id: String,
    pub change: Change,
    pub path: String,
    pub fix_ops: Option<Vec<Value>>,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Changes {
    pub diff: Diff,
    pub first_paths: BTreeMap<String, String>,
    pub outside: Vec<Outside>,
}

pub type Holds<'a> = &'a dyn Fn(&str, &str, &Value) -> bool;
pub type Owners = BTreeMap<(String, String), String>;

pub fn layers_written_by(doc: &Value, writer: &str) -> BTreeSet<String> {
    let layers = member(doc, "layers").and_then(Value::as_object);
    layers
        .into_iter()
        .flatten()
        .filter(|(_, layer)| member(layer, "writer").and_then(Value::as_str) == Some(writer))
        .map(|(id, _)| id.clone())
        .collect()
}

pub fn held_in<'s>(
    layers: &'s BTreeSet<String>,
    owners: Option<&'s Owners>,
) -> impl Fn(&str, &str, &Value) -> bool + 's {
    move |map, id, entry| {
        let layer = match (map, owners) {
            (ITEMS, _) => member(entry, "layer").and_then(Value::as_str),
            (_, None) => return true,
            (_, Some(owners)) => owners
                .get(&(map.to_string(), id.to_string()))
                .map(String::as_str),
        };
        layer.is_some_and(|l| layers.contains(l))
    }
}

pub fn changes_since(
    since: &Value,
    now: &Value,
    held_at_since: Holds,
    held_now: Holds,
    kinds: &Registry,
    bound: &Bound,
) -> Result<Changes, CanonError> {
    let inside = named_at(since, bound.within);
    let before = held(since, held_at_since);
    let after = held(now, held_now);
    let mut out = Changes::default();
    for (map, was) in &before {
        let entries = &after[map];
        for (id, old) in was {
            let place = format!("{map}/{id}");
            let Some(new) = entries.get(id) else {
                out.diff.removed.push(id.to_string());
                if !inside.contains(*id) {
                    let fix_ops = (*map == ITEMS).then(|| vec![created_again(old)]);
                    out.outside.push(Outside {
                        id: id.to_string(),
                        change: Change::Removed,
                        path: place,
                        fix_ops,
                    });
                }
                continue;
            };
            let written = match new == old {
                true => None,
                false => Some((
                    canonical_entry(map, id, old, kinds)?,
                    canonical_entry(map, id, new, kinds)?,
                )),
            };
            let differs = written
                .as_ref()
                .and_then(|(a, b)| first_difference(a, b, &place).map(|path| (a, b, path)));
            let Some((a, b, path)) = differs else {
                out.diff.unchanged.push(id.to_string());
                continue;
            };
            out.diff.changed.push(id.to_string());
            if !inside.contains(*id) {
                let fix_ops = (*map == ITEMS).then(|| put_back(id, old, a, b));
                out.outside.push(Outside {
                    id: id.to_string(),
                    change: Change::Changed,
                    path: path.clone(),
                    fix_ops,
                });
            }
            out.first_paths.insert(id.to_string(), path);
        }
        for id in entries.keys().filter(|id| !was.contains_key(*id)) {
            out.diff.created.push(id.to_string());
            if bound.refuses_created && !inside.contains(*id) {
                let fix_ops = (*map == ITEMS)
                    .then(|| vec![json!({"op": "delete", "id": id, "cascade": false})]);
                out.outside.push(Outside {
                    id: id.to_string(),
                    change: Change::Created,
                    path: format!("{map}/{id}"),
                    fix_ops,
                });
            }
        }
    }
    for list in [
        &mut out.diff.changed,
        &mut out.diff.unchanged,
        &mut out.diff.created,
        &mut out.diff.removed,
    ] {
        list.sort();
    }
    out.outside.sort_by(|x, y| x.id.cmp(&y.id));
    Ok(out)
}

fn named_at<'a>(since: &'a Value, within: &'a [String]) -> BTreeSet<&'a str> {
    let collections = member(since, COLLECTIONS);
    let members = |name: &String| {
        collections
            .and_then(|c| member(c, name))
            .and_then(|c| member(c, "members"))
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
    };
    within
        .iter()
        .flat_map(|name| std::iter::once(name.as_str()).chain(members(name)))
        .collect()
}

fn canonical_entry(
    map: &str,
    id: &str,
    entry: &Value,
    kinds: &Registry,
) -> Result<Value, CanonError> {
    let alone = json!({map: {id: entry}});
    let mut written = canonical_value(&alone, &DocShape::new(&alone, kinds))?;
    Ok(written[map][id].take())
}

fn first_difference(a: &Value, b: &Value, at: &str) -> Option<String> {
    match (a, b) {
        (Value::Object(x), Value::Object(y)) => {
            let keys: BTreeSet<&String> = x.keys().chain(y.keys()).collect();
            keys.into_iter().find_map(|k| match (x.get(k), y.get(k)) {
                (Some(p), Some(q)) => first_difference(p, q, &format!("{at}/{k}")),
                _ => Some(format!("{at}/{k}")),
            })
        }
        (Value::Array(x), Value::Array(y)) if x.len() == y.len() => x
            .iter()
            .zip(y)
            .enumerate()
            .find_map(|(i, (p, q))| first_difference(p, q, &format!("{at}/{i}"))),
        _ if a == b => None,
        _ => Some(at.to_string()),
    }
}

fn created_again(entry: &Value) -> Value {
    let mut item = entry.clone();
    if let Some(fields) = item.as_object_mut() {
        fields.shift_remove("layer");
    }
    json!({"op": "create", "item": item})
}

fn put_back(id: &str, was: &Value, a: &Value, b: &Value) -> Vec<Value> {
    set_back(id, was, a, b).unwrap_or_else(|| {
        vec![
            json!({"op": "delete", "id": id, "cascade": false}),
            created_again(was),
        ]
    })
}

fn set_back(id: &str, was: &Value, a: &Value, b: &Value) -> Option<Vec<Value>> {
    let (x, y) = (a.as_object()?, b.as_object()?);
    let fields: BTreeSet<&String> = x.keys().chain(y.keys()).collect();
    fields
        .into_iter()
        .filter(|f| x.get(*f) != y.get(*f))
        .map(|f| {
            let name = f.as_str();
            let path = format!("{ITEMS}/{id}/{name}");
            let whole = WHOLE_OBJECT_FIELDS.contains(&name);
            let own = ITEM_OWN_FIELDS.contains(&name) && !STAMPED_FIELDS.contains(&name);
            match member(was, name) {
                Some(value) if (whole && value.is_object()) || own || name == "lod" => {
                    Some(json!({"op": "set", "id": id, "path": path, "value": value}))
                }
                None if ITEM_OPTIONAL_FIELDS.contains(&name) => {
                    Some(json!({"op": "unset", "id": id, "path": path}))
                }
                _ => None,
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use serde_json::{json, Value};

    use super::{changes_since, held_in, layers_written_by, Bound, Change, Changes, Owners};
    use crate::kinds::registry;

    fn rect(x: f64) -> Value {
        json!({"id": "r", "kind": "rect@1", "name": "r", "order": "a0", "layer": "agent-1",
               "params": {"box": [x, 0, 8, 8], "paint": {"fill": {"role": "ink"}}}})
    }

    fn doc(items: Value) -> Value {
        json!({"format": 1, "profile": "board", "items": items})
    }

    fn read(since: &Value, now: &Value, within: &[&str], refuses_created: bool) -> Changes {
        let within: Vec<String> = within.iter().map(|s| s.to_string()).collect();
        let bound = Bound {
            within: &within,
            refuses_created,
        };
        let all = |_: &str, _: &str, _: &Value| true;
        changes_since(since, now, &all, &all, &registry(), &bound).expect("canonical")
    }

    fn named(id: &str, x: f64) -> Value {
        let mut item = rect(x);
        item["id"] = json!(id);
        item
    }

    #[test]
    fn a_changed_entry_outside_the_bound_names_its_first_path_and_the_ops_that_put_it_back() {
        let since = doc(json!({"a": named("a", 0.0), "b": named("b", 0.0)}));
        let now = doc(json!({"a": named("a", 1.0), "b": named("b", 2.0)}));
        let found = read(&since, &now, &["a"], true);
        assert_eq!(found.diff.changed, ["a", "b"]);
        assert_eq!(found.first_paths["a"], "items/a/params/box/0");
        assert_eq!(found.outside.len(), 1);
        assert_eq!(
            (found.outside[0].id.as_str(), found.outside[0].change),
            ("b", Change::Changed)
        );
        assert_eq!(found.outside[0].path, "items/b/params/box/0");
        assert_eq!(
            found.outside[0].fix_ops,
            Some(vec![
                json!({"op": "set", "id": "b", "path": "items/b/params",
                             "value": since["items"]["b"]["params"]})
            ])
        );
    }

    #[test]
    fn a_change_no_op_sets_back_is_deleted_and_created_again() {
        let since = doc(json!({"a": named("a", 0.0)}));
        let mut other = named("a", 0.0);
        other["kind"] = json!("ellipse@1");
        let found = read(&since, &doc(json!({"a": other})), &[], true);
        assert_eq!(found.outside[0].path, "items/a/kind");
        let mut again = since["items"]["a"].clone();
        again
            .as_object_mut()
            .expect("an item")
            .shift_remove("layer");
        assert_eq!(
            found.outside[0].fix_ops,
            Some(vec![
                json!({"op": "delete", "id": "a", "cascade": false}),
                json!({"op": "create", "item": again}),
            ])
        );
    }

    #[test]
    fn the_same_entry_written_another_way_is_unchanged() {
        let since = doc(json!({"a": named("a", 1.0)}));
        let mut other = named("a", 1.0);
        other["params"]["box"] = json!([1, 0.0, 8.0, 8]);
        other["visible"] = json!(true);
        let found = read(&since, &doc(json!({"a": other})), &[], true);
        assert_eq!(found.diff.unchanged, ["a"]);
        assert!(found.diff.changed.is_empty() && found.outside.is_empty());
    }

    #[test]
    fn a_removed_entry_is_outside_whatever_created_says_and_a_created_one_only_when_refused() {
        let since = doc(json!({"a": named("a", 0.0), "gone": named("gone", 0.0)}));
        let now = doc(json!({"a": named("a", 0.0), "new": named("new", 0.0)}));
        let allowed = read(&since, &now, &["a"], false);
        assert_eq!(allowed.diff.removed, ["gone"]);
        assert_eq!(allowed.diff.created, ["new"]);
        let ids = |c: &Changes| -> Vec<(String, Change)> {
            c.outside.iter().map(|o| (o.id.clone(), o.change)).collect()
        };
        assert_eq!(ids(&allowed), [("gone".to_string(), Change::Removed)]);
        let refused = read(&since, &now, &["a"], true);
        assert_eq!(
            ids(&refused),
            [
                ("gone".to_string(), Change::Removed),
                ("new".to_string(), Change::Created)
            ]
        );
        assert_eq!(
            refused.outside[1].fix_ops,
            Some(vec![json!({"op": "delete", "id": "new", "cascade": false})])
        );
        let mut again = since["items"]["gone"].clone();
        again
            .as_object_mut()
            .expect("an item")
            .shift_remove("layer");
        assert_eq!(
            refused.outside[0].fix_ops,
            Some(vec![json!({"op": "create", "item": again})])
        );
    }

    #[test]
    fn a_collection_the_bound_names_brings_its_members_as_they_were_at_since() {
        let mut since =
            doc(json!({"a": named("a", 0.0), "b": named("b", 0.0), "c": named("c", 0.0)}));
        since["collections"] = json!({"pair": {"members": ["a", "b"]}});
        let mut now =
            doc(json!({"a": named("a", 1.0), "b": named("b", 1.0), "c": named("c", 1.0)}));
        now["collections"] = json!({"pair": {"members": ["a", "b", "c"]}});
        let found = read(&since, &now, &["pair"], true);
        assert_eq!(found.diff.changed, ["a", "b", "c", "pair"]);
        let outside: Vec<&str> = found.outside.iter().map(|o| o.id.as_str()).collect();
        assert_eq!(outside, ["c"]);
    }

    #[test]
    fn only_entries_in_the_writers_layers_are_read() {
        let mut since = doc(json!({"mine": named("mine", 0.0), "yours": named("yours", 0.0)}));
        since["layers"] = json!({"agent-1": {"writer": "agent:t1"}, "you-2": {"writer": "you:me"}});
        since["items"]["yours"]["layer"] = json!("you-2");
        since["markers"] = json!({"start": {"t": "0s"}, "end": {"t": "9s"}});
        let mut now = since.clone();
        now["items"]["yours"]["params"]["box"][0] = json!(5);
        now["markers"]["end"]["t"] = json!("8s");
        let layers = layers_written_by(&since, "agent:t1");
        assert_eq!(layers.iter().collect::<Vec<_>>(), ["agent-1"]);
        let owners: Owners = [
            (
                ("markers".to_string(), "start".to_string()),
                "agent-1".to_string(),
            ),
            (
                ("markers".to_string(), "end".to_string()),
                "you-2".to_string(),
            ),
        ]
        .into();
        let bound = Bound {
            within: &[],
            refuses_created: true,
        };
        let read = |owners: Option<&Owners>| {
            let held = held_in(&layers, owners);
            changes_since(&since, &now, &held, &held, &registry(), &bound).expect("canonical")
        };
        let owned = read(Some(&owners));
        assert_eq!(owned.diff.unchanged, ["mine", "start"]);
        assert!(owned.diff.changed.is_empty() && owned.outside.is_empty());
        let unowned = read(None);
        assert_eq!(unowned.diff.changed, ["end"]);
        assert_eq!(unowned.diff.unchanged, ["mine", "start"]);
    }

    #[test]
    fn an_entry_of_another_map_is_an_id_like_any_other_and_has_no_ops() {
        let mut since = doc(json!({"a": named("a", 0.0)}));
        since["markers"] = json!({"start": {"t": "0s"}});
        let mut now = since.clone();
        now["markers"]["start"]["t"] = json!("1s");
        let found = read(&since, &now, &["a"], true);
        assert_eq!(found.diff.changed, ["start"]);
        assert_eq!(found.outside[0].path, "markers/start/t");
        assert_eq!(found.outside[0].fix_ops, None);
    }
}
