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

fn names_in(evidence: &Store, closure: &Value) -> Vec<(String, String)> {
    let sha = closure.as_str().expect("a listing");
    let listing: Value =
        serde_json::from_slice(&common::kept(&evidence.0, sha)).expect("a listing");
    let entries = listing["entries"].as_array().expect("its entries");
    let text = |e: &Value, k: &str| e[k].as_str().expect("text").to_string();
    let mut names: Vec<(String, String)> = entries
        .iter()
        .filter(|e| e["role"] != "pack")
        .map(|e| (text(e, "name"), text(e, "sha256")))
        .collect();
    names.sort();
    names
}

fn presented(side: &mut Side, document: Value) -> Value {
    let call = json!({"call": "deep_show", "session": "alpha", "doc": DOC, "document": document});
    let answer = side.line(json!({"call": call}));
    assert_eq!(answer["reply"]["outcome"], "presented", "{answer}");
    answer["presented"].clone()
}

fn names_listed(evidence: &Store, document: Value) -> Vec<(String, String)> {
    let mut side = Side::open(world(evidence, json!([]), 320));
    names_in(evidence, &presented(&mut side, document)["closure"])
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
        "params": {"font": "serif", "size": 8, "at": [10, 100], "text": "ab".repeat(32), "paint": {"fill": {"role": "ink"}}}});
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

fn png(side: u32) -> Vec<u8> {
    let mut png = std::io::Cursor::new(Vec::new());
    image::RgbImage::from_pixel(side, side, image::Rgb([255; 3]))
        .write_to(&mut png, image::ImageFormat::Png)
        .expect("a PNG");
    png.into_inner()
}

#[test]
fn a_picture_named_in_capitals_is_listed_by_the_name_its_file_has() {
    let evidence = Store::new("1790-capitals");
    let picture = common::put(&evidence.0, &png(8));
    let document = json!({"format": 1, "profile": "scene", "title": "A picture", "description": "A picture in 3D.",
        "size": [64, 64], "camera": "cam", "transport": {"span": "2s", "frame_rate": [60, 1]},
        "requires": {"modules": {"scene3d": "^1"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "cam", "order": "a0", "params": {
                "projection": "orthographic", "position": [0, 0, 5], "target": [0, 0, 0],
                "view_width": 2, "near": 0.05, "far": 100}},
            "shot": {"id": "shot", "kind": "mark.image@1", "name": "shot", "order": "a1", "at": {"pos": [0, 0, 0]}, "params": {
                "asset": picture.to_ascii_uppercase(), "alt": "A white square",
                "size": [1, 1], "size_space": "world"}}}});
    assert_eq!(
        names_listed(&evidence, document),
        [("items/shot/params/asset".to_string(), picture)]
    );
}

fn stamp_pack(evidence: &Store) -> Value {
    let dir = evidence.0.join("stamp-1.0.0");
    std::fs::create_dir_all(&dir).expect("the pack's folder");
    let asset = json!({"type": "asset", "default": format!("sha256:{}", "0".repeat(64)), "about": "a file"});
    let recipe = json!({"id": "stamp.mark", "version": "1.0", "title": "Mark", "license": "Apache-2.0",
        "author": "deep-show's tests", "description": "One square.",
        "inputs": {"label": asset, "raw": asset, "title": {"type": "text", "default": "", "about": "words"}},
        "steps": {"block": {"op": "mark", "kind": "rect@1", "at": {"pos": [0, 0, 0]},
            "params": {"box": [0, 0, 20, 20], "paint": {"fill": {"role": "accent"}}}}},
        "outputs": {"parts": ["block"]}});
    let pack = json!({"name": "stamp", "version": "1.0.0", "license": "Apache-2.0", "description": "A test's pack.",
        "requires": {"core": ">=0.0.0", "modules": {"marks2d": ">=0.0.0"}},
        "recipes": {"stamp.mark@1": "mark.json"}});
    for (name, text) in [("pack.json", pack), ("mark.json", recipe)] {
        std::fs::write(dir.join(name), text.to_string()).expect("written");
    }
    json!({"id": "acme/stamp", "dir": dir})
}

fn stamped(label: &str, raw: &str) -> Value {
    let mut document = board("a");
    document["packs"] = json!(["acme/stamp@1.0.0"]);
    document["items"]["mark"] = json!({"id": "mark", "kind": "stamp.mark@1", "name": "mark", "order": "a1",
        "params": {"label": label, "raw": format!("sha256:{raw}"), "title": "c3".repeat(32)}, "at": {"pos": [0, 0, 0]}});
    document
}

#[test]
fn a_listing_names_the_file_of_a_pack_input_whatever_the_input_is_called() {
    let evidence = Store::new("1790-pack-input");
    let [label, raw] = [8, 16].map(|side| common::put(&evidence.0, &png(side)));
    let mut world = world(&evidence, json!([]), 320);
    world["packs"] = json!([stamp_pack(&evidence)]);
    let closure = presented(&mut Side::open(world), stamped(&label, &raw))["closure"].take();
    assert_eq!(
        names_in(&evidence, &closure),
        [
            ("image".to_string(), "a".repeat(64)),
            ("items/mark/params/label".to_string(), label),
            ("items/mark/params/raw".to_string(), raw),
        ]
    );
}

#[test]
fn a_followed_documents_pack_inputs_are_listed_once_its_pack_is_installed() {
    let evidence = Store::new("1790-late-pack");
    let [label, raw] = [8, 16].map(|side| common::put(&evidence.0, &png(side)));
    let level = evidence.keep(&stamped(&label, &raw));
    let mut document = board("a");
    document["assets"]["level"] = document["assets"]["image"].clone();
    document["assets"]["level"]["sha256"] = json!(level);
    let mut install = stamp_pack(&evidence);
    install["call"] = json!("install_pack");
    let ops = json!([{"op": "set", "id": "card", "path": "items/card/params/box", "value": [0, 0, 50, 40]}]);
    let patch = json!({"patch": "01JB1790P00000000000000041", "doc": DOC, "base": 1, "reason": "a test", "ops": ops});
    let calls = json!([
        {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document},
        install,
        {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "patch": patch}
    ]);
    let replies = common::replies(&common::scenario(&evidence.0, &[DOC], calls));
    let outcomes = replies.iter().map(|r| r["outcome"].as_str());
    let outcomes: Vec<&str> = outcomes.map(|o| o.expect("an outcome")).collect();
    assert_eq!(
        outcomes,
        ["presented", "installed", "applied"],
        "{replies:?}"
    );
    let [before, after] = [0, 2].map(|k| {
        let mut named = names_in(&evidence, &replies[k]["closure"]);
        named.retain(|(name, _)| name.starts_with("level:items/"));
        named
    });
    assert!(before.is_empty(), "{before:?}");
    assert_eq!(
        after,
        [
            ("level:items/mark/params/label".to_string(), label),
            ("level:items/mark/params/raw".to_string(), raw),
        ]
    );
}

fn with_a_look(evidence: &Store, mut document: Value, mut fields: Value) -> (Value, String) {
    fields["roles"] = json!({"ink": "#101010"});
    let look = common::put(&evidence.0, fields.to_string().as_bytes());
    document["assets"]["grade"] = document["assets"]["image"].clone();
    document["assets"]["grade"]["sha256"] = json!(look);
    (document, look)
}

#[test]
fn a_listing_names_the_files_a_look_names_and_a_patch_does_not_read_the_look_again() {
    let evidence = Store::new("1790-look");
    let [dirt, paper] = [8, 16].map(|side| common::put(&evidence.0, &png(side)));
    let table = common::put(&evidence.0, b"LUT_3D_SIZE 2\n");
    let fields = json!({"bloom": {"dirt": {"texture": dirt}},
        "color_transform": {"asset": format!("sha256:{table}")},
        "ground": {"kind": "paper", "params": {"tooth": {"from": paper}}},
        "license": {"id": "c3".repeat(32)}});
    let (document, look) = with_a_look(&evidence, board("a"), fields);
    let mut side = Side::open(world(&evidence, json!([]), 320));
    let first = presented(&mut side, document);
    let named = |name: &str, sha: &str| (name.to_string(), sha.to_string());
    assert_eq!(
        names_in(&evidence, &first["closure"]),
        [
            named("grade", &look),
            named("grade:bloom/dirt/texture", &dirt),
            named("grade:color_transform/asset", &table),
            named("grade:ground/params/tooth/from", &paper),
            named("image", &"a".repeat(64)),
        ]
    );
    let file = evidence.0.join(&look[..2]).join(&look[2..]);
    let length = std::fs::metadata(&file).expect("the look's file").len();
    std::fs::write(&file, " ".repeat(length as usize)).expect("torn");
    let wider = widened(&mut side, "01JB1790P00000000000000023", &first, 50);
    assert_eq!(wider["closure"], first["closure"], "the look is kept read");
}

#[test]
fn a_listing_follows_the_documents_a_shell_shows_to_their_last_file() {
    let evidence = Store::new("1790-shell");
    let paper = common::put(&evidence.0, &png(8));
    let fields = json!({"ground": {"kind": "paper", "params": {"tooth": {"from": paper}}}});
    let (level, look) = with_a_look(&evidence, board("a"), fields);
    let [level, screen] =
        [level, board("a")].map(|d| common::put(&evidence.0, d.to_string().as_bytes()));
    let screens: Value = [
        "title",
        "settings",
        "levels",
        "pause",
        "game_over",
        "credits",
    ]
    .iter()
    .map(|name| (name.to_string(), json!({"doc": screen})))
    .collect();
    let mut game = board("a");
    game.as_object_mut().expect("an object").remove("assets");
    game["items"] = json!({"game": {"id": "game", "kind": "shell@1", "name": "Game", "order": "a0",
        "params": {"screens": screens, "levels": [{"doc": level, "done": "card.done"}], "unlocked": [0]}}});
    let named = |name: &str, sha: &str| (format!("items/game/params/{name}"), sha.to_string());
    assert_eq!(
        names_listed(&evidence, game),
        [
            named("levels/0/doc", &level),
            named("levels/0/doc:assets/grade/sha256", &look),
            named(
                "levels/0/doc:assets/grade/sha256:ground/params/tooth/from",
                &paper
            ),
            named("levels/0/doc:assets/image/sha256", &"a".repeat(64)),
            named("screens/credits/doc", &screen),
        ]
    );
}
