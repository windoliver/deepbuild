use serde_json::{json, Value};

use super::super::packs::Packs;
use crate::registry;
use crate::schedule::sha256_hex;

fn example(params: Value) -> (String, Value) {
    let doc = json!({"items": {"x1": {"id": "x1", "kind": "row.bars@1", "params": params}}});
    let bytes = serde_json::to_vec(&doc).expect("json");
    let sha = sha256_hex(&bytes);
    let hex: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    (sha.clone(), json!({"sha256": sha, "hex": hex}))
}

fn pack(kind: Value, recipe: Value, assets: Vec<Value>) -> Value {
    let mut r = json!({
        "id": "row.bars", "version": "1.0",
        "inputs": {"n": {"type": "integer", "default": 2, "min": 1, "max": 4},
                   "w": {"type": "number", "default": 1.2, "min": 0.4, "max": 3.0}},
        "steps": {"bar": {"op": "mark", "kind": "test.rect@1",
                          "repeat": {"count": "n", "as": "i"},
                          "params": {"w": "w * 10", "h": 10}, "at": {"pos": ["24 * i", 0, 0]}}}
    });
    let mut k = json!({"minor": 0, "recipe": "row.bars",
                       "cost": {"class": "export", "at_defaults": {"cpu_ms": 100, "gpu_ms": 100, "items": 100}}});
    for (into, from) in [(&mut r, recipe), (&mut k, kind)] {
        for (key, v) in from.as_object().cloned().unwrap_or_default() {
            into[key] = v;
        }
    }
    json!({"id": "test/row", "name": "row", "version": "1.0.0", "license": "MIT",
           "description": "rows", "requires": {"core": ">=0.0.0", "modules": {}},
           "recipes": {"row.bars@1": r}, "kinds": {"row.bars@1": k}, "assets": assets})
}

fn admit(manifest: &Value) -> Result<Packs, Vec<Value>> {
    let mut packs = Packs::default();
    match packs.admit(manifest, &registry::core()) {
        Ok(_) => Ok(packs),
        Err(issues) => Err(issues.iter().map(|i| i.to_json()).collect()),
    }
}

#[test]
fn a_text_field_no_step_reads_fails_field_effect_naming_it() {
    let refused = admit(&pack(
        json!({}),
        json!({"inputs": {"n": {"type": "integer", "default": 2, "min": 1, "max": 4},
                          "w": {"type": "number", "default": 1.2, "min": 0.4, "max": 3.0},
                          "label": {"type": "text", "default": "row"}}}),
        vec![],
    ))
    .expect_err("an inert text field");
    assert_eq!(refused[0]["actual"]["part"], "field.effect", "{refused:?}");
    assert_eq!(refused[0]["actual"]["field"], "label", "{refused:?}");
}

#[test]
fn a_malformed_migration_or_a_major_without_its_step_is_refused_naming_the_field() {
    let refused = admit(&pack(
        json!({"migrate": {"renames": [{"from": "w", "to": "width"}]}}),
        json!({}),
        vec![],
    ))
    .expect_err("migrate");
    assert_eq!(
        refused[0]["path"], "kinds/row.bars@1/migrate",
        "{refused:?}"
    );
    let mut two = pack(json!({}), json!({}), vec![]);
    two["kinds"] = json!({"row.bars@2": two["kinds"]["row.bars@1"].clone()});
    let refused = admit(&two).expect_err("major 2");
    assert_eq!(
        refused[0]["path"], "kinds/row.bars@2/migrate",
        "{refused:?}"
    );
}

#[test]
fn a_clean_example_that_breaks_a_rule_fails_the_kits_rules_part() {
    let (clean, a) = example(json!({"w": 1.0, "n": 2}));
    let (bad, b) = example(json!({"w": 2.0, "n": 2}));
    let rule =
        json!([{"code": "row.span", "expr": "w <= 0.9 * n", "at": "rest", "fix": "add bars"}]);
    let ok = pack(
        json!({"rules": rule, "examples": [clean], "twins": [{"example": b["sha256"], "expect": "row.span"}]}),
        json!({}),
        vec![a.clone(), b.clone()],
    );
    let packs = admit(&ok).expect("a clean example and its twin");
    let kind = &packs.all().next().expect("pack").kinds["row.bars@1"];
    assert_eq!(kind.kit["verdict"], "PASS");
    let wrong = pack(
        json!({"rules": rule, "examples": [bad.clone()], "twins": [{"example": bad, "expect": "row.span"}]}),
        json!({}),
        vec![b],
    );
    let refused = admit(&wrong).expect_err("a clean example breaks its rule");
    assert_eq!(refused[0]["actual"]["part"], "rules", "{refused:?}");
    assert_eq!(refused[0]["actual"]["rule"], "row.span", "{refused:?}");
}

#[test]
fn a_rule_at_times_names_its_first_failing_time_and_a_sweep_at_its_bound_fails() {
    let (twin, t) = example(json!({"w": 2.0, "n": 2}));
    let rules = json!([
        {"code": "row.timed", "expr": "w <= 0.9 * n", "at": [0, "1s"], "fix": "add bars"},
        {"code": "row.swept", "expr": "w <= 0.9 * n", "at": "sweep", "fix": "add bars"},
    ]);
    let manifest = pack(
        json!({"rules": rules, "twins": [{"example": twin, "expect": "row.timed"},
                                         {"example": twin, "expect": "row.swept"}]}),
        json!({}),
        vec![t],
    );
    let packs = admit(&manifest).expect("admitted");
    let doc = json!({"format": 1, "id": "d", "profile": "board", "title": "T", "description": "D",
                     "size": [320, 200], "packs": ["test/row@1.0.0"], "layers": {"main": {"writer": "a", "title": "Main", "order": "a0"}},
                     "items": {"r1": {"id": "r1", "kind": "row.bars@1", "name": "R", "layer": "main", "order": "a0",
                                      "params": {"w": 2.0, "n": 2}}}});
    let checked = super::super::check_packed(&doc, &registry::core(), &packs);
    let issues: Vec<Value> = checked.issues.iter().map(|i| i.to_json()).collect();
    let timed: Vec<&Value> = issues.iter().filter(|i| i["code"] == "row.timed").collect();
    assert_eq!(timed.len(), 1, "{issues:?}");
    assert_eq!(timed[0]["actual"]["t"], 0);
    assert_eq!(
        issues.iter().filter(|i| i["code"] == "row.swept").count(),
        1,
        "{issues:?}"
    );
}

#[test]
fn a_nested_instances_rule_is_raised_once() {
    let (twin, t) = example(json!({"w": 2.0, "n": 2}));
    let rule =
        json!([{"code": "row.span", "expr": "w <= 0.9 * n", "at": "rest", "fix": "add bars"}]);
    let mut manifest = pack(
        json!({"rules": rule, "twins": [{"example": twin, "expect": "row.span"}]}),
        json!({}),
        vec![t],
    );
    manifest["recipes"]["row.shelf@1"] = json!({
        "id": "row.shelf", "version": "1.0",
        "steps": {"inner": {"op": "recipe", "kind": "row.bars@1", "params": {"w": 2.0}}}});
    let packs = admit(&manifest).expect("admitted");
    let doc = json!({"format": 1, "id": "d", "profile": "board", "title": "T", "description": "D",
                     "size": [320, 200], "packs": ["test/row@1.0.0"], "layers": {"main": {"writer": "a", "title": "Main", "order": "a0"}},
                     "items": {"s1": {"id": "s1", "kind": "row.shelf@1", "name": "S", "layer": "main", "order": "a0"}}});
    let checked = super::super::check_packed(&doc, &registry::core(), &packs);
    let spans: Vec<Value> = checked
        .issues
        .iter()
        .map(|i| i.to_json())
        .filter(|i| i["code"] == "row.span")
        .collect();
    assert_eq!(spans.len(), 1, "{spans:?}");
    assert_eq!(spans[0]["ids"], json!(["s1.inner"]));
}
