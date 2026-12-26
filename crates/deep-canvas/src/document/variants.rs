//! Variants (canvas primitives: Variant; issue #504): a named patch applied at compile on top of
//! the writer layers, and the shape the check holds a document's `variants` and a control's
//! `variant` and `targets` to.
//!
//! [`applied`] is the one applier: the GPU layer's warm-up (#432) and the hub's played form both
//! call it, so a pick draws the same in a session and an export.

use std::borrow::Cow;
use std::collections::{BTreeMap, BTreeSet};

use crate::document::{elements_in, entries_in};
use serde_json::{json, Value};

use super::{member, Issue};

/// Sets `value` at `path` (`items/<id>/params/…`) in `doc`, making the objects on the way; a
/// part that indexes an array (`at/pos/1`) sets that element.
pub fn set_path(doc: &mut Value, path: &str, value: Value) {
    let mut at = doc;
    let parts: Vec<&str> = path.split('/').filter(|p| !p.is_empty()).collect();
    for (k, p) in parts.iter().enumerate() {
        if let (true, Ok(i)) = (at.is_array(), p.parse::<usize>()) {
            let Some(slot) = at.as_array_mut().and_then(|a| a.get_mut(i)) else {
                return;
            };
            if k + 1 == parts.len() {
                *slot = value;
                return;
            }
            at = slot;
            continue;
        }
        if !at.is_object() {
            *at = json!({});
        }
        let o = at.as_object_mut().expect("made above");
        if k + 1 == parts.len() {
            o.insert((*p).to_string(), value);
            return;
        }
        at = o.entry((*p).to_string()).or_insert_with(|| json!({}));
    }
}

fn lowest_layer(doc: &Value) -> Option<Value> {
    let layers = entries_in(doc.get("layers"));
    let lowest = layers.min_by_key(|&(id, layer)| (layer["order"].as_str(), id));
    lowest.map(|(id, _)| json!(id))
}

/// One op of a variant's patch: `set` a path, `create` an item, `delete` one.
fn apply_op(doc: &mut Value, op: &Value) {
    match op["op"].as_str() {
        Some("set") => {
            if let Some(path) = op["path"].as_str() {
                set_path(doc, path, op["value"].clone());
            }
        }
        Some("create") => {
            let mut item = op["item"].clone();
            let layer = (item.get("layer").cloned()).or_else(|| lowest_layer(doc));
            let id = op["item"]["id"].as_str();
            if let (Some(id), Some(items)) = (id, doc["items"].as_object_mut()) {
                if let Some(layer) = layer {
                    item["layer"] = layer;
                }
                items.insert(id.to_string(), item);
            }
        }
        Some("delete") => {
            if let (Some(id), Some(items)) = (op["id"].as_str(), doc["items"].as_object_mut()) {
                items.remove(id);
            }
        }
        _ => {}
    }
}

fn at_path<'d>(doc: &'d Value, path: &str) -> Option<&'d Value> {
    let mut parts = path.split('/').filter(|p| !p.is_empty());
    parts.try_fold(doc, |at, p| match at {
        Value::Array(a) => a.get(p.parse::<usize>().ok()?),
        _ => at.get(p),
    })
}

fn already_set(doc: &Value, op: &Value) -> bool {
    let held = op["path"].as_str().and_then(|path| at_path(doc, path));
    op["op"] == "set" && held.map(Value::to_string) == Some(op["value"].to_string())
}

/// `doc` with each variant set's picked option's patch applied, in set order; a set with no
/// pick applies its default, and one with neither applies nothing.
pub fn applied<'d>(doc: &'d Value, picked: &BTreeMap<String, String>) -> Cow<'d, Value> {
    let mut out = Cow::Borrowed(doc);
    for (set, spec) in doc["variants"].as_object().into_iter().flatten() {
        let name = picked
            .get(set)
            .map(String::as_str)
            .or_else(|| spec["default"].as_str());
        let option = spec["options"]
            .as_array()
            .into_iter()
            .flatten()
            .find(|o| name.is_some() && o["name"].as_str() == name);
        for op in elements_in(option.map(|o| &o["patch"])) {
            if !already_set(&out, op) {
                apply_op(out.to_mut(), op);
            }
        }
    }
    out
}

pub fn bind_toggle(doc: &mut Value, control: &Value, on: bool) {
    let pick = |k: &str| {
        control[k]
            .as_array()
            .and_then(|a| a.get(usize::from(on)))
            .cloned()
    };
    let value = pick("range")
        .or_else(|| pick("options"))
        .unwrap_or(json!(on));
    for path in control["binds"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
    {
        set_path(doc, path, value.clone());
    }
}

pub fn toggles_at(form: &Value, t: i64) -> BTreeMap<String, bool> {
    let entries = form.get("track").and_then(Value::as_array);
    let mut out = BTreeMap::new();
    for (id, c) in entries_in(form.get("controls")) {
        if c.get("kind").and_then(Value::as_str) != Some("toggle") || c.get("binds").is_none() {
            continue;
        }
        let entry = (c.get("class").and_then(Value::as_str) != Some("view"))
            .then(|| {
                entries?.iter().rfind(|e| {
                    e["control"] == id.as_str() && e["t"].as_i64().is_some_and(|et| et <= t)
                })
            })
            .flatten();
        let on = entry.map(|e| &e["value"]).or_else(|| c.get("default"));
        if let Some(on) = on.and_then(Value::as_bool) {
            out.insert(id.clone(), on);
        }
    }
    out
}

pub fn picks_at(form: &Value, t: i64) -> BTreeMap<String, String> {
    let entries = form.get("track").and_then(Value::as_array);
    let mut out = BTreeMap::new();
    for (id, c) in entries_in(form.get("controls")) {
        let Some(set) = c.get("variant").and_then(Value::as_str) else {
            continue;
        };
        let entry = (class_of(c) == "document")
            .then(|| {
                entries?.iter().rfind(|e| {
                    e["control"] == id.as_str() && e["t"].as_i64().is_some_and(|et| et <= t)
                })
            })
            .flatten();
        let pick = entry.map(|e| &e["value"]).or_else(|| c.get("default"));
        if let Some(name) = pick.and_then(Value::as_str) {
            out.insert(set.to_string(), name.to_string());
        }
    }
    out
}

pub fn shown_at(form: &Value, t: i64) -> Cow<'_, Value> {
    shown_as(form, form, t)
}

pub fn shown_as<'f>(form: &'f Value, played: &Value, t: i64) -> Cow<'f, Value> {
    let toggled = toggles_at(played, t);
    if form.get("variants").is_none() && toggled.is_empty() {
        return Cow::Borrowed(form);
    }
    let mut out = applied(form, &picks_at(played, t));
    for (id, on) in toggled {
        bind_toggle(out.to_mut(), &form["controls"][&id], on);
    }
    out
}

pub fn reframes(doc: &Value) -> bool {
    let camera = doc.get("camera").and_then(Value::as_str);
    let is_camera = |id: Option<&str>| id.is_none_or(|id| Some(id) == camera);
    let writes = |path: &Value| {
        let mut parts = (path.as_str().unwrap_or_default().split('/')).filter(|p| !p.is_empty());
        match parts.next() {
            Some("items") => is_camera(parts.next()),
            section => !matches!(section, Some("data" | "look")),
        }
    };
    let changes = |op: &Value| match op["op"].as_str() {
        Some("create") => is_camera(op["item"]["id"].as_str()),
        Some("delete") => is_camera(op["id"].as_str()),
        _ => writes(&op["path"]),
    };
    let sets = entries_in(doc.get("variants")).flat_map(|(_, set)| elements_in(set.get("options")));
    let mut ops = sets.flat_map(|option| elements_in(option.get("patch")));
    let mut binds = entries_in(doc.get("controls")).flat_map(|(_, c)| elements_in(c.get("binds")));
    ops.any(changes) || binds.any(writes)
}

pub fn class_of(control: &Value) -> &str {
    let the_viewers_own = control.get("variant").is_some() || control["kind"] == "scroll";
    let unsaid = if the_viewers_own { "view" } else { "document" };
    control["class"].as_str().unwrap_or(unsaid)
}

/// The option names a control picks among: a variant choice's set's options, a choice's
/// `options`, or a stages control's stage IDs.
pub fn option_names(doc: &Value, control: &Value) -> Vec<String> {
    let names = |list: Option<&Value>| -> Vec<String> {
        elements_in(list)
            .filter_map(|o| {
                o.as_str()
                    .or_else(|| o["name"].as_str())
                    .or_else(|| o["id"].as_str())
            })
            .map(String::from)
            .collect()
    };
    if let Some(set) = control["variant"].as_str() {
        return names(doc["variants"][set].get("options"));
    }
    match control["kind"].as_str() {
        Some("stages") => control["stages"]
            .as_object()
            .map(|s| s.keys().cloned().collect())
            .unwrap_or_default(),
        _ => names(control.get("options")),
    }
}

/// The check of `variants`, and of each control's `variant` and `targets`, with the codes every
/// section uses: a malformed field is `out_of_range`, a name that names nothing `ref_unresolved`.
pub(crate) fn check(doc: &Value, issues: &mut Vec<Issue>) {
    let sets = member(doc, "variants").and_then(Value::as_object);
    for (set, spec) in sets.into_iter().flatten() {
        let mut bad = |code, field: &str, actual: Value, what: &str| {
            let path = if field.is_empty() {
                format!("variants/{set}")
            } else {
                format!("variants/{set}/{field}")
            };
            issues.push(Issue::error(code, set, path, actual, what));
        };
        let Some(options) = spec["options"].as_array() else {
            bad(
                "out_of_range",
                "options",
                spec["options"].clone(),
                "not a list of options",
            );
            continue;
        };
        let mut seen = BTreeSet::new();
        for (i, o) in options.iter().enumerate() {
            let Some(name) = o["name"].as_str() else {
                bad(
                    "out_of_range",
                    &format!("options/{i}/name"),
                    o["name"].clone(),
                    "not a name",
                );
                continue;
            };
            if !seen.insert(name) {
                bad(
                    "out_of_range",
                    &format!("options/{i}/name"),
                    json!(name),
                    "names an option twice",
                );
            }
            let Some(patch) = o["patch"].as_array() else {
                bad(
                    "out_of_range",
                    &format!("options/{i}/patch"),
                    o["patch"].clone(),
                    "not a list of ops",
                );
                continue;
            };
            for (k, op) in patch.iter().enumerate() {
                let ok = match op["op"].as_str() {
                    Some("set") => op["path"].is_string() && op.get("value").is_some(),
                    Some("create") => op["item"]["id"].is_string(),
                    Some("delete") => op["id"].is_string(),
                    _ => false,
                };
                if !ok {
                    let path = format!("options/{i}/patch/{k}");
                    bad(
                        "out_of_range",
                        &path,
                        op.clone(),
                        "not a set, create or delete op",
                    );
                }
            }
        }
        if let Some(d) = spec.get("default").filter(|d| !d.is_null()) {
            if !d.as_str().is_some_and(|d| seen.contains(d)) {
                bad(
                    "ref_unresolved",
                    "default",
                    d.clone(),
                    "names no option of the set",
                );
            }
        }
    }
    let items = member(doc, "items").and_then(Value::as_object);
    let collections = member(doc, "collections").and_then(Value::as_object);
    for (id, c) in entries_in(member(doc, "controls")) {
        let mut bad = |code, field: &str, actual: Value, what: &str| {
            issues.push(Issue::error(
                code,
                id,
                format!("controls/{id}/{field}"),
                actual,
                what,
            ));
        };
        if let Some(set) = c.get("variant") {
            if !matches!(c["kind"].as_str(), Some("choice" | "stages")) {
                bad(
                    "out_of_range",
                    "variant",
                    set.clone(),
                    "only a choice or stages picks a variant",
                );
            } else if !set
                .as_str()
                .is_some_and(|s| sets.is_some_and(|m| m.contains_key(s)))
            {
                bad(
                    "ref_unresolved",
                    "variant",
                    set.clone(),
                    "names no variant set of the document",
                );
            }
        }
        // #540: a list of targets names what an entry hits (Control: point), which the input
        // module checks; only a map of options to items is checked here.
        let Some(targets) = c.get("targets").filter(|t| !t.is_array()) else {
            continue;
        };
        let Some(targets) = targets.as_object() else {
            bad("out_of_range", "targets", targets.clone(), "not an object");
            continue;
        };
        let options = option_names(doc, c);
        let picks = matches!(c["kind"].as_str(), Some("choice" | "stages"));
        for (option, item) in targets {
            if picks && !options.contains(option) {
                bad(
                    "ref_unresolved",
                    &format!("targets/{option}"),
                    json!(option),
                    "names no option or stage of the control",
                );
            }
            let known = item.as_str().is_some_and(|i| {
                items.is_some_and(|m| m.contains_key(i))
                    || collections.is_some_and(|m| m.contains_key(i))
            });
            if !known {
                bad(
                    "ref_unresolved",
                    &format!("targets/{option}"),
                    item.clone(),
                    "names no item or collection of the document",
                );
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn doc() -> Value {
        json!({
            "items": {"case": {"params": {"color": "a"}}},
            "variants": {"color": {"default": "red", "options": [
                {"name": "red", "label": "Red", "patch": [{"op": "set", "path": "items/case/params/color", "value": "r"}]},
                {"name": "blue", "label": "Blue", "patch": [{"op": "set", "path": "items/case/params/color", "value": "b"}]}
            ]}},
            "controls": {"pick": {"kind": "choice", "variant": "color", "role": "radiogroup", "targets": {"blue": "case"}}}
        })
    }

    #[test]
    fn a_pick_applies_its_option_and_no_pick_its_default() {
        let d = doc();
        assert_eq!(
            applied(&d, &BTreeMap::new())["items"]["case"]["params"]["color"],
            "r"
        );
        let picked = BTreeMap::from([("color".to_string(), "blue".to_string())]);
        assert_eq!(
            applied(&d, &picked)["items"]["case"]["params"]["color"],
            "b"
        );
    }

    #[test]
    fn an_item_a_choice_makes_lies_in_the_lowest_layer_unless_it_names_one() {
        let shown = |layers: Value, item: Value| {
            let set = json!({"default": "a", "options": [{"name": "a",
                "patch": [{"op": "create", "item": item}]}]});
            let page = json!({"layers": layers, "items": {}, "variants": {"v": set}});
            applied(&page, &BTreeMap::new())["items"]["note"]["layer"].clone()
        };
        let two = json!({"a": {"order": "a1"}, "b": {"order": "a0"}});
        assert_eq!(shown(two.clone(), json!({"id": "note"})), "b");
        assert_eq!(shown(two, json!({"id": "note", "layer": "a"})), "a");
        assert_eq!(shown(json!({}), json!({"id": "note"})), Value::Null);
    }

    #[test]
    fn a_choice_or_a_switch_reframes_a_page_when_it_writes_what_its_camera_shows() {
        let page = |op: Value, bind: &str| {
            json!({"camera": "cam",
                "variants": {"v": {"options": [{"name": "a", "patch": [op]}]}},
                "controls": {"t": {"kind": "toggle", "binds": [bind]}}})
        };
        let set = |path: &str| json!({"op": "set", "path": path, "value": 1});
        let create = |id: &str| json!({"op": "create", "item": {"id": id}});
        let delete = |id: &str| json!({"op": "delete", "id": id});
        let idle = "look/theme";
        for path in [
            "items/cam/params/view_width",
            "/size/0",
            "camera",
            "controls/go/verb",
            "shots/s/view_width",
        ] {
            assert!(reframes(&page(set(path), idle)), "a variant's {path}");
            assert!(reframes(&page(set(idle), path)), "a toggle's {path}");
        }
        for path in ["items/card/params/fill", "data/price", idle] {
            assert!(!reframes(&page(set(path), path)), "{path}");
        }
        for op in [create, delete] {
            assert!(reframes(&page(op("cam"), idle)), "{}", op("cam"));
            assert!(!reframes(&page(op("card"), idle)), "{}", op("card"));
        }
    }

    #[test]
    fn the_check_names_a_default_a_set_and_a_target_that_name_nothing() {
        let mut d = doc();
        d["variants"]["color"]["default"] = json!("green");
        d["controls"]["pick"]["targets"] = json!({"green": "wall"});
        d["controls"]["other"] = json!({"kind": "slider", "variant": "nope"});
        let mut issues = Vec::new();
        check(&d, &mut issues);
        let paths: Vec<String> = issues
            .iter()
            .map(|i| format!("{} {}", i.code, i.path))
            .collect();
        assert!(
            paths.contains(&"ref_unresolved variants/color/default".to_string()),
            "{paths:?}"
        );
        assert!(
            paths.contains(&"ref_unresolved controls/pick/targets/green".to_string()),
            "{paths:?}"
        );
        assert!(
            paths.contains(&"out_of_range controls/other/variant".to_string()),
            "{paths:?}"
        );
        let mut staged = doc();
        staged["controls"]["pick"] = json!({"kind": "stages", "variant": "color", "role": "radiogroup",
            "stages": {"red": {"label": "Red"}, "blue": {"label": "Blue"}}});
        let mut stages_pick = Vec::new();
        check(&staged, &mut stages_pick);
        assert!(
            stages_pick.is_empty(),
            "{:?}",
            stages_pick.iter().map(|i| &i.path).collect::<Vec<_>>()
        );
        let mut clean = Vec::new();
        check(&doc(), &mut clean);
        assert!(
            clean.is_empty(),
            "{:?}",
            clean.iter().map(|i| &i.path).collect::<Vec<_>>()
        );
    }
}
