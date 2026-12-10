//! A three-way merge by stable ID (technical design: Provenance; canvas primitives: Order keys):
//! documents several writers wrote from one base merge entry by entry, in every layer and every
//! map keyed by ID, and an entry both sides changed differently is a conflict, never a change
//! dropped.

use std::collections::BTreeSet;
use std::time::Duration;

use serde_json::{json, Map, Value};

use super::requires::write_required_kinds;
use super::{check_with, member, Issue, ID_MAPS};
use crate::kinds::Registry;

/// A merge's outcome.
#[derive(Clone, Debug, PartialEq)]
pub enum Merged {
    Clean(Value),
    /// Each entry both sides changed differently: its map (`""` for an envelope field) and key.
    Conflict(Vec<(String, String)>),
    Invalid(Vec<Issue>),
}

const BY_FIELD: &[&str] = &["params", "at"];

/// The three-way choice for one entry: the same on both sides, or changed on one side only,
/// takes that side; changed differently on both is a conflict. `None` is absent.
fn pick<'a>(
    base: Option<&'a Value>,
    a: Option<&'a Value>,
    b: Option<&'a Value>,
) -> Result<Option<&'a Value>, ()> {
    if a == b || b == base {
        Ok(a)
    } else if a == base {
        Ok(b)
    } else {
        Err(())
    }
}

fn pick_within(
    path: &str,
    depth: usize,
    (base, a, b): (Option<&Value>, Option<&Value>, Option<&Value>),
    by_field: &dyn Fn(usize, &str) -> bool,
    conflicts: &mut Vec<String>,
) -> Option<Value> {
    if let Ok(v) = pick(base, a, b) {
        return v.cloned();
    }
    let key = path.rsplit('/').next().unwrap_or(path);
    let none = Map::new();
    let mb = match base {
        Some(Value::Object(mb)) => Some(mb),
        None if depth > 0 => Some(&none),
        _ => None,
    };
    let (Some(mb), Some(Value::Object(ma)), Some(Value::Object(mbb))) = (mb, a, b) else {
        conflicts.push(path.into());
        return None;
    };
    if !by_field(depth, key) {
        conflicts.push(path.into());
        return None;
    }
    let mut out = Map::new();
    for k in mb
        .keys()
        .chain(ma.keys())
        .chain(mbb.keys())
        .collect::<BTreeSet<_>>()
    {
        let at = if path.is_empty() {
            k.clone()
        } else {
            format!("{path}/{k}")
        };
        let three = (mb.get(k), ma.get(k), mbb.get(k));
        if let Some(v) = pick_within(&at, depth + 1, three, by_field, conflicts) {
            out.insert(k.clone(), v);
        }
    }
    Some(Value::Object(out))
}

fn merge_requires(
    sides: [&Map<String, Value>; 3],
    conflicts: &mut Vec<(String, String)>,
) -> Option<Value> {
    let [rb, ra, rbb] = sides.map(|f| {
        f.get("requires").cloned().map(|mut r| {
            if let Some(fields) = r.as_object_mut() {
                fields.remove("kinds");
            }
            r
        })
    });
    let empty = json!({});
    let base = rb
        .as_ref()
        .or((ra.is_some() && rbb.is_some()).then_some(&empty));
    let mut clashed = Vec::new();
    let opens = |depth: usize, key: &str| depth == 0 || (depth == 1 && key == "modules");
    let merged = pick_within(
        "",
        0,
        (base, ra.as_ref(), rbb.as_ref()),
        &opens,
        &mut clashed,
    );
    conflicts.extend(clashed.into_iter().map(|c| match c.as_str() {
        "" => (String::new(), "requires".into()),
        _ => ("requires".into(), c),
    }));
    merged
}

fn changed<'a>(
    base: &'a Value,
    side: &'a Value,
    key: &str,
) -> Vec<(&'a String, Option<&'a Value>, Option<&'a Value>)> {
    let of = |d: &'a Value| member(d, key).and_then(Value::as_object);
    let (mb, ms) = (of(base), of(side));
    let get = |m: Option<&'a Map<String, Value>>, id: &str| m.and_then(|m| m.get(id));
    mb.into_iter()
        .chain(ms)
        .flat_map(Map::keys)
        .collect::<BTreeSet<_>>()
        .into_iter()
        .map(|id| (id, get(mb, id), get(ms, id)))
        .filter(|(_, before, after)| before != after)
        .collect()
}

fn outside_layer(base: &Value, side: &Value, writer: &str) -> Vec<Issue> {
    if writer.starts_with("you:") {
        return Vec::new();
    }
    let writes = |layer: &Value| member(layer, "writer").and_then(Value::as_str) == Some(writer);
    let owns = |doc: &Value, item: &Value| {
        member(item, "layer")
            .and_then(Value::as_str)
            .and_then(|l| member(doc, "layers").and_then(|ls| member(ls, l)))
            .is_some_and(writes)
    };
    let mut out = Vec::new();
    for (id, before, after) in changed(base, side, "layers") {
        if !before.is_none_or(writes) || !after.is_none_or(writes) {
            out.push(Issue::envelope(
                "not_your_layer",
                format!("layers/{id}"),
                json!(writer),
                "the side changed another writer's layer",
            ));
        }
    }
    for (id, before, after) in changed(base, side, "items") {
        if !before.is_none_or(|i| owns(base, i)) || !after.is_none_or(|i| owns(side, i)) {
            out.push(Issue::error(
                "not_your_layer",
                id,
                format!("items/{id}"),
                json!(writer),
                "the side changed an item in another writer's layer",
            ));
        }
    }
    out
}

pub fn merge_as(
    base: &Value,
    (a, writer_a): (&Value, &str),
    (b, writer_b): (&Value, &str),
    registry: &Registry,
) -> Merged {
    merge_as_timed(base, (a, writer_a), (b, writer_b), registry, &|| {
        Duration::ZERO
    })
    .0
}

pub fn merge_as_timed(
    base: &Value,
    (a, writer_a): (&Value, &str),
    (b, writer_b): (&Value, &str),
    registry: &Registry,
    clock: &dyn Fn() -> Duration,
) -> (Merged, Duration) {
    let mut outside: Vec<Issue> = outside_layer(base, a, writer_a);
    outside.extend(outside_layer(base, b, writer_b));
    if outside.is_empty() {
        return merge_timed(base, a, b, registry, clock);
    }
    outside.sort_by_key(|i| (i.path.clone(), i.actual.to_string()));
    (Merged::Invalid(outside), Duration::ZERO)
}

/// Merges `a` and `b`, each a revision of `base`. `merge(base, a, b)` and `merge(base, b, a)`
/// give the same document, its keys sorted, with `requires.kinds` as the merged fields need.
pub fn merge(base: &Value, a: &Value, b: &Value, registry: &Registry) -> Merged {
    merge_timed(base, a, b, registry, &|| Duration::ZERO).0
}

pub fn merge_timed(
    base: &Value,
    a: &Value,
    b: &Value,
    registry: &Registry,
    clock: &dyn Fn() -> Duration,
) -> (Merged, Duration) {
    let empty = Map::new();
    let (fb, fa, fbb) = (
        base.as_object().unwrap_or(&empty),
        a.as_object().unwrap_or(&empty),
        b.as_object().unwrap_or(&empty),
    );
    let mut conflicts = Vec::new();
    let mut out = Map::new();
    let keys: BTreeSet<&String> = fb.keys().chain(fa.keys()).chain(fbb.keys()).collect();
    for key in keys {
        let by_id = key == "layers" || key == "items" || ID_MAPS.contains(&key.as_str());
        if key == "requires" {
            // Each side's kinds are needed by its own fields: merged by need, below.
            continue;
        }
        if !by_id {
            match pick(fb.get(key), fa.get(key), fbb.get(key)) {
                Ok(Some(v)) => {
                    out.insert(key.clone(), v.clone());
                }
                Ok(None) => {}
                Err(()) => conflicts.push((String::new(), key.clone())),
            }
            continue;
        }
        let (mb, ma, mbb) = (
            fb.get(key).and_then(Value::as_object).unwrap_or(&empty),
            fa.get(key).and_then(Value::as_object).unwrap_or(&empty),
            fbb.get(key).and_then(Value::as_object).unwrap_or(&empty),
        );
        let opens = |depth: usize, field: &str| {
            key == "items" && (depth == 0 || (depth == 1 && BY_FIELD.contains(&field)))
        };
        let ids: BTreeSet<&String> = mb.keys().chain(ma.keys()).chain(mbb.keys()).collect();
        let mut merged = Map::new();
        for id in ids {
            let mut clashed = Vec::new();
            let three = (mb.get(id), ma.get(id), mbb.get(id));
            match pick_within(id, 0, three, &opens, &mut clashed) {
                _ if !clashed.is_empty() => conflicts.push((key.clone(), id.clone())),
                Some(v) => {
                    merged.insert(id.clone(), v);
                }
                None => {}
            }
        }
        if [fb, fa, fbb].iter().any(|f| f.contains_key(key)) {
            out.insert(key.clone(), Value::Object(merged));
        }
    }
    let requires = merge_requires([fb, fa, fbb], &mut conflicts);
    if !conflicts.is_empty() {
        conflicts.sort();
        return (Merged::Conflict(conflicts), Duration::ZERO);
    }
    // The kinds either side requires, at the higher minor, then lowered to what the merged
    // fields use where this build can.
    let mut kinds: Vec<String> = [a, b]
        .iter()
        .filter_map(|d| member(d, "requires").and_then(|r| member(r, "kinds")))
        .filter_map(Value::as_array)
        .flatten()
        .filter_map(Value::as_str)
        .map(str::to_string)
        .collect();
    kinds.sort();
    kinds.dedup();
    let mut doc = Value::Object(out);
    if requires.is_some() || !kinds.is_empty() {
        let mut r = requires.unwrap_or_else(|| json!({}));
        if let Some(fields) = r.as_object_mut() {
            if !kinds.is_empty() {
                fields.insert("kinds".into(), json!(kinds));
            }
        }
        doc["requires"] = r;
    }
    write_required_kinds(&mut doc, registry);
    let started = clock();
    let fresh = new_errors(&doc, [a, b], registry);
    let checking = clock().saturating_sub(started);
    match fresh.is_empty() {
        true => (Merged::Clean(doc), checking),
        false => (Merged::Invalid(fresh), checking),
    }
}

fn new_errors(doc: &Value, sides: [&Value; 2], registry: &Registry) -> Vec<Issue> {
    let checked = check_with(doc, registry);
    if checked.ok {
        return Vec::new();
    }
    fresh_errors(
        checked.issues,
        sides.map(|d| check_with(d, registry).issues),
    )
}

pub(crate) fn fresh_errors(merged: Vec<Issue>, sides: [Vec<Issue>; 2]) -> Vec<Issue> {
    let key = |i: &Issue| (i.code, i.ids.clone(), i.path.clone());
    let errors = |issues: Vec<Issue>| issues.into_iter().filter(|i| i.severity == "error");
    let had: BTreeSet<_> = sides
        .into_iter()
        .flat_map(|issues| errors(issues).map(|i| key(&i)).collect::<Vec<_>>())
        .collect();
    errors(merged).filter(|i| !had.contains(&key(i))).collect()
}
#[cfg(test)]
mod tests {
    use super::*;
    use crate::kinds::registry;

    #[test]
    fn disjoint_changes_merge_symmetrically_and_a_double_change_conflicts() {
        let base = json!({"items": {"n": {"x": 1}}});
        let a = json!({"items": {"n": {"x": 1}, "a": {"x": 2}}});
        let b = json!({"items": {"n": {"x": 1}, "b": {"x": 3}}});
        let reg = registry();
        let ab = merge(&base, &a, &b, &reg);
        assert_eq!(ab, merge(&base, &b, &a, &reg));
        let Merged::Clean(doc) = ab else {
            panic!("clean")
        };
        assert_eq!(doc["items"].as_object().unwrap().len(), 3);
        let a2 = json!({"items": {"n": {"x": 5}}});
        let b2 = json!({"items": {"n": {"x": 6}}});
        assert_eq!(
            merge(&base, &a2, &b2, &reg),
            Merged::Conflict(vec![("items".into(), "n".into())])
        );
        // A delete on one side and no change on the other deletes.
        let gone = json!({"items": {}});
        let Merged::Clean(doc) = merge(&base, &gone, &base, &reg) else {
            panic!("clean")
        };
        assert_eq!(doc["items"], json!({}));
    }

    fn board() -> Value {
        let rect = |id: &str, layer: &str, y: i64| {
            json!({
                "id": id, "kind": "rect@1", "layer": layer, "name": id, "order": "a0",
                "params": {"box": [0, 0, 120, 48], "paint": {"fill": {"role": "muted"}}},
                "at": {"pos": [40, y, 0]}
            })
        };
        json!({
            "format": 1, "id": "doc-1", "profile": "board", "title": "T", "description": "D",
            "size": [640, 360],
            "layers": {
                "you-main": {"writer": "you:you", "title": "You", "order": "a0"},
                "alpha-main": {"writer": "agent:alpha", "title": "Alpha", "order": "a1"},
                "bravo-main": {"writer": "agent:bravo", "title": "Bravo", "order": "a2"}
            },
            "items": {
                "n1": rect("n1", "you-main", 40),
                "n2": rect("n2", "you-main", 200),
                "a1": rect("a1", "alpha-main", 40),
                "b1": rect("b1", "bravo-main", 200)
            }
        })
    }

    fn edited(doc: &Value, edit: impl FnOnce(&mut Value)) -> Value {
        let mut out = doc.clone();
        edit(&mut out);
        out
    }

    fn codes(merged: &Merged) -> Vec<&'static str> {
        match merged {
            Merged::Invalid(issues) => issues.iter().map(|i| i.code).collect(),
            other => panic!("not invalid: {other:?}"),
        }
    }

    fn both_ways(base: &Value, a: &Value, b: &Value) -> Merged {
        let reg = registry();
        let ab = merge(base, a, b, &reg);
        assert_eq!(ab, merge(base, b, a, &reg), "merge is symmetric");
        ab
    }

    #[test]
    fn the_board_checks_clean() {
        let checked = crate::document::check_with(&board(), &registry());
        assert!(checked.ok, "{:?}", checked.issues);
    }

    #[test]
    fn disjoint_parent_edits_that_close_a_cycle_are_invalid() {
        let base = board();
        let a = edited(&base, |d| d["items"]["n1"]["parent"] = json!("n2"));
        let b = edited(&base, |d| d["items"]["n2"]["parent"] = json!("n1"));
        assert!(codes(&both_ways(&base, &a, &b)).contains(&"cycle"));
    }

    #[test]
    fn a_delete_and_a_new_reference_to_it_are_invalid() {
        let base = board();
        let a = edited(&base, |d| {
            d["items"].as_object_mut().unwrap().remove("n2");
        });
        let b = edited(&base, |d| d["items"]["n1"]["parent"] = json!("n2"));
        assert!(codes(&both_ways(&base, &a, &b)).contains(&"ref_unresolved"));
    }

    #[test]
    fn additions_past_the_budget_together_are_invalid() {
        let base = edited(&board(), |d| d["budget"] = json!({"lights": 1}));
        let light = |id: &str, layer: &str| json!({"id": id, "kind": "light.sun@1", "layer": layer, "name": id, "order": "a0", "params": {}});
        let a = edited(&base, |d| d["items"]["la"] = light("la", "alpha-main"));
        let b = edited(&base, |d| d["items"]["lb"] = light("lb", "bravo-main"));
        let reg = registry();
        assert!(crate::document::check_with(&a, &reg).ok);
        assert!(crate::document::check_with(&b, &reg).ok);
        assert!(codes(&both_ways(&base, &a, &b)).contains(&"over_budget"));
    }

    #[test]
    fn an_error_both_sides_already_had_does_not_block_the_merge() {
        let base = edited(&board(), |d| d["items"]["n1"]["parent"] = json!("gone"));
        let a = edited(&base, |d| d["items"]["a1"]["name"] = json!("A"));
        let b = edited(&base, |d| d["items"]["b1"]["name"] = json!("B"));
        assert!(matches!(both_ways(&base, &a, &b), Merged::Clean(_)));
    }

    #[test]
    fn requires_merges_field_by_field_and_never_drops_a_side() {
        let base = board();
        let a = edited(&base, |d| {
            d["requires"] = json!({"modules": {"alpha.mod": "^1.0.0"}})
        });
        let b = edited(&base, |d| {
            d["requires"] = json!({"modules": {"bravo.mod": "^1.0.0"}})
        });
        let Merged::Clean(doc) = both_ways(&base, &a, &b) else {
            panic!("clean")
        };
        assert_eq!(
            doc["requires"]["modules"],
            json!({"alpha.mod": "^1.0.0", "bravo.mod": "^1.0.0"})
        );
        let a2 = edited(&base, |d| d["requires"] = json!({"core": "0.1.0"}));
        let b2 = edited(&base, |d| d["requires"] = json!({"core": "0.0.1"}));
        assert_eq!(
            both_ways(&base, &a2, &b2),
            Merged::Conflict(vec![("requires".into(), "core".into())])
        );
        let b3 = edited(&base, |d| {
            d["requires"] = json!({"modules": {"alpha.mod": "^2.0.0"}})
        });
        assert_eq!(
            both_ways(&base, &a, &b3),
            Merged::Conflict(vec![("requires".into(), "modules/alpha.mod".into())])
        );
    }

    #[test]
    fn an_agent_writing_outside_its_layer_is_refused() {
        let base = board();
        let reg = registry();
        let alpha = edited(&base, |d| d["items"]["b1"]["name"] = json!("taken"));
        let bravo = edited(&base, |d| d["items"]["b1"]["order"] = json!("a1"));
        let ab = merge_as(
            &base,
            (&alpha, "agent:alpha"),
            (&bravo, "agent:bravo"),
            &reg,
        );
        assert_eq!(
            ab,
            merge_as(
                &base,
                (&bravo, "agent:bravo"),
                (&alpha, "agent:alpha"),
                &reg
            )
        );
        assert_eq!(codes(&ab), vec!["not_your_layer"]);
        let into_bravo = edited(&base, |d| {
            d["items"]["x"] = d["items"]["b1"].clone();
            d["items"]["x"]["id"] = json!("x");
        });
        let made = merge_as(
            &base,
            (&into_bravo, "agent:alpha"),
            (&base, "agent:bravo"),
            &reg,
        );
        assert_eq!(codes(&made), vec!["not_your_layer"]);
        let relabelled = edited(&base, |d| {
            d["layers"]["bravo-main"]["writer"] = json!("agent:alpha")
        });
        let took = merge_as(
            &base,
            (&relabelled, "agent:alpha"),
            (&base, "agent:bravo"),
            &reg,
        );
        assert_eq!(codes(&took), vec!["not_your_layer"]);
        let deleted = edited(&base, |d| {
            d["items"].as_object_mut().unwrap().remove("n1");
        });
        let gone = merge_as(
            &base,
            (&deleted, "agent:alpha"),
            (&base, "agent:bravo"),
            &reg,
        );
        assert_eq!(codes(&gone), vec!["not_your_layer"]);
        let yours = edited(&base, |d| {
            d["items"]["b1"]["layer"] = json!("you-main");
            d["items"]["b1"]["name"] = json!("mine");
        });
        let own = edited(&base, |d| d["items"]["a1"]["name"] = json!("A"));
        assert!(matches!(
            merge_as(&base, (&yours, "you:you"), (&own, "agent:alpha"), &reg),
            Merged::Clean(_)
        ));
    }

    #[test]
    fn disjoint_fields_of_params_and_at_merge_and_one_field_twice_conflicts() {
        let base = board();
        let a = edited(&base, |d| {
            d["items"]["n1"]["params"]["box"] = json!([0, 0, 200, 48]);
            d["items"]["n1"]["at"]["pos"] = json!([60, 40, 0]);
        });
        let b = edited(&base, |d| {
            d["items"]["n1"]["params"]["paint"] = json!({"fill": {"role": "accent"}});
            d["items"]["n1"]["at"]["scale"] = json!([2, 2, 1]);
        });
        let Merged::Clean(doc) = both_ways(&base, &a, &b) else {
            panic!("clean")
        };
        let n1 = &doc["items"]["n1"];
        assert_eq!(n1["params"]["box"], json!([0, 0, 200, 48]));
        assert_eq!(n1["params"]["paint"], json!({"fill": {"role": "accent"}}));
        assert_eq!(n1["at"], json!({"pos": [60, 40, 0], "scale": [2, 2, 1]}));
        let b2 = edited(&base, |d| {
            d["items"]["n1"]["params"]["box"] = json!([0, 0, 90, 48])
        });
        assert_eq!(
            both_ways(&base, &a, &b2),
            Merged::Conflict(vec![("items".into(), "n1".into())])
        );
    }
}
