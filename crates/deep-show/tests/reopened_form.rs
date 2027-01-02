mod common;

use common::{Side, Store};
use serde_json::{json, Value};

const DOC: &str = "01JB1790D00000000000000071";
const PATCH: &str = "01JB1790P00000000000000071";
const UNDO: &str = "01JB1790P00000000000000072";

fn open(evidence: &Store, recorded: Value, packs: &Value) -> Side {
    let session =
        json!({"thread": "thread-alpha", "name": "alpha", "process": {"pid": 0, "start": 0}});
    Side::open(json!({"evidence": evidence.0, "record": {}, "packs": packs,
        "sessions": {"alpha": session},
        "panels": {"main": {"rect": [0, 0, 320, 200]}},
        "docs": {DOC: {"panel": "main", "recorded": recorded}}}))
}

fn board(items: Value) -> Value {
    json!({"format": 1, "profile": "board", "title": "Probe", "description": "A probe.",
        "size": [320, 200], "items": items})
}

fn placed(at: Value) -> Value {
    json!({"id": "card", "kind": "rect@1", "name": "card", "order": "a0", "at": at,
        "params": {"box": [0, 0, 40, 40], "paint": {"fill": {"role": "ink"}}}})
}

fn unplaced() -> Value {
    let mut card = placed(json!({}));
    card.as_object_mut().expect("the card").remove("at");
    card
}

fn nodes_of(side: &mut Side) -> Vec<String> {
    let answer = side.line(json!({"call": {"call": "eval", "doc": DOC, "t": 0}}));
    let nodes = answer["reply"]["nodes"].as_array().expect("nodes");
    assert!(!nodes.is_empty(), "{answer}");
    let told = |n: &Value| {
        format!(
            "{} {} key {} result {}",
            n["operator"], n["item"], n["key"], n["result"]
        )
    };
    nodes.iter().map(told).collect()
}

fn queried(side: &mut Side, path: &str) -> Vec<String> {
    let query = json!({"call": "deep_query", "session": "alpha", "doc": DOC,
        "paths": [path], "at": ["0s"]});
    let reply = side.line(json!({"call": query}))["reply"].take();
    let [value, key] = ["values", "keys"].map(|held| reply[held][path][0].clone());
    vec![format!("{path} key {key}"), format!("{path} is {value}")]
}

fn wrote(side: &mut Side, mut call: Value, outcome: &str) -> Value {
    let named = json!({"call": "deep_show", "session": "alpha", "doc": DOC});
    for (field, value) in named.as_object().expect("fields") {
        call[field] = value.clone();
    }
    let answer = side.line(json!({ "call": call }));
    assert_eq!(answer["reply"]["outcome"], json!(outcome), "{answer}");
    let presented = &answer["presented"];
    let [kind, id] = ["kind", "id"].map(|k| presented["writer"][k].as_str().expect("a writer"));
    json!({"rev": presented["rev"], "writer": format!("{kind}:{id}"),
        "patch": presented["patch"], "hash": presented["hash"],
        "evidence": [presented["hash"], presented["closure"]]})
}

fn setting(path: &str, value: Value) -> Value {
    let id = path.split('/').nth(1);
    let ops = json!([{"op": "set", "id": id, "path": path, "value": value}]);
    json!({"patch": {"patch": PATCH, "doc": DOC, "base": 1, "reason": "a test", "ops": ops}})
}

fn document_and_reopened<R>(
    evidence: &Store,
    packs: &Value,
    document: Value,
    patches: &[Value],
    read: impl Fn(&mut Side) -> R,
) -> [R; 2] {
    let mut side = open(evidence, json!([]), packs);
    let shown = json!({ "document": document });
    let mut rows = vec![wrote(&mut side, shown, "presented")];
    rows.extend(
        patches
            .iter()
            .map(|p| wrote(&mut side, p.clone(), "applied")),
    );
    let first = read(&mut side);
    drop(side);
    [first, read(&mut open(evidence, json!(rows), packs))]
}

fn first_and_reopened<R>(name: &str, card: Value, read: impl Fn(&mut Side) -> R) -> [R; 2] {
    let document = board(json!({ "card": card }));
    document_and_reopened(&Store::new(name), &json!([]), document, &[], read)
}

fn evaluated(side: &mut Side, paths: &[&str]) -> Vec<Value> {
    let call = json!({"call": "eval", "doc": DOC, "t": 0, "paths": paths});
    let reply = side.line(json!({ "call": call }))["reply"].take();
    paths.iter().map(|p| reply["values"][*p].clone()).collect()
}

fn read_back(side: &mut Side) -> String {
    let answer = side.line(json!({"call": {"call": "read", "doc": DOC}}));
    answer["reply"]["document"].to_string()
}

fn assert_reopens_alike(name: &str, card: Value, read: impl Fn(&mut Side) -> Vec<String>) {
    let [first, again] = first_and_reopened(name, card, read);
    assert_eq!(first.len(), again.len());
    let parted = first.iter().zip(&again).filter(|(a, b)| a != b);
    let parted: Vec<String> = parted
        .map(|(a, b)| format!("{a}\n  reopened {b}"))
        .collect();
    assert!(parted.is_empty(), "{}", parted.join("\n"));
}

#[test]
fn an_item_placed_at_the_default_place_evaluates_the_same_reopened() {
    let card = placed(json!({"pos": [0, 0, 0]}));
    assert_reopens_alike("1790-reopen-default", card, nodes_of);
}

#[test]
fn an_item_placed_finer_than_its_field_holds_evaluates_the_same_reopened() {
    let card = placed(json!({"pos": [0.1234567891, 0, 0]}));
    assert_reopens_alike("1790-reopen-fine", card, nodes_of);
}

#[test]
fn an_item_without_a_place_evaluates_the_same_reopened() {
    assert_reopens_alike("1790-reopen-absent", unplaced(), nodes_of);
}

#[test]
fn an_item_moved_from_the_default_place_evaluates_the_same_reopened() {
    let card = placed(json!({"pos": [1, 0, 0]}));
    assert_reopens_alike("1790-reopen-moved", card, nodes_of);
}

#[test]
fn a_fraction_its_field_holds_reads_as_it_was_written() {
    let card = placed(json!({"pos": [0.1, 0, 0]}));
    let path = "items/card/at/pos/0";
    let read = |side: &mut Side| queried(side, path)[1].clone();
    let written = format!("{path} is 0.1");
    let both = first_and_reopened("1790-reopen-fraction", card, read);
    assert_eq!(both, [written.clone(), written]);
}

#[test]
fn a_field_written_at_its_default_reads_as_that_default_first_shown_and_reopened() {
    let card = json!({"id": "card", "kind": "test.rect@1", "name": "card", "order": "a0",
        "visible": true, "params": {"w": 100, "h": 20}});
    let paths = ["items/card/params/w", "items/card/visible"];
    let told = ["100", "true"];
    let evaluated = |side: &mut Side| {
        let call = json!({"call": "eval", "doc": DOC, "t": 0, "paths": paths});
        let reply = side.line(json!({"call": call}))["reply"].take();
        paths.map(|path| reply["values"][path].to_string())
    };
    let both = first_and_reopened("1790-reopen-evaluated", card.clone(), evaluated);
    assert_eq!(both, [told.map(String::from), told.map(String::from)]);
    for path in paths {
        let read = |side: &mut Side| queried(side, path);
        assert_reopens_alike("1790-reopen-queried", card.clone(), read);
    }
}

#[test]
fn a_pivot_and_a_shear_written_at_their_default_read_as_it_first_shown_and_reopened() {
    let card = placed(json!({"pos": [1, 0, 0], "pivot": [0, 0, 0], "shear": 0}));
    let paths = [
        "items/card/at/pivot/0",
        "items/card/at/pivot/2",
        "items/card/at/shear",
    ];
    let read = |side: &mut Side| -> Vec<Option<f64>> {
        evaluated(side, &paths).iter().map(Value::as_f64).collect()
    };
    let both = first_and_reopened("1790-reopen-pivot", card, read);
    assert_eq!(both, [vec![Some(0.0); 3], vec![Some(0.0); 3]]);
}

#[test]
fn a_part_of_a_default_its_writer_replaced_reads_as_nothing() {
    let card = json!({"id": "card", "kind": "test.rect@1", "name": "card", "order": "a0",
        "params": {"w": 90, "h": 20, "fill": {"role": "ink"}}});
    let read = |side: &mut Side| evaluated(side, &["items/card/params/fill/0"]);
    let both = first_and_reopened("1790-reopen-replaced", card, read);
    assert_eq!(both, [[Value::Null], [Value::Null]]);
}

#[test]
fn a_patched_document_reads_and_evaluates_the_same_reopened() {
    for (name, to) in [("fine", json!(0.1234567891)), ("default", json!(0))] {
        let card = placed(json!({"pos": [1, 0, 0], "rot": [0, 0, 0]}));
        let [first, again] = document_and_reopened(
            &Store::new(&format!("1790-reopen-patched-{name}")),
            &json!([]),
            board(json!({ "card": card })),
            &[setting("items/card/at/pos/0", to)],
            |side| (read_back(side), nodes_of(side)),
        );
        assert_eq!(first, again, "{name}");
    }
}

#[test]
fn a_patch_writes_one_part_of_a_default_left_out_and_its_undo_takes_it_back() {
    let camera = json!({"id": "cam", "kind": "camera@1", "name": "cam", "order": "a1",
        "params": {"projection": "orthographic", "view_width": 320}});
    let mut document = board(json!({"card": unplaced(), "cam": camera}));
    document["camera"] = json!("cam");
    let moves = setting("items/cam/params/target/1", json!(5));
    let undo = json!({"undo": {"patch": UNDO, "of": PATCH}});
    for (name, patches, target) in [
        ("part", vec![moves.clone()], json!([0, 5, 0])),
        ("undone", vec![moves, undo], json!([0, 0, 0])),
    ] {
        let both = document_and_reopened(
            &Store::new(&format!("1790-reopen-{name}")),
            &json!([]),
            document.clone(),
            &patches,
            |side| evaluated(side, &["items/cam/params/target"]),
        );
        assert_eq!(both, [[target.clone()], [target]], "{name}");
    }
}

#[test]
fn a_patch_that_writes_what_its_item_already_holds_changes_nothing() {
    let card = placed(json!({"pos": [0.1234567891, 0, 0], "rot": [0, 0, 0]}));
    let evidence = Store::new("1790-reopen-no-change");
    let mut side = open(&evidence, json!([]), &json!([]));
    let document = json!({"document": board(json!({ "card": card }))});
    wrote(&mut side, document, "presented");
    for (path, value) in [
        ("items/card/at/pos/0", json!(0.1234567891)),
        ("items/card/at/rot", json!([0, 0, 0])),
    ] {
        let mut call = setting(path, value);
        for (field, value) in [("call", "deep_show"), ("session", "alpha"), ("doc", DOC)] {
            call[field] = json!(value);
        }
        let reply = side.line(json!({ "call": call }))["reply"].take();
        assert_eq!(reply["code"], "no_change", "{path}: {reply}");
    }
}

#[test]
fn a_number_the_record_cannot_keep_refuses_its_revision() {
    let evidence = Store::new("1790-reopen-unkept");
    let mut side = open(&evidence, json!([]), &json!([]));
    let mut document = board(json!({ "card": unplaced() }));
    document["seed"] = json!(9_007_199_254_740_993_u64);
    let call = json!({"call": "deep_show", "session": "alpha", "doc": DOC, "document": document});
    let reply = side.line(json!({ "call": call }))["reply"].take();
    let issue = &reply["issues"][0];
    assert_eq!(
        [&reply["outcome"], &issue["code"], &issue["path"]],
        ["refused", "out_of_range", "seed"],
        "{reply}"
    );
}

fn kicked() -> Value {
    let world = json!({"kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 4,
        "gravity": [0, -9.81, 0], "mode": "dynamic",
        "capacity": {"bodies": 1, "shapes": 1, "joints": 0, "contacts": 4, "particles": 0},
        "contact_materials": {"leather": {"friction": 0.5, "restitution": 0.4, "density": 80}},
        "shapes": {"ball": {"kind": "sphere", "radius": 0.11}},
        "bodies": {"ball": {"kind": "dynamic", "mass": 0.43, "pose": {"pos": [0, 0.1234567891, 0]},
            "shapes": [{"shape": "ball", "contact_material": "leather"}],
            "velocity": {"linear": [6.0, 3, 0.4]}}},
        "outputs": {"ball": {"from": "ball", "read": "pose", "to": "items/ball/at"}}});
    let mark = |id: &str, kind: &str, size: Value, pos: Value| {
        json!({"id": id, "kind": kind, "name": id, "order": "a1", "visible": true,
            "params": {"size": size, "paint": {"fill": {"role": "ink"}}}, "at": {"pos": pos}})
    };
    json!({"format": 1, "profile": "scene", "title": "Kicked", "description": "A ball kicked.",
        "size": [320, 180], "camera": "cam", "transport": {"span": "1s", "frame_rate": [60, 1]},
        "requires": {"modules": {"scene3d": "^1"}}, "worlds": {"lab": world},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "cam", "order": "a0",
                "params": {"projection": "perspective", "position": [4, 3, 14],
                    "target": [0, 0, 0], "fov": 40}},
            "ball": mark("ball", "mark.sphere@1", json!([0.6, 0.6, 0.6]), json!([0, 0.1234567891, 0])),
            "post": mark("post", "mark.box@1", json!([1, 1, 1]), json!([0, 0, 0]))}})
}

#[test]
fn a_scene_with_a_world_keeps_its_golden_and_its_frame_reopened() {
    let read = |side: &mut Side| {
        let golden = json!({"call": "golden_record", "doc": DOC, "steps": 2});
        let golden = side.line(json!({ "call": golden }))["reply"]["golden"].take();
        assert!(golden["bake_key"].is_string(), "{golden}");
        let back = json!({"call": "render_back", "session": "alpha", "doc": DOC, "t": "0.5s",
            "rev": 1, "size": [320, 180]});
        let back = side.line(json!({ "call": back }))["reply"].take();
        let frame = back["snapshots"][0]["sha256"].clone();
        assert!(frame.is_string(), "{back}");
        let kept = [&golden["bake_key"], &golden["step_hashes"], &frame];
        (kept.map(Value::to_string), nodes_of(side))
    };
    let evidence = Store::new("1790-reopen-scene");
    let [first, again] = document_and_reopened(&evidence, &json!([]), kicked(), &[], read);
    assert_eq!(first, again);
}

fn blocks(evidence: &Store) -> Value {
    let dir = evidence.0.join("reel-1.0.0");
    std::fs::create_dir_all(&dir).expect("the pack's folder");
    let recipe = json!({"id": "reel.block", "version": "1.0", "title": "reel.block",
        "license": "MIT", "author": "deep-show's tests", "description": "One rect.",
        "inputs": {"wide": {"type": "number", "unit": "u", "default": 60, "min": 1, "max": 100}},
        "steps": {"block": {"op": "mark", "kind": "test.rect@1", "at": {"pos": [0.3, 0, 0]},
            "params": {"w": "wide + 0.3", "h": 20}}},
        "outputs": {"parts": ["block"]}});
    let pack = json!({"name": "reel", "version": "1.0.0", "license": "MIT",
        "description": "A test pack of one recipe.", "requires": {"core": ">=0.0.0", "modules": {}},
        "recipes": {"reel.block@1": "reel.block@1.json"}});
    for (file, held) in [("reel.block@1.json", recipe), ("pack.json", pack)] {
        std::fs::write(dir.join(file), held.to_string()).expect("written");
    }
    json!([{"id": "acme/reel", "dir": dir}])
}

#[test]
fn an_instance_placed_and_sized_finer_than_its_fields_expands_the_same_reopened() {
    let evidence = Store::new("1790-reopen-instance");
    let packs = blocks(&evidence);
    let card = json!({"id": "card", "kind": "reel.block@1", "name": "card", "order": "a0",
        "params": {"wide": 50.1234567891}, "at": {"pos": [0.1234567891, 0, 0]}});
    let mut document = board(json!({ "card": card }));
    document["packs"] = json!(["acme/reel@1.0.0"]);
    let read = |side: &mut Side| {
        let nodes = nodes_of(side);
        assert!(
            nodes.iter().any(|n| n.contains("\"card.block\"")),
            "{nodes:?}"
        );
        nodes
    };
    let [first, again] = document_and_reopened(&evidence, &packs, document, &[], read);
    assert_eq!(first, again);
}
