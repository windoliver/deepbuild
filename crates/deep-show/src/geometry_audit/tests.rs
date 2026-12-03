use super::*;

fn audited(at: Value, parent: Option<&str>, check: Value) -> DocRun {
    let solid = |id: &str, size: [f64; 3], at: Value| json!({"id": id, "kind": "mark.box@1", "layer": "main", "name": id, "order": "a1", "params": {"size": size}, "at": at});
    let mut piece = solid("piece", [1.0; 3], at);
    if let Some(p) = parent {
        piece["parent"] = json!(p);
    }
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [64, 64],
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "collections": {"kit": {"members": ["piece"]}},
        "items": {"floor": solid("floor", [6.0, 0.2, 6.0], json!({"pos": [0, -0.1, 0]})), "piece": piece},
    });
    let mut input =
        json!({"kind": GEOMETRY_AUDIT, "scope": "scene", "support": {"floating": ["floor"]}});
    input
        .as_object_mut()
        .expect("an object")
        .extend(check.as_object().expect("an object").clone());
    audit_document(&Audit {
        doc,
        input: &input,
        approved: &BTreeSet::new(),
        samples_only: false,
        overlaps_only: false,
        assemblies_at_rest: false,
        support: None,
    })
}

#[test]
fn a_turned_piece_is_snapped_by_ops_and_a_parented_one_in_words() {
    let grid = json!({"grid": {"unit": 1, "sub": 0.5, "items": "kit"}});
    let turned = audited(
        json!({"pos": [2, 0.5, 0], "rot": [0, 80, 0]}),
        None,
        grid.clone(),
    )
    .issues;
    assert_eq!(turned.len(), 1, "{turned:?}");
    assert_eq!(
        (&turned[0]["code"], &turned[0]["ids"]),
        (&json!("geometry.off_grid"), &json!(["piece"]))
    );
    let ops = turned[0]["fix"].as_array().expect("the fix is patch ops");
    assert_eq!(
        ops[0],
        json!({"op": "set", "id": "piece", "path": "items/piece/at/pos", "value": [2.0, 0.5, 0.0]})
    );
    assert_eq!(
        (&ops[1]["op"], &ops[1]["path"]),
        (&json!("set"), &json!("items/piece/at/rot/1"))
    );
    assert!(
        (ops[1]["value"].as_f64().expect("a yaw") - 90.0).abs() < 1e-9,
        "{ops:?}"
    );
    let parented = audited(json!({"pos": [2.05, 0.6, 0]}), Some("floor"), grid).issues;
    assert_eq!(parented.len(), 1, "{parented:?}");
    assert_eq!(parented[0]["code"], "geometry.off_grid");
    assert!(parented[0]["fix"].is_string(), "{parented:?}");
}

#[test]
fn a_collection_the_document_lacks_is_never_passed_over() {
    let check =
        json!({"grid": {"sub": 0.5, "items": "nope"}, "seams": {"pairs": [["kit", "nope"]]}});
    let run = audited(json!({"pos": [2, 0.5, 0]}), None, check);
    assert_eq!(run.not_run, ["grid", "seams"]);
    assert!(run.issues.is_empty(), "{:?}", run.issues);
}
