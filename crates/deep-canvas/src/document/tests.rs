use super::*;

/// A document big enough that its items check in chunks across threads (#306) checks as one
/// pass would: each bad item's issue, whichever chunk it falls in, every item drawn, and the
/// lowered items in the document's order.
#[test]
fn a_big_document_checks_in_chunks_as_one_pass_would() {
    let mut doc = base();
    for i in 0..3000 {
        let id = format!("s{i:04}");
        doc["items"][&id] = json!({"id": id, "kind": "test.slab@3", "layer": "main",
                "name": id, "order": "a0", "params": {"width": 2}});
    }
    doc["items"]["s0007"]["layer"] = json!("nowhere");
    doc["items"]["s1500"]["colour"] = json!("red");
    doc["items"]["s2999"]["params"]["width"] = json!(-5);
    let result = check(&doc);
    let mut found: Vec<(String, String)> = result
        .issues
        .iter()
        .map(|i| (i.code.to_string(), i.path.clone()))
        .collect();
    found.sort();
    assert_eq!(
        found,
        vec![
            ("out_of_range".into(), "items/s2999/params/width".into()),
            ("ref_unresolved".into(), "items/s0007/layer".into()),
            ("unknown_field".into(), "items/s1500/colour".into()),
        ],
        "each bad item's issue, from the first chunk, a middle one and the last"
    );
    let slabs = (0..3000).map(|i| format!("s{i:04}"));
    assert!(
        slabs.clone().all(|id| result.draws.contains(&id)),
        "every slab draws"
    );
    let keys =
        |v: &Value| -> Vec<String> { v["items"].as_object().unwrap().keys().cloned().collect() };
    assert_eq!(
        keys(&result.lowered),
        keys(&doc),
        "the lowered items keep the document's order"
    );
    assert_eq!(result.lowered["items"], doc["items"], "and its values");
}

/// The patch fuzzer's fifth law: after each seeded patch (a create, a set of a param in and out
/// of range, a move under another item or under itself, a delete that leaves children
/// behind), the incremental re-check gives the full check's issues, by code, IDs and path;
/// and so does the one that finds what a patch reaches by the referrers the last revision
/// left, followed to each revision by the items it changed (#896).
#[test]
fn the_incremental_recheck_gives_the_full_checks_issues() {
    let mut doc = base();
    for i in 0..12 {
        let parent = if i % 3 == 0 {
            Value::Null
        } else {
            json!(format!("s{}", i / 3 * 3))
        };
        doc["items"][format!("s{i}")] = json!({"id": format!("s{i}"), "kind": "test.slab@3",
                "layer": "main", "name": format!("S{i}"), "order": "a0", "parent": parent,
                "params": {"width": 2}});
    }
    let key = |is: &[Issue]| -> Vec<(String, Vec<String>, String)> {
        is.iter()
            .map(|i| (i.code.to_string(), i.ids.clone(), i.path.clone()))
            .collect()
    };
    let mut issues = check(&doc).issues;
    let mut referrers = Referrers::of(&doc);
    let mut seed: u64 = 96;
    for n in 0..300 {
        seed = seed
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        let pick = |k: u64| format!("s{}", (seed >> (17 + k)) % 14);
        let op = match (seed >> 33) % 5 {
            0 => {
                json!({"op": "set", "id": pick(1), "path": format!("items/{}/params/width", pick(1)), "value": if seed.is_multiple_of(7) { json!(-5) } else { json!(3) }})
            }
            1 => json!({"op": "move", "id": pick(1), "parent": pick(5)}),
            2 => json!({"op": "delete", "id": pick(1)}),
            3 => json!({"op": "move", "id": pick(1), "parent": null}),
            _ => {
                json!({"op": "create", "item": {"id": pick(1), "kind": "test.slab@3", "name": "New", "order": "a1", "parent": pick(4), "params": {}}})
            }
        };
        let patch = json!({"patch": "01J9Z00000000000000000AC05", "doc": "doc-1", "base": 0, "reason": "law 5", "ops": [op]});
        let writing = agent_a();
        let was = doc.clone();
        let Ok(patched) = apply_ops(&mut doc, &patch, "patch", "doc-1", &writing) else {
            assert_eq!(
                doc.to_string(),
                was.to_string(),
                "patch {n}: a refused op left a change"
            );
            continue;
        };
        let changed = patched.changed(&doc);
        let lent = doc.to_string();
        let incremental =
            recheck(&mut doc, &issues, &changed, &crate::registry::core()).expect("items only");
        let full = check(&doc).issues;
        assert_eq!(key(&incremental), key(&full), "patch {n}: {op}");
        let indexed = recheck_with(
            &mut doc,
            &issues,
            &changed,
            &crate::registry::core(),
            &referrers,
            &Packs::default(),
        )
        .expect("items only");
        assert_eq!(
            key(&indexed),
            key(&full),
            "patch {n}, by its referrers: {op}"
        );
        assert_eq!(doc.to_string(), lent, "patch {n}: a recheck changed {op}");
        for (id, was) in &patched.before {
            referrers.update(id, was.as_ref(), doc["items"].get(id));
        }
        // Taken back out, the document is what it was, byte for byte.
        let mut back = doc.clone();
        rollback(&mut back, &patched);
        assert_eq!(
            back.to_string(),
            was.to_string(),
            "patch {n}: the rollback of {op}"
        );
        issues = full;
    }
    assert!(!issues.is_empty(), "the walk left some issue to compare");
}

/// Writes as `agent-a` on `main`, every kind known.
fn agent_a() -> Writing<'static> {
    Writing {
        layer: "main",
        writer: "agent-a",
        you: false,
        base: None,
        knows: &|_| true,
        packs: None,
    }
}

/// One op as `agent-a`, applied through `apply_ops`, on `doc`.
fn op_on(doc: &Value, op: Value) -> Result<Value, Refused> {
    let mut out = doc.clone();
    let patch = json!({"patch": "01J9Z00000000000000000AC96", "doc": "doc-1", "base": 0,
                           "reason": "ops", "ops": [op]});
    let writing = agent_a();
    apply_ops(&mut out, &patch, "patch", "doc-1", &writing).map(|_| out)
}

#[test]
fn a_move_keeps_the_item_in_place_in_the_world_unless_told_local() {
    let mut doc = base();
    doc["items"] = json!({
        "a": {"id": "a", "kind": "test.slab@3", "layer": "main", "name": "A", "order": "a0", "params": {}, "at": {"pos": [40, 40, 0]}},
        "b": {"id": "b", "kind": "test.slab@3", "layer": "main", "name": "B", "order": "a1", "params": {}, "at": {"pos": [40, 200, 0]}},
        "c": {"id": "c", "kind": "test.slab@3", "layer": "main", "name": "C", "order": "a2", "params": {}, "parent": "a", "at": {"pos": [10, 0, 0]}},
    });
    let world = op_on(&doc, json!({"op": "move", "id": "c", "parent": "b"})).unwrap();
    // c sat at (50, 40) in the world; under b, at (40, 200), that is (10, -160).
    assert_eq!(world["items"]["c"]["at"]["pos"], json!([10.0, -160.0, 0.0]));
    assert_eq!(world["items"]["c"]["parent"], json!("b"));
    let local = op_on(
        &doc,
        json!({"op": "move", "id": "c", "parent": "b", "keep": "local"}),
    )
    .unwrap();
    assert_eq!(local["items"]["c"]["at"]["pos"], json!([10, 0, 0]));
    let root = op_on(&doc, json!({"op": "move", "id": "c", "parent": null})).unwrap();
    assert_eq!(root["items"]["c"]["at"]["pos"], json!([50.0, 40.0, 0.0]));
}

#[test]
fn an_unset_removes_an_items_material_and_shadow_fields() {
    let mut doc = base();
    doc["items"]["a"] = json!({"id": "a", "kind": "test.slab@3", "layer": "main", "name": "A", "order": "a0",
        "params": {}, "material": "m", "cast_shadow": false});
    for field in ["material", "cast_shadow"] {
        let path = format!("items/a/{field}");
        let out = op_on(&doc, json!({"op": "unset", "id": "a", "path": path})).unwrap();
        assert_eq!(out["items"]["a"].get(field), None, "{field} is gone");
    }
}

#[test]
fn a_set_writes_an_items_adjust_whole_or_one_field() {
    let mut doc = base();
    doc["items"]["a"] = json!({"id": "a", "kind": "test.slab@3", "layer": "main", "name": "A", "order": "a0", "params": {}});
    let whole = op_on(
        &doc,
        json!({"op": "set", "id": "a", "path": "items/a/adjust", "value": {"opacity": 0}}),
    )
    .unwrap();
    assert_eq!(whole["items"]["a"]["adjust"], json!({"opacity": 0}));
    let one = op_on(
        &whole,
        json!({"op": "set", "id": "a", "path": "items/a/adjust/opacity", "value": 0.5}),
    )
    .unwrap();
    assert_eq!(one["items"]["a"]["adjust"]["opacity"], json!(0.5));
    let wrong = op_on(
        &doc,
        json!({"op": "set", "id": "a", "path": "items/a/adjust/opacty", "value": 0}),
    );
    assert!(wrong.is_err(), "a field adjust lacks is refused");
}

#[test]
fn rows_ops_edit_a_mark_set_by_key_and_a_view_of_the_record_is_never_patched() {
    let mut doc = base();
    doc["items"]["set"] = json!({"id": "set", "kind": "marks@1", "layer": "main", "name": "S", "order": "a0",
            "params": {"mark": "point", "n": 1, "key": "k", "columns": {
                "k": {"dtype": "str", "len": 1, "data": ["a"]},
                "v": {"dtype": "u8", "len": 1, "data": "Bw=="}}}});
    let out = op_on(
        &doc,
        json!({"op": "rows", "id": "set", "append": [{"k": "b", "v": 9}]}),
    )
    .unwrap();
    assert_eq!(out["items"]["set"]["params"]["n"], json!(2));
    assert_eq!(
        out["items"]["set"]["params"]["columns"]["v"]["data"],
        json!("Bwk=")
    );
    let refused = op_on(&doc, json!({"op": "rows", "id": "set", "remove": ["z"]})).unwrap_err();
    assert_eq!(refused.code, "ref_unresolved");
    let mut view = doc.clone();
    view["source"] = json!({"projections": ["tasks"]});
    let refused = op_on(&view, json!({"op": "rows", "id": "set", "remove": ["a"]})).unwrap_err();
    assert_eq!(
        (refused.code, refused.path.as_str()),
        ("record_view", "source")
    );
}

#[test]
fn a_coalesce_key_is_a_string_and_no_other_patch_field_is_read() {
    let mut out = base();
    let mut apply = |extra: Value| {
        let mut p = json!({"patch": "01J9Z00000000000000000AC96", "doc": "doc-1", "base": 0, "reason": "r", "ops": []});
        for (k, v) in extra.as_object().unwrap() {
            p[k] = v.clone();
        }
        apply_ops(&mut out, &p, "patch", "doc-1", &agent_a())
    };
    assert!(apply(json!({"coalesce_key": "drag"})).is_ok());
    let bad = apply(json!({"coalesce_key": 3})).unwrap_err();
    assert_eq!(bad.code, "out_of_range");
    let unknown = apply(json!({"preview": true})).unwrap_err();
    assert_eq!(unknown.code, "unknown_field");
}

/// Whether the check found an issue of `code` at `path`.
fn found(result: &CheckResult, code: &str, path: &str) -> bool {
    result
        .issues
        .iter()
        .any(|i| i.code == code && i.path == path)
}

/// The smallest document the check passes: every required envelope field, one layer, no item.
fn base() -> Value {
    json!({
        "format": 1, "id": "doc-1", "profile": "figure", "title": "T", "description": "D",
        "size": [10, 10],
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "items": {}
    })
}

#[test]
fn an_empty_document_fails_naming_each_required_field() {
    let result = check(&json!({}));
    assert!(!result.ok);
    let mut paths: Vec<&str> = result
        .issues
        .iter()
        .filter(|i| i.code == "out_of_range")
        .map(|i| i.path.as_str())
        .collect();
    paths.sort_unstable();
    assert_eq!(
        paths,
        [
            "description",
            "format",
            "id",
            "items",
            "layers",
            "profile",
            "size",
            "title"
        ]
    );
    assert!(check(&base()).ok);
}

#[test]
fn layers_and_items_are_required_maps_that_may_be_empty() {
    // Both are written in every canonical form (shape: no default), so a document without
    // one differs in bytes and hash from one with it empty; the check refuses the absence.
    for key in ["layers", "items"] {
        let mut doc = base();
        doc.as_object_mut().unwrap().remove(key);
        let result = check(&doc);
        assert!(!result.ok, "{key} absent");
        assert!(
            found(&result, "out_of_range", key),
            "{key}: {:?}",
            result.issues
        );
    }
    let mut doc = base();
    doc["layers"] = json!({});
    doc["items"] = json!({});
    assert!(check(&doc).ok);
}

#[test]
fn a_camera_field_of_a_module_this_build_lacks_is_module_missing_and_a_core_one_is_kept() {
    let mut doc = base();
    doc["items"]["cam"] = json!({
        "id": "cam", "kind": "camera@1", "layer": "main", "name": "C", "order": "a0",
        "params": {"fit": {"keep": ["cam"]}, "dof": {"f_stop": 2.8}}
    });
    let result = check(&doc);
    let codes: Vec<(&str, &str)> = result
        .issues
        .iter()
        .map(|i| (i.code, i.path.as_str()))
        .collect();
    assert_eq!(codes, [("module_missing", "items/cam/params/dof")]);
    doc["items"]["cam"]["params"] = json!({"fit": {"keep": ["cam"]}, "dof": null});
    assert!(check(&doc).ok);
}

#[test]
fn apply_hashes_what_it_applies_and_refuses_a_result_missing_required_fields() {
    let out = apply(&base(), "agent-a", &[]);
    assert_eq!(out.outcome, "applied");
    assert_eq!(out.hash.len(), 64);
    let out = apply(
        &json!({"id": "doc-1", "layers": base()["layers"]}),
        "agent-a",
        &[patch(json!([]))],
    );
    assert_eq!(out.outcome, "refused");
    assert!(out.issues.iter().any(|i| i.path == "profile"));
}

/// A well-formed patch envelope around `ops`, for `base()`.
fn patch(ops: Value) -> Value {
    json!({"patch": "01J9Z000000000000000000001", "doc": "doc-1", "base": 0, "reason": "test", "ops": ops})
}

#[test]
fn apply_refuses_a_patch_envelope_that_is_malformed_before_any_op_runs() {
    let refused_at = |p: Value| {
        let out = apply(&base(), "agent-a", &[p]);
        assert_eq!(out.outcome, "refused");
        assert_eq!(out.issues.len(), 1);
        (out.issues[0].code, out.issues[0].path.clone())
    };
    assert_eq!(
        refused_at(json!({"ops": []})),
        ("out_of_range", "patches/0/patch".to_string())
    );
    for (field, value, code, path) in [
        ("patch", json!("not-a-ulid"), "bad_id", "patches/0/patch"),
        ("doc", json!("doc-2"), "ref_unresolved", "patches/0/doc"),
        ("base", json!(-1), "out_of_range", "patches/0/base"),
        ("reason", json!(7), "out_of_range", "patches/0/reason"),
        ("lease", json!("x"), "unknown_field", "patches/0/lease"),
    ] {
        let mut p = patch(json!([]));
        p[field] = value;
        assert_eq!(refused_at(p), (code, path.to_string()), "{field}");
    }
    assert_eq!(
        refused_at(json!([])),
        ("out_of_range", "patches/0".to_string())
    );
    // The well-formed envelope applies, and the refusals changed nothing.
    let out = apply(&base(), "agent-a", &[patch(json!([]))]);
    assert_eq!(out.outcome, "applied");
    assert_eq!(out.doc, base());
}

#[test]
fn apply_refuses_an_op_with_a_field_its_op_does_not_have_or_a_cascade_that_is_not_a_bool() {
    let item = json!({"id": "a", "kind": "test.slab@3", "name": "A", "order": "a0", "params": {}});
    let refused_at = |op: Value| {
        let out = apply(&base(), "agent-a", &[patch(json!([op]))]);
        assert_eq!(out.outcome, "refused");
        assert_eq!(out.doc, base());
        (out.issues[0].code, out.issues[0].path.clone())
    };
    assert_eq!(
        refused_at(json!({"op": "create", "item": item, "lease": "x"})),
        ("unknown_field", "ops/0/lease".to_string())
    );
    assert_eq!(
        refused_at(json!({"op": "set", "id": "a", "path": "items/a/params/width"})),
        ("out_of_range", "ops/0/value".to_string())
    );
    assert_eq!(
        refused_at(json!({"op": "delete", "id": "a", "cascade": "yes"})),
        ("out_of_range", "ops/0/cascade".to_string())
    );
    assert_eq!(
        refused_at(json!({"op": "break_out", "id": "a"})),
        ("unknown_field", "ops/0/id".to_string())
    );
    assert_eq!(
        refused_at(json!({"op": "move", "id": "a"})),
        ("out_of_range", "ops/0/parent".to_string())
    );
    assert_eq!(
        refused_at(json!({"op": "reorder", "id": "a"})),
        ("out_of_range", "ops/0/after".to_string())
    );
    assert_eq!(refused_at(json!(7)), ("out_of_range", "ops/0".to_string()));
    let out = apply(
        &base(),
        "agent-a",
        &[patch(json!([{"op": "create", "item": item}]))],
    );
    assert_eq!(out.outcome, "applied", "{:?}", out.issues);
}

#[test]
fn a_control_without_a_role_is_refused_naming_the_control_and_the_field() {
    // Accessible: every control carries a role (#376); absent, empty or not a string is out
    // of range at the field, naming the control.
    for role in [None, Some(json!("")), Some(json!(5))] {
        let mut doc = base();
        let mut control = json!({"kind": "slider", "class": "view", "label": "Week"});
        if let Some(role) = &role {
            control["role"] = role.clone();
        }
        doc["controls"] = json!({"c-week": control});
        let result = check(&doc);
        let issue = result
            .issues
            .iter()
            .find(|i| i.path == "controls/c-week/role")
            .unwrap_or_else(|| panic!("no issue for role {role:?}: {:?}", result.issues));
        assert_eq!(issue.code, "out_of_range");
        assert_eq!(issue.ids, ["c-week"]);
        assert_eq!(issue.actual, role.unwrap_or(Value::Null));
        assert!(!result.ok);
    }
    let mut doc = base();
    doc["controls"] =
        json!({"c-week": {"kind": "slider", "class": "view", "label": "Week", "role": "slider"}});
    assert!(check(&doc).ok, "{:?}", check(&doc).issues);
}

#[test]
fn a_control_field_the_control_does_not_define_is_refused_naming_the_field_it_was_close_to() {
    let mut doc = base();
    doc["controls"] = json!({"tap": {"kind": "toggle", "class": "document", "label": "Tap the book",
        "role": "switch", "target": "book"}});
    let result = check(&doc);
    let issue = result
        .issues
        .iter()
        .find(|i| i.path == "controls/tap/target")
        .unwrap_or_else(|| panic!("no issue at controls/tap/target: {:?}", result.issues));
    assert_eq!(issue.code, "unknown_field");
    assert_eq!(issue.ids, ["tap"]);
    assert_eq!(issue.actual, json!("book"));
    assert_eq!(issue.close.first(), Some(&json!({"name": "targets"})));
    assert!(!result.ok);
    let mut doc = base();
    doc["items"] = json!({"book": {"id": "book", "kind": "rect@1", "layer": "main", "name": "Book",
        "order": "a0", "params": {"box": [0, 0, 4, 4], "paint": {"fill": {"role": "ink"}}}}});
    doc["controls"] = json!({"tap": {"kind": "toggle", "class": "document", "label": "Tap the book",
        "role": "switch", "default": false, "targets": {"book": "book"}, "keys": {"t": "toggle"},
        "enabled": "1", "value_text": "{value}", "smoothing": "none"}});
    let named: Vec<_> = check(&doc)
        .issues
        .into_iter()
        .filter(|i| i.path.starts_with("controls/tap/"))
        .map(|i| (i.code, i.path))
        .collect();
    assert!(named.is_empty(), "{named:?}");
}

#[test]
fn a_control_or_a_time_remap_that_is_not_an_object_is_refused() {
    for (section, entry) in [("controls", json!(5)), ("time_remaps", json!("reverse"))] {
        let mut doc = base();
        doc[section] = json!({"knob": entry});
        let result = check(&doc);
        assert!(
            found(&result, "out_of_range", &format!("{section}/knob")),
            "{:?}",
            result.issues
        );
        assert!(!result.ok);
    }
}

/// #1217: a document offers its viewer the measure tool with `viewer_tools: {measure: bool}`;
/// anything else there is refused, naming the field.
#[test]
fn viewer_tools_holds_measure_as_a_bool_and_nothing_else() {
    let with = |tools: Value| {
        let mut doc = base();
        doc["viewer_tools"] = tools;
        check(&doc)
    };
    let about = |r: &CheckResult| -> Vec<String> {
        let named = r
            .issues
            .iter()
            .filter(|i| i.path.starts_with("viewer_tools"));
        named.map(|i| format!("{} {}", i.code, i.path)).collect()
    };
    assert!(about(&with(json!({"measure": true}))).is_empty());
    assert!(about(&with(json!({"measure": false}))).is_empty());
    assert_eq!(
        about(&with(json!({"measure": 1}))),
        ["out_of_range viewer_tools/measure"]
    );
    assert_eq!(
        about(&with(json!({"ruler": true}))),
        ["unknown_field viewer_tools/ruler"]
    );
    assert_eq!(about(&with(json!(true))), ["out_of_range viewer_tools"]);
}

#[test]
fn assemblies_refuse_a_cycle_a_chain_past_four_and_a_missing_parent_and_items_join_them() {
    let mut doc = base();
    let a = |parent: Option<&str>| json!({"parent": parent, "motion": {"kind": "slide", "axis": [0, 1, 0], "range": [0, 1]}, "apart": [0, 0.1, 0], "order": 1});
    doc["assemblies"] = json!({
        "a1": a(None), "a2": a(Some("a1")), "a3": a(Some("a2")), "a4": a(Some("a3")), "a5": a(Some("a4")),
        "x": a(Some("y")), "y": a(Some("x")), "lost": a(Some("nowhere")),
    });
    doc["items"]["a"]["parent"] = json!("a1");
    let result = check(&doc);
    let found: Vec<String> = result
        .issues
        .iter()
        .filter(|i| i.path.starts_with("assemblies/") || i.path.starts_with("items/a/parent"))
        .map(|i| format!("{} {}", i.code, i.path))
        .collect();
    assert!(
        found.contains(&"out_of_range assemblies/a5/parent".to_string()),
        "{found:?}"
    );
    assert!(
        found.contains(&"cycle assemblies/x/parent".to_string()),
        "{found:?}"
    );
    assert!(
        found.contains(&"ref_unresolved assemblies/lost/parent".to_string()),
        "{found:?}"
    );
    assert!(
        !found
            .iter()
            .any(|f| f.contains("a4") || f.contains("items/a/parent")),
        "{found:?}"
    );
}

#[test]
fn a_key_outside_the_id_grammar_is_bad_id_in_every_map_keyed_by_id() {
    let mut doc = base();
    doc["layers"]["bad/layer"] = json!({"writer": "agent-b", "title": "B", "order": "a1"});
    doc["channels"] = json!({"Bad Key": {"target": "items/a/params/width"}});
    doc["bound_values"] = json!({"x/y": {"target": "items/a/params/width", "source": "task:01J9Z000000000000000000001"}});
    // Every other map keyed by ID too, whatever it holds, and each must be an object.
    doc["collections"] = json!({"BAD": {}});
    doc["markers"] = json!({"x y": {}});
    doc["worlds"] = json!({"W": {}});
    doc["controls"] = json!(7);
    let result = check(&doc);
    assert!(!result.ok);
    let mut bad: Vec<&str> = result
        .issues
        .iter()
        .filter(|i| i.code == "bad_id")
        .map(|i| i.path.as_str())
        .collect();
    bad.sort_unstable();
    assert_eq!(
        bad,
        [
            "bound_values/x/y",
            "channels/Bad Key",
            "collections/BAD",
            "layers/bad/layer",
            "markers/x y",
            "worlds/W"
        ]
    );
    assert!(
        found(&result, "out_of_range", "controls"),
        "{:?}",
        result.issues
    );
}

#[test]
fn two_layers_with_one_writer_are_refused_whichever_comes_first() {
    let layer = |title: &str| json!({"writer": "agent-a", "title": title, "order": "a0"});
    let mut ab = base();
    ab["layers"] = json!({"a": layer("A"), "b": layer("B")});
    let mut ba = base();
    ba["layers"] = json!({"b": layer("B"), "a": layer("A")});
    for doc in [&ab, &ba] {
        let result = check(doc);
        assert!(!result.ok);
        let dup = result
            .issues
            .iter()
            .find(|i| i.path == "layers/b/writer")
            .expect("the second layer by ID carries the issue");
        assert_eq!(dup.code, "out_of_range");
        let out = apply(doc, "agent-a", &[patch(json!([]))]);
        assert_eq!(out.outcome, "refused");
        assert_eq!(out.issues[0].path, "layers/b/writer");
    }
    // Even with no patch to check, apply can't say which layer the writer's is.
    let (none_ab, none_ba) = (apply(&ab, "agent-a", &[]), apply(&ba, "agent-a", &[]));
    assert_eq!(none_ab.outcome, "refused");
    assert_eq!(none_ab.to_json(), none_ba.to_json());
}

#[test]
fn apply_refuses_a_document_with_no_canonical_form_instead_of_an_empty_hash() {
    let mut doc = base();
    // Two `data` keys that are one key after NFC: precomposed and decomposed `é`.
    doc["data"] = json!({"\u{e9}": 1, "e\u{301}": 2});
    let out = apply(&doc, "agent-a", &[]);
    assert_eq!(out.outcome, "refused");
    assert_eq!(out.issues.len(), 1);
    assert_eq!(out.issues[0].code, "out_of_range");
    assert_eq!(out.issues[0].path, "data/\u{e9}");
    assert!(out.issues[0].what.contains("NFC"));
}

/// An item in `layer` with `parent`, in the fixture shape.
fn item(id: &str, layer: &str, parent: Value) -> Value {
    json!({
        "id": id, "kind": "test.slab@3", "layer": layer, "name": id, "role": "part",
        "order": "a0", "parent": parent, "visible": true, "pickable": true, "params": {},
        "at": {"pos": [0, 0, 0], "rot": [0, 0, 0], "scale": [1, 1, 1]}
    })
}

#[test]
fn a_patch_stores_the_migration_of_its_writers_items_and_keeps_other_writers_as_saved() {
    // Migration runs at load; the stored document changes only when its writer next patches
    // it (canvas primitives: Migration), and another writer's items stay byte for byte.
    let mut doc = base();
    doc["layers"]["other"] = json!({"writer": "agent-b", "title": "Other", "order": "a1"});
    doc["items"] =
        json!({"p": item("p", "main", Value::Null), "q": item("q", "other", Value::Null)});
    for id in ["p", "q"] {
        doc["items"][id]["kind"] = json!("test.slab@1");
        doc["items"][id]["params"] = json!({"w": 20, "h": 7});
    }
    let out = apply(
        &doc,
        "agent-a",
        &[patch(
            json!([{"op": "set", "id": "p", "path": "items/p/name", "value": "P"}]),
        )],
    );
    assert_eq!(out.outcome, "applied", "{:?}", out.issues);
    assert_eq!(out.doc["items"]["p"]["kind"], json!("test.slab@3"));
    assert_eq!(
        out.doc["items"]["p"]["params"],
        json!({"width": 20, "height": 7})
    );
    assert_eq!(out.doc["items"]["q"], doc["items"]["q"]);
    // The hash is of what comes out, and a fresh check finds nothing left to migrate for p.
    assert_eq!(out.hash, apply(&out.doc, "agent-a", &[]).hash);
    let checked = check(&out.doc);
    let migrated: Vec<&Notice> = checked
        .notices
        .iter()
        .filter(|n| n.code == "migrated")
        .collect();
    assert!(migrated.iter().all(|n| n.ids == ["q"]), "{migrated:?}");
    assert_eq!(migrated.len(), 2);
}

#[test]
fn a_cascade_stops_at_another_writers_layer_and_changes_nothing() {
    let mut doc = base();
    doc["layers"]["other"] = json!({"writer": "agent-b", "title": "Other", "order": "a1"});
    doc["items"] = json!({
        "p": item("p", "main", Value::Null),
        "c": item("c", "other", json!("p")),
    });
    assert!(check(&doc).ok);
    let out = apply(
        &doc,
        "agent-a",
        &[patch(json!([{"op": "delete", "id": "p", "cascade": true}]))],
    );
    assert_eq!(out.outcome, "refused");
    assert_eq!(out.issues.len(), 1);
    assert_eq!(out.issues[0].code, "not_your_layer");
    assert_eq!(out.issues[0].ids, ["c"]);
    assert_eq!(out.issues[0].path, "items/c/layer");
    assert_eq!(out.doc, doc);
}

#[test]
fn a_required_minor_applies_only_to_its_own_major() {
    let mut doc = base();
    doc["items"] = json!({"p": item("p", "main", Value::Null)});
    doc["items"]["p"]["params"] = json!({"extra": 1});
    // Major 1 at a newer minor says nothing about a major-3 item: `extra` is an error.
    doc["requires"] = json!({"kinds": ["test.slab@1.9"]});
    let result = check(&doc);
    assert!(!result.ok);
    assert_eq!(result.issues.len(), 1);
    assert_eq!(result.issues[0].code, "unknown_field");
    assert_eq!(result.issues[0].path, "items/p/params/extra");
    // The same minor at the item's own major skips the field with a notice.
    doc["requires"] = json!({"kinds": ["test.slab@3.9"]});
    let result = check(&doc);
    assert!(result.ok);
    assert_eq!(result.notices.len(), 1);
    assert_eq!(result.notices[0].code, "unknown_field");
}

#[test]
fn a_sub_address_resolves_to_nothing_in_this_build() {
    let mut doc = base();
    doc["items"] = json!({"p": item("p", "main", Value::Null)});
    let out = apply(
        &doc,
        "agent-a",
        &[patch(
            json!([{"op": "set", "id": "p", "path": "items/p#42/params/width", "value": 1}]),
        )],
    );
    assert_eq!(out.outcome, "refused");
    assert_eq!(out.issues.len(), 1);
    assert_eq!(out.issues[0].code, "ref_unresolved");
    assert_eq!(out.issues[0].ids, ["p"]);
    assert!(out.issues[0].what.contains("#42"), "{}", out.issues[0].what);
    assert_eq!(out.doc, doc);
    doc["channels"] = json!({"grow": {"target": "items/p#42/params/width"}});
    let result = check(&doc);
    assert!(!result.ok);
    assert_eq!(result.issues.len(), 1);
    assert_eq!(result.issues[0].code, "ref_unresolved");
    assert_eq!(result.issues[0].path, "channels/grow/target");
}

#[test]
fn a_channel_or_bound_value_holds_exactly_its_declared_fields() {
    // A channel is `{target}` and a bound value `{target, source}`; any other key is
    // `unknown_field` at the key, and an entry that isn't an object is `out_of_range`.
    let mut doc = base();
    doc["items"] = json!({"p": item("p", "main", Value::Null)});
    let codes = |doc: &Value, path: &str| -> Vec<&'static str> {
        check(doc)
            .issues
            .iter()
            .filter(|i| i.path == path)
            .map(|i| i.code)
            .collect()
    };
    doc["channels"] = json!({"c": {"target": "items/p/params/width", "gain": 1}});
    assert_eq!(codes(&doc, "channels/c/gain"), ["unknown_field"]);
    doc["channels"] = json!({"c": {"target": "items/p/params/width", "source": "task:01J9Z000000000000000000001"}});
    assert_eq!(codes(&doc, "channels/c/source"), ["unknown_field"]);
    doc["channels"] = json!({"c": "items/p/params/width"});
    assert_eq!(codes(&doc, "channels/c"), ["out_of_range"]);
    doc["channels"] = json!({"c": {"target": "items/p/params/width"}});
    doc["bound_values"] = json!({"b": {"target": "items/p/params/width", "source": "task:01J9Z000000000000000000001", "extra": true}});
    assert_eq!(codes(&doc, "bound_values/b/extra"), ["unknown_field"]);
    doc["bound_values"]["b"] =
        json!({"target": "items/p/params/width", "source": "task:01J9Z000000000000000000001"});
    assert!(check(&doc).ok, "{:?}", check(&doc).issues);
}

#[test]
fn requires_is_a_closed_object_of_core_kinds_modules_and_preview() {
    // canvas primitives: `requires: {core: semver, kinds: [family.name@major.minor],
    // modules: {canvas module → semver range}, preview: [name@major]}`.
    let with = |requires: Value| {
        let mut doc = base();
        doc["requires"] = requires;
        doc
    };
    let issue = |requires: Value, code: &str, path: &str| {
        let result = check(&with(requires));
        assert!(!result.ok, "{path}");
        assert!(found(&result, code, path), "{path}: {:?}", result.issues);
    };
    issue(json!(7), "out_of_range", "requires");
    issue(
        json!({"kinds": [], "extra": 1}),
        "unknown_field",
        "requires/extra",
    );
    issue(json!({"core": 1}), "out_of_range", "requires/core");
    issue(json!({"modules": []}), "out_of_range", "requires/modules");
    issue(
        json!({"modules": {"grid": 1}}),
        "out_of_range",
        "requires/modules/grid",
    );
    issue(
        json!({"preview": "x@1"}),
        "out_of_range",
        "requires/preview",
    );
    issue(
        json!({"preview": [1]}),
        "out_of_range",
        "requires/preview/0",
    );
    // A required kind's name follows the kind grammar too; a well-formed one this build lacks
    // is fine, since it binds only its own kind's items.
    issue(
        json!({"kinds": ["bad name.x@1.0"]}),
        "out_of_range",
        "requires/kinds/0",
    );
    issue(
        json!({"kinds": ["a..b@1.0"]}),
        "out_of_range",
        "requires/kinds/0",
    );
    assert!(check(&with(json!({"kinds": ["other.kind@7.2"]}))).ok);
    // R1's canvas is canvas modules (#388): a build holds text or marks2d only when it
    // registers them, and the core's own set registers none.
    issue(
        json!({"modules": {"marks2d": "^1"}}),
        "module_missing",
        "requires/modules/marks2d",
    );
    let full = with(json!({
        "core": crate::registry::CORE_VERSION,
        "kinds": ["test.slab@3.1"],
        "modules": {},
        "preview": ["fluid@1"]
    }));
    assert!(check(&full).ok, "{:?}", check(&full).issues);
    // A required canvas module this build lacks refuses the document, naming it (#305:
    // Registry and seal), where #389's slice only read the range's type.
    issue(
        json!({"modules": {"grid": "^1"}}),
        "module_missing",
        "requires/modules/grid",
    );
    issue(
        json!({"modules": {"grid": 1}}),
        "out_of_range",
        "requires/modules/grid",
    );
}

#[test]
fn an_item_of_an_unknown_kind_still_meets_the_common_item_contract() {
    // Its params stay opaque and the item is kept byte for byte, but `id`, `layer`, the
    // closed item keys and the references are core's, whatever the kind.
    let mut doc = base();
    doc["items"]["bad"] = json!({"kind": "test.cube@1", "surprise": true, "layer": "nowhere"});
    let result = check(&doc);
    assert!(!result.ok);
    let has = |code: &str, path: &str| {
        result
            .issues
            .iter()
            .any(|i| i.code == code && i.path == path && i.ids == ["bad"])
    };
    assert!(
        has("unknown_field", "items/bad/surprise"),
        "{:?}",
        result.issues
    );
    assert!(has("bad_id", "items/bad/id"), "{:?}", result.issues);
    assert!(
        has("ref_unresolved", "items/bad/layer"),
        "{:?}",
        result.issues
    );
    assert!(result.notices.iter().any(|n| n.code == "unknown_kind"));
    // Well formed, it passes with the notice alone and is not drawn.
    let mut doc = base();
    doc["items"]["cube"] = json!({
        "id": "cube", "kind": "test.cube@1", "layer": "main", "name": "Cube", "order": "a0",
        "params": {"side": 2}
    });
    let result = check(&doc);
    assert!(result.ok, "{:?}", result.issues);
    assert_eq!(result.notices.len(), 1);
    assert!(!result.draws.contains(&"cube".to_string()));
    // `params` is always written (even `{}`), whatever the kind: absent or not an object is
    // out of range before the kind decides what its members mean.
    for params in [None, Some(json!(7))] {
        let mut doc = base();
        doc["items"]["cube"] = json!({
            "id": "cube", "kind": "test.cube@1", "layer": "main", "name": "Cube", "order": "a0"
        });
        if let Some(params) = params {
            doc["items"]["cube"]["params"] = params;
        }
        let result = check(&doc);
        assert!(!result.ok, "params absent or not an object");
        assert!(
            found(&result, "out_of_range", "items/cube/params"),
            "{:?}",
            result.issues
        );
    }
}

#[test]
fn a_number_past_its_f32_width_is_out_of_range_in_the_check_not_only_in_the_hash() {
    // `size`, the `at` vectors, `shear` and an f32 param are f32 fields; 1e300 is a finite
    // f64 that overflows them, which the canonical form refuses, so the check must too, or a
    // document would pass with no revision hash.
    let slab = |params: Value| {
        json!({
            "id": "slab", "kind": "test.slab@3", "layer": "main", "name": "Slab",
            "order": "a0", "params": params
        })
    };
    let mut doc = base();
    doc["size"] = json!([1e300, 480]);
    doc["items"]["slab"] = slab(json!({"width": 20}));
    doc["items"]["slab"]["at"] = json!({"pos": [0, 1e300, 0], "shear": -1e300});
    let result = check(&doc);
    assert!(!result.ok);
    for path in ["size", "items/slab/at/pos", "items/slab/at/shear"] {
        assert!(
            found(&result, "out_of_range", path),
            "{path}: {:?}",
            result.issues
        );
    }
    let mut doc = base();
    doc["items"]["slab"] = slab(json!({"width": 1e300}));
    let result = check(&doc);
    assert!(!result.ok);
    assert!(
        found(&result, "out_of_range", "items/slab/params/width"),
        "{:?}",
        result.issues
    );
    // The largest f32 is in range (the param by its own bounds), and the document hashes.
    let mut doc = base();
    doc["size"] = json!([3.4e38, 480]);
    doc["items"]["slab"] = slab(json!({"width": 1000}));
    let result = check(&doc);
    assert!(result.ok, "{:?}", result.issues);
    assert_eq!(apply(&doc, "agent-a", &[]).outcome, "applied");
}

#[test]
fn kind_text_outside_the_grammar_is_out_of_range_not_an_unknown_kind() {
    // An unknown kind is `family.name@major` this build has not registered, kept for the
    // build that has; text that is not a kind at all is refused at the field, with no notice.
    for text in [
        "slab",
        "test.slab",
        "test.slab@01",
        "test.slab@1.2",
        "@1",
        "test.slab@",
        "bad family.name@1",
        "bad/name.x@1",
        ".name@1",
        "family.@1",
        "a..b@1",
        "a.b.@1",
        "a.B@1",
        "a.b@1 ",
    ] {
        let mut doc = base();
        doc["items"]["x"] = json!({
            "id": "x", "kind": text, "layer": "main", "name": "X", "order": "a0", "params": {}
        });
        let result = check(&doc);
        assert!(!result.ok, "{text}");
        assert!(
            result
                .issues
                .iter()
                .any(|i| i.code == "out_of_range" && i.path == "items/x/kind" && i.ids == ["x"]),
            "{text}: {:?}",
            result.issues
        );
        assert!(result.notices.is_empty(), "{text}: {:?}", result.notices);
    }
}

#[test]
fn the_document_id_follows_the_one_id_grammar() {
    // `id: ID` in the envelope: the same grammar as every key, refused with bad_id at `id`.
    for id in ["BAD/ID", "Doc", "a..b", "", "doc 1", "doc#1", "-doc"] {
        let mut doc = base();
        doc["id"] = json!(id);
        let result = check(&doc);
        assert!(!result.ok, "{id:?}");
        assert!(
            found(&result, "bad_id", "id"),
            "{id:?}: {:?}",
            result.issues
        );
    }
    let mut doc = base();
    doc["id"] = json!("doc-1.v2_a");
    assert!(check(&doc).ok);
}

#[test]
fn a_layers_role_and_locked_are_typed_and_closed() {
    // `role: content | annotation = content`, `locked: bool = false` (canvas primitives: Layer).
    for (field, value) in [
        ("role", json!(false)),
        ("role", json!("decoration")),
        ("locked", json!({})),
        ("locked", json!("true")),
    ] {
        let mut doc = base();
        doc["layers"]["main"][field] = value.clone();
        let result = check(&doc);
        assert!(!result.ok, "{field}: {value}");
        let path = format!("layers/main/{field}");
        assert!(
            found(&result, "out_of_range", &path),
            "{field}: {:?}",
            result.issues
        );
    }
    let mut doc = base();
    doc["layers"]["main"]["role"] = json!("annotation");
    doc["layers"]["main"]["locked"] = json!(true);
    assert!(check(&doc).ok, "{:?}", check(&doc).issues);
}

#[test]
fn a_profile_outside_the_closed_set_is_refused() {
    // canvas primitives: `profile: figure | film | scene | world | view | board | sheet |
    // chart | cells`; the shape's default aspect is chosen by it, so a typo must not pass.
    for profile in [
        "figure", "film", "scene", "world", "view", "board", "sheet", "chart", "cells",
    ] {
        let mut doc = base();
        doc["profile"] = json!(profile);
        assert!(check(&doc).ok, "{profile}");
    }
    let mut doc = base();
    doc["profile"] = json!("typo");
    let result = check(&doc);
    assert!(!result.ok);
    assert_eq!(result.issues.len(), 1);
    assert_eq!(result.issues[0].code, "out_of_range");
    assert_eq!(result.issues[0].path, "profile");
}

/// The code of the issue at a channel on `doc` targeting `target`, if any.
fn target_code(doc: &Value, target: &str) -> Option<&'static str> {
    let mut doc = doc.clone();
    doc["channels"] = json!({"c": {"target": target}});
    let result = check(&doc);
    result
        .issues
        .iter()
        .find(|i| i.path == "channels/c/target")
        .map(|i| i.code)
}

#[test]
fn a_path_into_another_section_resolves_only_where_a_value_is() {
    // No kind in this build gives `controls` a schema, so a field step there must reach a
    // value in the document itself: a key of an object or an index of a list.
    let mut doc = base();
    doc["controls"] = json!({"slider": {"role": "slider", "value": 1, "range": [0, 10]}});
    for target in ["controls/slider/value", "controls/slider/range/1"] {
        assert_eq!(target_code(&doc, target), None, "{target}");
    }
    for target in [
        "controls/slider/nonexistent",
        "controls/slider/value/deeper",
        "controls/slider/range/5",
        "controls/slider/range/x",
    ] {
        assert_eq!(
            target_code(&doc, target),
            Some("ref_unresolved"),
            "{target}"
        );
    }
}

#[test]
fn a_step_inside_a_param_resolves_only_where_a_value_is() {
    // A camera's `orbit/azimuth` is a part of its `orbit` param (#671); no kind gives a
    // param's parts a schema, so each step must reach a value the item holds.
    let mut doc = base();
    let mut cam = item("cam", "main", Value::Null);
    cam["params"] = json!({"orbit": {"azimuth": 0, "elevation": 35}, "target": [0, 0.5, 0]});
    doc["items"] = json!({"cam": cam});
    for target in [
        "items/cam/params/orbit/azimuth",
        "items/cam/params/target/1",
    ] {
        assert_eq!(target_code(&doc, target), None, "{target}");
    }
    for target in [
        "items/cam/params/orbit/roll",
        "items/cam/params/orbit/azimuth/deeper",
        "items/cam/params/target/3",
        "items/cam/params/fov/x",
    ] {
        assert_eq!(
            target_code(&doc, target),
            Some("ref_unresolved"),
            "{target}"
        );
    }
}

#[test]
fn a_step_inside_a_param_left_out_at_its_default_resolves_where_the_default_has_it() {
    for params in [json!({}), json!({"shift": [0, 0]})] {
        let mut doc = base();
        let mut cam = item("cam", "main", Value::Null);
        cam["kind"] = json!("camera@1");
        cam["params"] = params;
        doc["items"] = json!({ "cam": cam });
        for (step, code) in [
            ("shift/0", None),
            ("shift/2", Some("ref_unresolved")),
            ("fov/x", Some("ref_unresolved")),
            ("orbit/azimuth", Some("ref_unresolved")),
        ] {
            let target = format!("items/cam/params/{step}");
            assert_eq!(target_code(&doc, &target), code, "{target}");
        }
    }
}

#[test]
fn issues_and_notices_sort_the_same_whatever_order_they_were_found_in() {
    let issue = |path: &str| Issue::error("out_of_range", "x", path.into(), Value::Null, "w");
    let mut forward = vec![issue("items/x/a"), issue("items/x/b")];
    let mut backward = vec![issue("items/x/b"), issue("items/x/a")];
    sort_issues(&mut forward);
    sort_issues(&mut backward);
    let paths = |v: &[Issue]| v.iter().map(|i| i.path.clone()).collect::<Vec<_>>();
    assert_eq!(paths(&forward), paths(&backward));
    let notice = |path: &str| Notice {
        code: "unknown_kind",
        ids: vec!["x".into()],
        path: path.into(),
        actual: Value::Null,
        what: String::new(),
        migration: None,
        replaced_by: None,
        close: Vec::new(),
    };
    let mut forward = vec![notice("items/x/a"), notice("items/x/b")];
    let mut backward = vec![notice("items/x/b"), notice("items/x/a")];
    sort_notices(&mut forward);
    sort_notices(&mut backward);
    let paths = |v: &[Notice]| v.iter().map(|n| n.path.clone()).collect::<Vec<_>>();
    assert_eq!(paths(&forward), paths(&backward));
}

#[test]
fn a_look_field_other_than_asset_and_theme_is_an_unknown_field_at_its_path() {
    let at_look = |look: Value| -> Vec<String> {
        let mut doc = base();
        doc["look"] = look;
        let result = check(&doc);
        let named = result.issues.iter().filter(|i| i.path.starts_with("look"));
        named.map(|i| format!("{} {}", i.code, i.path)).collect()
    };
    assert!(at_look(json!({"asset": "clean@1", "theme": "light"})).is_empty());
    assert_eq!(
        at_look(json!({"asset": "clean@1", "edges": {"role": "ink"}})),
        ["unknown_field look/edges"]
    );
}

#[test]
fn a_drawn_forms_function_tables_are_checked_as_tables_and_never_an_unknown_field() {
    let mut doc = base();
    doc[crate::table::HELD_BY_ITEMS] = json!({"m.plane": {"x": [-4, 4], "y": [-3, 3]}});
    let held = check(&doc);
    assert!(held.ok, "{:?}", held.issues);
    doc[crate::table::HELD_BY_ITEMS]["m.flat"] = json!({"x": [1, 1], "y": [0, 2]});
    let bad = check(&doc);
    assert!(
        found(&bad, "out_of_range", "function_tables/m.flat"),
        "{:?}",
        bad.issues
    );
    assert!(!found(&bad, "unknown_field", "function_tables"));
}

#[test]
fn a_frame_relative_length_draws_as_the_u_the_check_reads() {
    let doc = json!({"size": [800, 400], "items": {"t": {"kind": "text@1",
            "params": {"size": "0.2fh", "box": ["0.125fw", 0, 40, 40], "text": "Sixty"}}}});
    let drawn = expands::drawn(&doc, &[]);
    let params = &drawn["items"]["t"]["params"];
    assert_eq!(params["size"], json!(80.0));
    assert_eq!(params["box"], json!([100.0, 0, 40, 40]));
    assert_eq!(params["text"], json!("Sixty"));
}
