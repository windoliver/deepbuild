mod common;

use common::{Side, Store};
use serde_json::{json, Value};

const DOC: &str = "01JB1790D00000000000000071";
const PATCH: &str = "01JB1790P00000000000000071";
const UNDO: &str = "01JB1790P00000000000000072";
const LATER: &str = "01JB1790P00000000000000073";
const FRAME: i64 = 11_760_000;
const CODE: &str = "cafe\u{301} = nothing";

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

fn sent(side: &mut Side, mut call: Value) -> Value {
    let named = json!({"call": "deep_show", "session": "alpha", "doc": DOC});
    for (field, value) in named.as_object().expect("fields") {
        call[field] = value.clone();
    }
    side.line(json!({ "call": call }))
}

fn wrote(side: &mut Side, call: Value, outcome: &str) -> Value {
    let answer = sent(side, call);
    assert_eq!(answer["reply"]["outcome"], json!(outcome), "{answer}");
    let presented = &answer["presented"];
    let [kind, id] = ["kind", "id"].map(|k| presented["writer"][k].as_str().expect("a writer"));
    json!({"rev": presented["rev"], "writer": format!("{kind}:{id}"),
        "patch": presented["patch"], "hash": presented["hash"],
        "evidence": [presented["hash"], presented["closure"]]})
}

fn set(path: &str, value: Value) -> Value {
    json!({"op": "set", "id": path.split('/').nth(1), "path": path, "value": value})
}

fn patching(patch: &str, base: u64, ops: &[Value]) -> Value {
    json!({"patch": {"patch": patch, "doc": DOC, "base": base, "reason": "a test", "ops": ops}})
}

fn setting(path: &str, value: Value) -> Value {
    patching(PATCH, 1, &[set(path, value)])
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
    let card = json!({"id": "card", "kind": "camera@1", "name": "card", "order": "a0",
        "visible": true,
        "params": {"projection": "orthographic", "view_width": 320, "fov": 40}});
    let paths = ["items/card/params/fov", "items/card/visible"];
    let told = ["40", "true"];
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
    let mut scene = kicked();
    scene["items"]["card"] = json!({"id": "card", "kind": "material@1", "name": "card",
        "order": "a5", "params": {"base_color": {"role": "ink"}}});
    let read = |side: &mut Side| evaluated(side, &["items/card/params/base_color/0"]);
    let evidence = Store::new("1790-reopen-replaced");
    let both = document_and_reopened(&evidence, &json!([]), scene, &[], read);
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

fn camera() -> Value {
    json!({"id": "cam", "kind": "camera@1", "name": "cam", "order": "a1",
        "params": {"projection": "orthographic", "view_width": 320}})
}

#[test]
fn a_patch_writes_one_part_of_a_default_left_out_and_its_undo_takes_it_back() {
    let mut document = board(json!({"card": unplaced(), "cam": camera()}));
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
        let reply = sent(&mut side, setting(path, value))["reply"].take();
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
fn a_scene_with_a_world_keeps_its_golden_reopened() {
    let read = |side: &mut Side| {
        let golden = json!({"call": "golden_record", "doc": DOC, "steps": 2});
        let golden = side.line(json!({ "call": golden }))["reply"]["golden"].take();
        assert!(golden["bake_key"].is_string(), "{golden}");
        let kept = [&golden["bake_key"], &golden["step_hashes"]].map(Value::to_string);
        (kept, nodes_of(side))
    };
    let evidence = Store::new("1790-reopen-golden");
    let [first, again] = document_and_reopened(&evidence, &json!([]), kicked(), &[], read);
    assert_eq!(first, again);
}

#[test]
fn a_scene_with_a_world_keeps_its_frame_reopened() {
    let read = |side: &mut Side| {
        let back = json!({"call": "render_back", "session": "alpha", "doc": DOC, "t": "0.5s",
            "rev": 1, "size": [320, 180]});
        let back = side.line(json!({ "call": back }))["reply"].take();
        let frame = back["snapshots"][0]["sha256"].clone();
        assert!(frame.is_string(), "{back}");
        frame
    };
    let evidence = Store::new("1790-reopen-frame");
    let [first, again] = document_and_reopened(&evidence, &json!([]), kicked(), &[], read);
    assert_eq!(first, again);
}

fn blocks(evidence: &Store) -> Value {
    let dir = evidence.0.join("reel-1.0.0");
    std::fs::create_dir_all(&dir).expect("the pack's folder");
    let recipe = json!({"id": "reel.block", "version": "1.0", "title": "reel.block",
        "license": "MIT", "author": "deep-show's tests", "description": "One circle.",
        "inputs": {"wide": {"type": "number", "unit": "u", "default": 60, "min": 1, "max": 100}},
        "steps": {"block": {"op": "mark", "kind": "circle@1", "at": {"pos": [0.3, 0, 0]},
            "params": {"r": "wide + 0.3", "paint": {"fill": {"role": "ink"}}}}},
        "outputs": {"parts": ["block"]}});
    let pack = json!({"name": "reel", "version": "1.0.0", "license": "MIT",
        "description": "A test pack of one recipe.",
        "requires": {"core": ">=0.0.0", "modules": {"marks2d": ">=0.0.0"}},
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

#[test]
fn a_patch_writes_one_part_of_a_default_its_own_create_left_out() {
    let ops = [
        json!({"op": "create", "item": camera()}),
        set("items/cam/params/target/1", json!(5)),
    ];
    let both = document_and_reopened(
        &Store::new("1790-reopen-created"),
        &json!([]),
        board(json!({ "card": unplaced() })),
        &[patching(PATCH, 1, &ops)],
        |side| evaluated(side, &["items/cam/params/target"]),
    );
    assert_eq!(both, [[json!([0, 5, 0])], [json!([0, 5, 0])]]);
}

#[test]
fn a_patch_writes_one_part_of_a_default_in_an_item_it_creates_without_params() {
    let mut bare = camera();
    let params = bare.as_object_mut().expect("the camera").remove("params");
    let mut ops = vec![
        json!({"op": "create", "item": bare}),
        set("items/cam/params/target/1", json!(5)),
    ];
    for (name, value) in params.expect("params").as_object().expect("fields") {
        ops.push(set(&format!("items/cam/params/{name}"), value.clone()));
    }
    let both = document_and_reopened(
        &Store::new("1790-reopen-bare"),
        &json!([]),
        board(json!({ "card": unplaced() })),
        &[patching(PATCH, 1, &ops)],
        |side| evaluated(side, &["items/cam/params/target"]),
    );
    assert_eq!(both, [[json!([0, 5, 0])], [json!([0, 5, 0])]]);
}

#[test]
fn an_undo_of_a_move_from_or_to_the_default_place_keeps_a_later_turn() {
    for (from, to) in [(0, 5), (5, 0)] {
        let patches = [
            setting("items/card/at/pos/0", json!(to)),
            patching(LATER, 2, &[set("items/card/at/rot/2", json!(30))]),
            json!({"undo": {"patch": UNDO, "of": PATCH}}),
        ];
        let both = document_and_reopened(
            &Store::new(&format!("1790-reopen-turned-{from}")),
            &json!([]),
            board(json!({ "card": placed(json!({"pos": [from, 0, 0]})) })),
            &patches,
            |side| {
                let at = evaluated(side, &["items/card/at/pos/0", "items/card/at/rot/2"]);
                at.iter().map(Value::as_f64).collect::<Vec<_>>()
            },
        );
        let left = vec![Some(f64::from(from)), Some(30.0)];
        assert_eq!(both, [left.clone(), left], "from {from}");
    }
}

#[test]
fn a_stale_patch_rebases_over_an_item_only_set_to_its_default_first_shown_and_reopened() {
    let mut mate = unplaced();
    (mate["id"], mate["name"], mate["order"]) = (json!("mate"), json!("mate"), json!("a1"));
    let ops = [
        set("items/card/at/pos/0", json!(0)),
        set("items/mate/at/pos/0", json!(1)),
    ];
    let both = document_and_reopened(
        &Store::new("1790-reopen-rebased"),
        &json!([]),
        board(json!({"card": unplaced(), "mate": mate})),
        &[patching(PATCH, 1, &ops)],
        |side| {
            let stale = patching(LATER, 1, &[set("items/card/at/pos/0", json!(3))]);
            sent(side, stale)["reply"]["outcome"].take()
        },
    );
    assert_eq!(both, [json!("applied"), json!("applied")]);
}

fn a_page_that(part: &str, held: Value) -> Value {
    let card = placed(json!({"pos": [0, 0, 0]}));
    let cam = json!({"id": "cam", "kind": "camera@1", "name": "cam", "order": "a1",
        "params": {"projection": "orthographic", "view_width": 320, "target": [0, 0, 0],
            "fov": 40}});
    let mut page = board(json!({"card": card, "cam": cam}));
    page[part] = held;
    page
}

#[test]
fn a_choice_a_switch_a_channel_and_a_driver_reach_a_field_written_at_its_default() {
    let option = |path: &str| {
        let patch = json!([{"op": "set", "path": path, "value": 5}]);
        json!({"place": {"default": "up",
            "options": [{"name": "up", "label": "Up", "patch": patch}]}})
    };
    let switch = |path: &str| {
        json!({"on": {"kind": "toggle", "class": "document", "label": "On", "role": "switch",
            "default": true, "binds": [path], "range": [0, 5]}})
    };
    let keyed = |path: &str| {
        let keys = json!({"a": {"t": "0s", "value": 5}, "b": {"t": "1s", "value": 5}});
        json!({"up": {"target": path, "type": "f32", "keys": keys}})
    };
    let driver = json!({"up": {"target": "items/card/at/pos/1", "expr": "angle - 35",
        "vars": {"angle": "items/cam/params/fov"}}});
    let [target, pos] = ["items/cam/params/target", "items/card/at/pos"];
    let second = |path: &str| format!("{path}/1");
    for (name, part, held, path) in [
        ("choice-param", "variants", option(&second(target)), target),
        ("choice-place", "variants", option(&second(pos)), pos),
        ("switch-param", "controls", switch(&second(target)), target),
        ("switch-place", "controls", switch(&second(pos)), pos),
        ("channel-param", "channels", keyed(&second(target)), target),
        ("driver-read", "drivers", driver, pos),
    ] {
        let both = document_and_reopened(
            &Store::new(&format!("1790-reopen-{name}")),
            &json!([]),
            a_page_that(part, held),
            &[],
            |side| {
                let value = evaluated(side, &[path]).remove(0);
                [0, 1, 2].map(|part| value[part].as_f64())
            },
        );
        assert_eq!(both, [[Some(0.0), Some(5.0), Some(0.0)]; 2], "{name}");
    }
}

#[test]
fn a_shot_films_through_a_lens_keyed_from_its_default() {
    let [wide, near] = [60, 20].map(|angle| {
        let evidence = Store::new(&format!("1790-reopen-keyed-lens-{angle}"));
        let mut scene = kicked();
        scene.as_object_mut().expect("a scene").remove("worlds");
        scene["requires"]["modules"]["motion"] = json!("^1");
        scene["shots"] = json!({"one": {"start": "0s", "end": "1s", "camera": "cam",
            "keyed": true}});
        scene["channels"] = json!({"zoom": {"target": "items/cam/params/fov", "type": "f32",
            "keys": {"a": {"t": "0s", "value": angle}, "b": {"t": "1s", "value": angle}}}});
        let filmed = |side: &mut Side| drawn_back(side, "0.5s", [320, 180]);
        let [first, again] = document_and_reopened(&evidence, &json!([]), scene, &[], filmed);
        assert_eq!(first, again, "{angle}");
        first
    });
    assert_ne!(wide, near);
}

fn drawn_back(side: &mut Side, t: &str, size: [u32; 2]) -> Value {
    let back = json!({"call": "render_back", "session": "alpha", "doc": DOC, "t": t,
        "rev": 1, "size": size});
    let back = side.line(json!({ "call": back }))["reply"].take();
    let frame = back["snapshots"][0]["sha256"].clone();
    assert!(frame.is_string(), "{back}");
    frame
}

#[test]
fn a_flat_page_is_seen_from_the_target_its_camera_writes_first_shown_and_reopened() {
    let origin = json!([0, 0, 0]);
    let [from_the_corner, as_it_lies] = [Some(&origin), None].map(|target| {
        let mut cam = camera();
        cam["params"]["view_width"] = json!(200);
        if let Some(target) = target {
            cam["params"]["target"] = target.clone();
        }
        let mut page = board(json!({"card": unplaced(), "cam": cam}));
        page["camera"] = json!("cam");
        let name = format!("1790-reopen-target-{}", target.is_some());
        let evidence = Store::new(&name);
        let [first, again] = document_and_reopened(&evidence, &json!([]), page, &[], |side| {
            let read = side.line(json!({"call": {"call": "read", "doc": DOC}}));
            let params = &read["reply"]["document"]["items"]["cam"]["params"];
            let kept = params.get("target").cloned();
            (kept, drawn_back(side, "0s", [320, 200]))
        });
        assert_eq!(first.0.as_ref(), target, "{name}");
        assert_eq!(first, again, "{name}");
        first.1
    });
    assert_ne!(from_the_corner, as_it_lies);
}

fn code(tokens: Value) -> Value {
    json!({"id": "card", "kind": "text@1", "name": "card", "order": "a0",
        "params": {"font": "mono", "size": 8, "at": [10, 100], "raw": CODE,
            "code": {"language": "python", "tokens": tokens}}})
}

#[test]
fn a_code_item_in_decomposed_letters_keeps_its_bytes_and_tokens_reopened() {
    let tokens = json!([{"from": 0, "to": 6, "class": "variable"},
        {"from": 9, "to": CODE.len(), "class": "keyword"}]);
    let read = |side: &mut Side| {
        let answer = side.line(json!({"call": {"call": "read", "doc": DOC}}));
        let params = &answer["reply"]["document"]["items"]["card"]["params"];
        let kept = [&params["raw"], &params["code"]["tokens"]].map(Value::clone);
        (kept, nodes_of(side))
    };
    let [first, again] = first_and_reopened("1790-reopen-code", code(tokens.clone()), read);
    assert_eq!(first.0, [json!(CODE), tokens]);
    assert_eq!(first, again);
}

#[test]
fn composing_a_code_items_letters_is_a_change_its_nodes_follow() {
    let evidence = Store::new("1790-reopen-composed");
    let mut side = open(&evidence, json!([]), &json!([]));
    let card = code(json!([{"from": 0, "to": 3, "class": "variable"}]));
    let document = json!({"document": board(json!({ "card": card }))});
    wrote(&mut side, document, "presented");
    let decomposed = nodes_of(&mut side);
    let composed = setting("items/card/params/raw", json!("caf\u{e9} = nothing"));
    wrote(&mut side, composed, "applied");
    assert_ne!(decomposed, nodes_of(&mut side));
}

#[test]
fn a_revision_read_before_a_pack_pin_shows_keeps_the_kinds_it_required() {
    let evidence = Store::new("1790-reopen-required");
    let card = json!({"id": "card", "kind": "circle@1", "name": "card", "order": "a0",
        "params": {"r": 20, "paint": {"fill": {"role": "ink"}}}});
    let mut document = board(json!({ "card": card }));
    let required = json!({"kinds": ["camera@1.0", "circle@1.0"]});
    document["requires"] = required.clone();
    document["packs"] = json!(["deepbuild/scene_m@1.0.0"]);
    let pin = json!({"op": "set", "id": "scene_m", "path": "packs/scene_m",
        "value": "deepbuild/scene_m@1.1.0"});
    let ops = [pin, json!({"op": "create", "item": camera()})];
    let mut patch = patching(PATCH, 1, &ops);
    let mut show = json!({ "document": document });
    for (call, at) in [(&mut show, 0), (&mut patch, 10 * FRAME + 1)] {
        for (field, value) in [
            ("call", json!("deep_show")),
            ("session", json!("sess-alpha")),
            ("doc", json!(DOC)),
            ("at", json!(at)),
        ] {
            call[field] = value;
        }
    }
    let read = |at: i64| json!({"call": "read", "doc": DOC, "at": at});
    let calls = json!([show, patch, read(10 * FRAME + 100), read(20 * FRAME)]);
    let mut scenario = common::scenario(&evidence.0, &[DOC], calls);
    scenario["clock"] = json!({"refresh_hz": 60, "lead": 0, "check": 5});
    let replies = common::replies(&scenario);
    assert_eq!(replies[0]["outcome"], "presented", "{}", replies[0]);
    assert_eq!(replies[1]["outcome"], "applied", "{}", replies[1]);
    let held = |k: usize| [&replies[k]["rev"], &replies[k]["document"]["requires"]];
    assert_eq!(held(2), [&json!(1), &required], "{}", replies[2]);
    assert_eq!(held(3), [&json!(2), &Value::Null], "{}", replies[3]);
}
