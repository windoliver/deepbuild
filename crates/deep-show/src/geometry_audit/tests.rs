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
        planted: None,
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

fn scene(items: Value, rest: Value) -> Value {
    let mut doc = json!({
        "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [64, 64],
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "items": items,
    });
    doc.as_object_mut()
        .expect("an object")
        .extend(rest.as_object().expect("an object").clone());
    doc
}

fn swept(doc: Value, sweeps: Value) -> DocRun {
    let input = json!({"kind": GEOMETRY_AUDIT, "scope": "scene", "states": ["rest", "sweeps"],
        "sweeps": sweeps, "support": {"floating": ["floor", "jar"]}});
    audit_document(&Audit {
        doc,
        input: &input,
        approved: &BTreeSet::new(),
        samples_only: false,
        overlaps_only: false,
        assemblies_at_rest: false,
        support: None,
        planted: None,
    })
}

#[test]
fn a_part_the_cover_angle_lowers_is_swept_with_the_angle() {
    let doc = scene(
        json!({
            "cover": {"id": "cover", "kind": "spread@1", "layer": "main", "name": "cover", "order": "a1",
                "params": {"pages": ["left", "right"], "size": [2400, 1600], "angle": 0}},
            "jar": {"id": "jar", "kind": "mark.box@1", "layer": "main", "name": "jar", "order": "a2",
                "params": {"size": [0.2, 0.2, 0.2]}, "at": {"pos": [-0.6, 2.0, 0.8]}},
        }),
        json!({"requires": {"modules": {"scene3d": "^1", "popup": "^1"}},
            "drivers": {"lower": {"target": "items/jar/at/pos/1", "expr": "(180 - a) * 0.01", "vars": {"a": "items/cover/params/angle"}, "fallback": 1.8}}}),
    );
    let run = swept(doc, json!({"cover": 7}));
    let sunk: Vec<&Value> = run
        .issues
        .iter()
        .filter(|i| i["code"] == deep_canvas::geometry_audit::OVERLAP)
        .filter(|i| {
            i["ids"]
                .as_array()
                .is_some_and(|ids| ids.contains(&json!("jar")))
        })
        .collect();
    assert!(
        !sunk.is_empty(),
        "open flat, the jar sits 0.1 m into the left page: {:?}",
        run.issues
    );
    assert!(
        sunk.iter().all(|i| i["sweep"]["control"] == "cover"),
        "{sunk:?}"
    );
}

#[test]
fn stages_toggles_and_presses_are_each_swept_at_their_values() {
    let solid = |id: &str, size: [f64; 3], y: f64| json!({"id": id, "kind": "mark.box@1", "layer": "main", "name": id, "order": "a1", "params": {"size": size}, "at": {"pos": [0, y, 0]}});
    let doc = scene(
        json!({"floor": solid("floor", [6.0, 0.2, 6.0], -0.1), "jar": solid("jar", [1.0, 1.0, 1.0], 0.5)}),
        json!({"controls": {
            "level": {"kind": "stages", "class": "document", "label": "Level", "role": "radiogroup", "default": "up",
                "stages": {"up": {"label": "Up", "set": {"items/jar/at/pos/1": 0.5}}, "down": {"label": "Down", "set": {"items/jar/at/pos/1": 0.2}}}},
            "lit": {"kind": "toggle", "class": "document", "label": "Lit", "role": "switch", "default": false},
            "push": {"kind": "press", "class": "document", "label": "Push", "role": "button"},
        }}),
    );
    let run = swept(doc, json!({}));
    assert!(run.not_run.is_empty(), "{:?}", run.not_run);
    let found: Vec<(&Value, &Value)> = run
        .issues
        .iter()
        .map(|i| (&i["code"], &i["sweep"]["control"]))
        .collect();
    assert_eq!(
        found,
        [(
            &json!(deep_canvas::geometry_audit::OVERLAP),
            &json!("level")
        )],
        "{:?}",
        run.issues
    );
}

#[test]
fn a_common_page_turn_preserves_contacts_and_still_finds_a_collision_between_samples() {
    let run = |turn: bool, crossing: bool| {
        let mut doc = scene(
            json!({
                "cover":{"id":"cover","kind":"spread@1","layer":"main","order":"a1","params":{"pages":["left","right"],"size":[1000,800],"angle":0}},
                "hinge":{"id":"hinge","kind":"group@1","layer":"main","order":"a2","params":{},"at":{"rot":[0,0,0]}},
                "floor":{"id":"floor","kind":"mark.box@1","layer":"main","order":"a3","parent":"hinge","params":{"size":[0.2,0.2,0.2]},"at":{"pos":[1.3,0.1,0]}},
                "jar":{"id":"jar","kind":"mark.box@1","layer":"main","order":"a4","parent":"hinge","params":{"size":[0.2,0.2,0.2]},"at":{"pos":[1.3,0.3,0]}}
            }),
            json!({"requires":{"modules":{"scene3d":"^1","popup":"^1"}},"drivers":{}}),
        );
        if turn {
            doc["drivers"]["page"] = json!({"target":"items/hinge/at/rot/2","expr":"90 - angle * 0.5","vars":{"angle":"items/cover/params/angle"}});
        }
        if crossing {
            doc["drivers"]["slide"] = json!({"target":"items/jar/at/pos/1","expr":"0.1 + (angle - 45) / 100","vars":{"angle":"items/cover/params/angle"}});
        }
        swept(doc, json!({"cover": 2}))
    };
    for turn in [false, true] {
        let hit = run(turn, true);
        assert!(
            hit.issues.iter().any(|i| {
                i["code"] == deep_canvas::geometry_audit::OVERLAP
                    && i["sweep"]["value"]
                        .as_f64()
                        .is_some_and(|a| a > 0.0 && a < 180.0)
            }),
            "{:?}",
            hit.issues
        );
        let clear = run(turn, false);
        assert!(clear.issues.is_empty(), "{:?}", clear.issues);
        assert!(clear.refused.is_empty(), "{:?}", clear.refused);
    }
}
