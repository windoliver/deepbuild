mod common;

use common::{Side, Store};
use serde_json::{json, Value};

const DOC: &str = "01JB1790D00000000000000021";
const OTHER: &str = "01JB1790D00000000000000022";

fn world(evidence: &Store, recorded: Value, width: u32) -> Value {
    let session =
        json!({"thread": "thread-alpha", "name": "alpha", "process": {"pid": 0, "start": 0}});
    json!({"evidence": evidence.0, "record": {}, "packs": [],
        "sessions": {"alpha": session},
        "panels": {"main": {"rect": [0, 0, width, 200]}},
        "docs": {DOC: {"panel": "main", "recorded": recorded}, OTHER: {"panel": "main"}}})
}

fn board(image: &str) -> Value {
    let license = json!({"id": "cc0", "terms": "CC0 1.0", "shareable": true, "credit": "a #1790 test fixture"});
    json!({"format": 1, "profile": "board", "title": "Probe", "description": "A probe.", "size": [320, 200],
        "assets": {"image": {"sha256": image.repeat(64), "license": license}},
        "items": {"card": {"id": "card", "kind": "rect@1", "name": "card", "order": "a0",
            "params": {"box": [0, 0, 40, 40], "paint": {"fill": {"role": "ink"}}}}}})
}

fn shown(side: &mut Side, doc: &str, image: &str) -> Value {
    let call =
        json!({"call": "deep_show", "session": "alpha", "doc": doc, "document": board(image)});
    let answer = side.line(json!({"call": call}));
    let (reply, presented) = (&answer["reply"], &answer["presented"]);
    assert_eq!(reply["outcome"], "presented", "{reply}");
    assert_eq!(presented["closure"], reply["closure"], "the show's listing");
    presented.clone()
}

fn widened(side: &mut Side, patch: &str, base: &Value, width: u32) -> Value {
    let ops = json!([{"op": "set", "id": "card", "path": "items/card/params/box", "value": [0, 0, width, 40]}]);
    let patch =
        json!({"patch": patch, "doc": DOC, "base": base["rev"], "reason": "a test", "ops": ops});
    let call = json!({"call": "deep_show", "session": "alpha", "doc": DOC, "patch": patch});
    let answer = side.line(json!({"call": call}));
    assert_eq!(answer["reply"]["outcome"], "applied", "{}", answer["reply"]);
    answer["presented"].clone()
}

fn recorded(presented: &Value, beside_the_document: &[&Value]) -> Value {
    let writer = &presented["writer"];
    let [kind, id] = ["kind", "id"].map(|k| writer[k].as_str().expect("a writer"));
    let mut evidence = vec![&presented["hash"]];
    evidence.extend(beside_the_document);
    json!({"rev": presented["rev"], "writer": format!("{kind}:{id}"), "patch": presented["patch"],
        "hash": presented["hash"], "evidence": evidence})
}

#[test]
fn a_revision_that_changes_no_reference_names_the_listing_of_the_one_before_it() {
    let evidence = Store::new("1790-named");
    let mut side = Side::open(world(&evidence, json!([]), 320));
    let first = shown(&mut side, DOC, "a");
    assert!(first["closure"].is_string(), "{first}");
    let wider = widened(&mut side, "01JB1790P00000000000000021", &first, 50);
    assert_eq!(wider["closure"], first["closure"], "a value alone changed");
    let swapped = shown(&mut side, DOC, "b");
    assert_ne!(swapped["closure"], first["closure"], "an asset changed");

    side.line(json!({"world": world(&evidence, json!([]), 400)}));
    let replayed = widened(&mut side, "01JB1790P00000000000000022", &swapped, 60);
    assert_eq!(
        replayed["closure"], swapped["closure"],
        "after the kept calls were played again"
    );
    drop(side);

    let rows = [first, wider, swapped, replayed.clone()];
    let rows: Vec<Value> = rows.iter().map(|p| recorded(p, &[&p["closure"]])).collect();
    let mut again = Side::open(world(&evidence, json!(rows), 320));
    let after = widened(&mut again, "01JB1790P00000000000000023", &replayed, 70);
    assert_eq!(after["closure"], replayed["closure"], "after a restart");
}

#[test]
fn a_restarted_hub_takes_no_listing_it_cannot_tell_for_the_revisions_own() {
    let evidence = Store::new("1790-untold");
    let mut side = Side::open(world(&evidence, json!([]), 320));
    let other = shown(&mut side, OTHER, "a");
    let first = shown(&mut side, DOC, "a");
    let second = shown(&mut side, DOC, "b");
    let third = shown(&mut side, DOC, "a");
    drop(side);
    assert_ne!(first["closure"], third["closure"]);

    let gone = json!("0".repeat(64));
    let own = &third["closure"];
    let untold: [(&str, Vec<&Value>); 4] = [
        ("none", vec![]),
        ("another document's", vec![&other["closure"]]),
        ("one that is gone", vec![&gone]),
        ("two", vec![&first["closure"], own]),
    ];
    for (named, beside) in untold {
        let rows = json!([
            recorded(&second, &[&second["closure"]]),
            recorded(&third, &beside)
        ]);
        let mut again = Side::open(world(&evidence, rows, 320));
        let next = widened(&mut again, "01JB1790P00000000000000024", &third, 50);
        let taken: Vec<&Value> = [&first, &third, &other]
            .iter()
            .map(|p| &p["closure"])
            .collect();
        assert!(next["closure"].is_string(), "{named}: {next}");
        assert!(!taken.contains(&&next["closure"]), "{named}: {next}");
    }
}

#[test]
fn a_document_in_a_state_folder_opens_again_and_names_the_same_listing() {
    let root = Store::new("1790-state");
    let state = root.0.join("state");
    let stored = json!({"format": 1, "profile": "board", "title": "Probe", "description": "A probe.",
        "size": [320, 200], "items": {}});
    let play = |calls: Value| {
        let mut scenario = common::scenario(&root.0.join("evidence"), &[DOC], calls);
        scenario["docs"][DOC]["document"] = stored.clone();
        scenario["state"] = json!(state);
        common::replies(&scenario)
    };
    let widen = |patch: &str, base: u64, width: u32| {
        json!({"call": "deep_show", "session": "sess-alpha", "doc": DOC, "patch": {
            "patch": patch, "doc": DOC, "base": base, "reason": "a test",
            "ops": [{"op": "set", "id": "card", "path": "items/card/params/box", "value": [0, 0, width, 40]}]}})
    };
    let show =
        json!({"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": board("a")});
    let first = play(json!([show, widen("01JB1790P00000000000000031", 1, 50)]));
    assert_eq!(first[1]["outcome"], "applied", "{first:?}");
    let again = play(json!([widen("01JB1790P00000000000000032", 2, 60)]));
    assert_eq!(again[0]["outcome"], "applied", "after a restart: {again:?}");

    let record = std::fs::read_to_string(state.join("record.jsonl")).expect("the record");
    let named: Vec<Value> = record
        .lines()
        .map(|line| serde_json::from_str::<Value>(line).expect("an event"))
        .map(|line| {
            let hashes = line["event"]["evidence"].as_array().expect("hashes");
            hashes.last().expect("a hash").clone()
        })
        .collect();
    assert_eq!(named, vec![first[0]["closure"].clone(); 3]);
}

fn names_listed(evidence: &Store, document: Value) -> Vec<(String, String)> {
    let mut side = Side::open(world(evidence, json!([]), 320));
    let call = json!({"call": "deep_show", "session": "alpha", "doc": DOC, "document": document});
    let answer = side.line(json!({"call": call}));
    assert_eq!(answer["reply"]["outcome"], "presented", "{answer}");
    let sha = answer["reply"]["closure"].as_str();
    let sha = sha.unwrap_or_else(|| panic!("no listing: {answer}"));
    let listing: Value =
        serde_json::from_slice(&common::kept(&evidence.0, sha)).expect("a listing");
    let entries = listing["entries"].as_array().expect("its entries");
    let text = |e: &Value, k: &str| e[k].as_str().expect("text").to_string();
    entries
        .iter()
        .filter(|e| e["role"] != "pack")
        .map(|e| (text(e, "name"), text(e, "sha256")))
        .collect()
}

#[test]
fn a_listing_names_the_mesh_a_worlds_shape_is_built_from() {
    let evidence = Store::new("1790-world-mesh");
    let block = include_bytes!("../../../packages/jobs/game/fixtures/block.glb");
    let mesh = common::put(&evidence.0, block);
    let document = json!({"format": 1, "profile": "scene", "title": "A yard", "description": "A block falls.",
        "size": [64, 64], "camera": "cam", "transport": {"span": "2s", "frame_rate": [60, 1]},
        "requires": {"modules": {"scene3d": "^1", "physics": "^1"}},
        "items": {"cam": {"id": "cam", "kind": "camera@1", "name": "cam", "order": "a0", "params": {
            "projection": "orthographic", "position": [0, 0, 5], "target": [0, 0, 0],
            "view_width": 2, "near": 0.05, "far": 100}}},
        "worlds": {"yard": {
            "kind": "physics.world@1", "dimensions": 3, "step_rate": 60, "gravity": [0, -9.81, 0],
            "backend": {"name": "rapier3d", "version": "=0.36.1"}, "checkpoint": {"every": 60},
            "capacity": {"bodies": 2, "shapes": 2, "joints": 0, "contacts": 32, "particles": 0},
            "contact_materials": {"m": {"density": 1000}},
            "shapes": {"slab": {"kind": "box", "half": [10, 0.5, 10]},
                       "block": {"kind": "convex", "from": {"asset": mesh}}},
            "bodies": {
                "ground": {"kind": "static", "shapes": [{"shape": "slab", "contact_material": "m"}], "pose": {"pos": [0, -0.5, 0]}},
                "block": {"kind": "dynamic", "shapes": [{"shape": "block", "contact_material": "m"}], "pose": {"pos": [0, 4, 0]}}}}}});
    assert_eq!(
        names_listed(&evidence, document),
        [("worlds/yard/shapes/block/from/asset".to_string(), mesh)]
    );
}

#[test]
fn a_card_whose_text_reads_as_a_hash_is_presented_and_its_listing_reads_whole() {
    let evidence = Store::new("1790-words");
    let image = common::put(&evidence.0, b"an image");
    let mut document = board("a");
    document["assets"]["image"]["sha256"] = json!(image);
    document["items"]["words"] = json!({"id": "words", "kind": "text@1", "name": "words", "order": "a1",
        "params": {"font": "serif", "size": 8, "at": [10, 100], "text": "c3".repeat(32), "paint": {"fill": {"role": "ink"}}}});
    let listed = names_listed(&evidence, document);
    let elsewhere = Store::new("1790-words-elsewhere");
    for (_, sha) in &listed {
        let whole = common::kept(&evidence.0, sha);
        assert_eq!(&common::put(&elsewhere.0, &whole), sha);
    }
    assert_eq!(listed, [("image".to_string(), image)]);
}

#[test]
fn a_field_that_names_itself_is_listed_and_the_core_answers_the_next_call() {
    let evidence = Store::new("1790-names-itself");
    let mut side = Side::open(world(&evidence, json!([]), 320));
    let path = "items/card/lod/bands/0/params/variants/q/value";
    let mut document = board("a");
    document["items"]["card"]["lod"] = json!({"bands": [{"below_px": 20, "show": "box",
        "params": {"variants": {"q": {"path": path, "value": "b2".repeat(32)}}}}]});
    let call = json!({"call": "deep_show", "session": "alpha", "doc": DOC, "document": document});
    let answer = side.line(json!({"call": call}));
    assert_eq!(answer["reply"]["outcome"], "presented", "{answer}");
    let sha = answer["reply"]["closure"].as_str().expect("a listing");
    let listing: Value =
        serde_json::from_slice(&common::kept(&evidence.0, sha)).expect("a listing");
    let entries = listing["entries"].as_array().expect("its entries");
    assert!(entries.iter().any(|e| e["name"] == path), "{listing}");
    shown(&mut side, OTHER, "a");
}
