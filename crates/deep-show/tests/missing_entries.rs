mod common;

use common::{Side, Store};
use serde_json::{json, Value};

const DOC: &str = "01JB1790D00000000000000041";
const CLAIM: &str = "claim:01JB1790C00000000000000041";
const LISTING: &str = "req:01JB1790Q00000000000000041";
const NUMBERS: &str = "req:01JB1790Q00000000000000042";
const FIELDS: &str = "req:01JB1790Q00000000000000043";
const MAP: &str = "items/paper/params/maps/base_color";

fn png(side: u32) -> Vec<u8> {
    let mut png = std::io::Cursor::new(Vec::new());
    image::RgbImage::from_pixel(side, side, image::Rgb([255; 3]))
        .write_to(&mut png, image::ImageFormat::Png)
        .expect("a PNG");
    png.into_inner()
}

fn open(evidence: &Store) -> Side {
    open_with(evidence, json!([]))
}

fn open_with(evidence: &Store, packs: Value) -> Side {
    let session =
        json!({"thread": "thread-alpha", "name": "alpha", "process": {"pid": 0, "start": 0}});
    let checks = json!([
        {"id": LISTING, "check": {"kind": "document.closure"}},
        {"id": NUMBERS, "check": {"kind": "honest_numbers"}},
        {"id": FIELDS, "check": {"kind": "document.validate"}}
    ]);
    Side::open(json!({"evidence": evidence.0, "record": {}, "packs": packs,
        "sessions": {"alpha": session},
        "panels": {"main": {"rect": [0, 0, 320, 200]}},
        "docs": {DOC: {"panel": "main"}},
        "claims": {CLAIM: {"session": "alpha", "deliverables": [DOC], "requirements": checks}}}))
}

fn show(side: &mut Side, document: &Value) {
    let call = json!({"call": "deep_show", "session": "alpha", "doc": DOC, "document": document});
    let answer = side.line(json!({"call": call}));
    assert_eq!(answer["reply"]["outcome"], "presented", "{answer}");
}

fn rows(side: &mut Side) -> [Value; 3] {
    let judged = side.line(json!({"call": {"call": "verdict", "claim": CLAIM}}));
    let rows = judged["reply"]["requirements"].as_array();
    let rows = rows.expect("the verdict's rows");
    [LISTING, NUMBERS, FIELDS].map(|id| {
        let row = rows.iter().find(|r| r["id"] == id);
        row.expect("the requirement's row").clone()
    })
}

fn missing_in(row: &Value) -> Vec<(String, String)> {
    let blocked = row["blocked"].as_array().into_iter().flatten();
    let missing = blocked.filter(|b| b["code"] == "asset_missing");
    let text = |b: &Value, k: &str| b[k].as_str().unwrap_or_default().to_string();
    missing
        .map(|b| (text(b, "path"), text(b, "sha256")))
        .collect()
}

fn box_wearing(map: &str) -> Value {
    json!({"format": 1, "profile": "scene", "title": "A box", "description": "A box that wears a picture.",
        "size": [64, 64], "camera": "cam", "transport": {"span": "2s", "frame_rate": [60, 1]},
        "requires": {"modules": {"scene3d": "^1"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "cam", "order": "a0", "params": {
                "projection": "orthographic", "position": [0, 0, 5], "target": [0, 0, 0],
                "view_width": 2, "near": 0.05, "far": 100}},
            "paper": {"id": "paper", "kind": "material@1", "name": "paper", "order": "a1", "params": {
                "base_color": [1, 1, 1, 1], "unlit": true, "maps": {"base_color": map}}},
            "card": {"id": "card", "kind": "mark.box@1", "name": "card", "order": "a2",
                "params": {"size": [1, 1, 0.02]}, "at": {"pos": [0, 0, 0]}, "material": "paper"}}})
}

#[test]
fn a_map_that_is_gone_blocks_every_check_but_the_fields_alone_until_its_bytes_are_back() {
    let evidence = Store::new("1790-missing-map");
    let map = common::put(&evidence.0, &png(8));
    let file = evidence.0.join(&map[..2]).join(&map[2..]);
    let mut side = open(&evidence);
    show(&mut side, &box_wearing(&map));
    let whole = rows(&mut side);
    assert_eq!(whole[0]["result"], "PASS", "{}", whole[0]);

    let named = [(MAP.to_string(), map.clone())];
    for torn in [false, true] {
        match torn {
            true => std::fs::write(&file, b"torn").expect("torn"),
            false => std::fs::remove_file(&file).expect("removed"),
        }
        let [listing, numbers, fields] = rows(&mut side);
        for row in [&listing, &numbers] {
            assert_eq!(row["result"], "BLOCKED", "torn: {torn}: {row}");
            assert_eq!(missing_in(row), named, "torn: {torn}: {row}");
        }
        assert_eq!(listing["blocked"][0]["role"], "asset", "{listing}");
        assert!(missing_in(&fields).is_empty(), "{fields}");
        assert_ne!(fields["result"], "BLOCKED", "{fields}");
    }

    common::put(&evidence.0, &png(8));
    let back = rows(&mut side);
    for (row, before) in back.iter().zip(&whole) {
        assert_eq!(row["result"], before["result"], "{row}");
    }
}

#[test]
fn a_listed_file_that_no_picked_form_reads_blocks_the_listings_check_alone() {
    let evidence = Store::new("1790-missing-unread");
    let [map, other, unread] = [8, 16, 32].map(|side| common::put(&evidence.0, &png(side)));
    let set = |map: &str| json!([{"op": "set", "path": MAP, "value": map}]);
    let license = json!({"id": "cc0", "terms": "CC0 1.0", "shareable": true, "credit": "a #1790 test fixture"});
    let mut document = box_wearing(&map);
    document["assets"] = json!({"spare": {"sha256": unread, "license": license}});
    document["variants"] = json!({"finish": {"default": "plain", "options": [
        {"name": "plain", "patch": set(&map)}, {"name": "worn", "patch": set(&other)}]}});
    let mut side = open(&evidence);
    show(&mut side, &document);
    for sha in [&other, &unread] {
        let file = evidence.0.join(&sha[..2]).join(&sha[2..]);
        std::fs::remove_file(file).expect("removed");
    }

    let [listing, numbers, _] = rows(&mut side);
    let mut named = missing_in(&listing);
    named.sort();
    let option = "variants/finish/options/1/patch/0/value".to_string();
    let spare = "assets/spare/sha256".to_string();
    assert_eq!(named, [(spare, unread), (option, other)], "{listing}");
    assert!(missing_in(&numbers).is_empty(), "{numbers}");

    document["variants"]["finish"]["default"] = json!("worn");
    show(&mut side, &document);
    let [_, numbers, _] = rows(&mut side);
    assert_eq!(missing_in(&numbers).len(), 1, "{numbers}");
}

fn one_tile(picture: &str) -> Value {
    let set = json!({"mark": "image", "n": 1, "grid": {"shape": "square", "cell": [8, 8]},
        "atlas": {"asset": picture, "cell": [8, 8], "margin": [0, 0], "separation": [0, 0]},
        "columns": {"cx": {"dtype": "i32", "len": 1, "data": "AgAAAA=="},
            "cy": {"dtype": "i32", "len": 1, "data": "AgAAAA=="},
            "tile": {"dtype": "u16", "len": 1, "data": "AAA="}}});
    json!({"format": 1, "profile": "figure", "title": "One picture", "description": "One stored picture.",
        "size": [160, 120], "transport": {"span": "2s", "frame_rate": [60, 1]},
        "items": {"drawn": {"id": "drawn", "kind": "marks@1", "name": "Drawn", "order": "a0", "params": set}}})
}

fn first_frame(side: &mut Side, out: &std::path::Path, codec: &str, track: Value) -> Value {
    let export = json!({"call": "export", "doc": DOC, "out": out, "range": {"still": {"t": "0s"}},
        "video": {"codec": codec}, "track": track});
    side.line(json!({"call": export}))["reply"].take()
}

fn forget(evidence: &Store, sha: &str) {
    std::fs::remove_file(evidence.0.join(&sha[..2]).join(&sha[2..])).expect("removed");
}

#[test]
fn a_png_sequence_writes_no_file_while_a_picture_is_gone_and_completes_once_it_is_back() {
    let evidence = Store::new("1790-missing-frames");
    let picture = common::put(&evidence.0, &png(8));
    let mut side = open(&evidence);
    show(&mut side, &one_tile(&picture));
    let out = evidence.0.join("frames");

    forget(&evidence, &picture);
    let stopped = first_frame(&mut side, &out, "png_seq", json!([]));
    assert_eq!(stopped["state"], "BLOCKED", "{stopped}");
    assert_eq!(stopped["sha256"], json!(picture), "{stopped}");
    assert!(common::walk(&out).is_empty(), "{stopped}");

    common::put(&evidence.0, &png(8));
    let reply = first_frame(&mut side, &out, "png_seq", json!([]));
    assert_eq!(reply["outcome"], "exported", "{reply}");
}

#[test]
fn an_export_is_blocked_by_the_file_of_an_option_its_track_picks_for_the_document_alone() {
    let evidence = Store::new("1790-missing-picked");
    let [plain, worn] = [8, 16].map(|side| common::put(&evidence.0, &png(side)));
    let set = json!([{"op": "set", "path": "items/drawn/params/atlas/asset", "value": worn}]);
    let mut document = one_tile(&plain);
    document["variants"] = json!({"finish": {"default": "plain", "options": [
        {"name": "plain", "patch": []}, {"name": "worn", "patch": set}]}});
    for class in ["document", "view"] {
        document["controls"] = json!({"finish": {"kind": "choice", "class": class, "variant": "finish",
            "role": "radiogroup", "label": "Finish"}});
        common::put(&evidence.0, &png(16));
        let mut side = open(&evidence);
        show(&mut side, &document);
        forget(&evidence, &worn);
        let track = json!([{"t": 0, "control": "finish", "value": "worn"}]);
        let reply = first_frame(&mut side, &evidence.0.join(class), "png_seq", track);
        match class {
            "document" => assert_eq!(reply["sha256"], json!(worn), "{reply}"),
            _ => assert_eq!(reply["outcome"], "exported", "{reply}"),
        }
    }
}

#[test]
fn a_gltf_export_which_writes_no_texture_completes_without_the_map() {
    let evidence = Store::new("1790-missing-gltf");
    let map = common::put(&evidence.0, &png(8));
    let mut side = open(&evidence);
    show(&mut side, &box_wearing(&map));
    forget(&evidence, &map);
    let out = evidence.0.join("box.glb");
    let reply = first_frame(&mut side, &out, "gltf", json!([]));
    assert_eq!(reply["outcome"], "exported", "{reply}");
}

#[test]
fn an_export_names_the_strip_whose_file_is_gone_and_when_it_starts() {
    let evidence = Store::new("1790-missing-strip");
    let gone = "0".repeat(64);
    let mut document = one_tile(&common::put(&evidence.0, &png(8)));
    document["requires"] = json!({"modules": {"media": "^1"}});
    document["strips"] =
        json!({"voice": {"track": 1, "src": gone, "start": "1s", "in": "0s", "out": "0.5s"}});
    let mut side = open(&evidence);
    show(&mut side, &document);
    let stopped = first_frame(&mut side, &evidence.0.join("film"), "png_seq", json!([]));
    let issue = &stopped["issues"][0];
    let named = ["strip", "asset", "start"].map(|k| &issue[k]);
    let start = json!(705_600_000);
    assert_eq!(named, [&json!("voice"), &json!(gone), &start], "{stopped}");
}

fn board(assets: Value, items: Value) -> Value {
    let mut document = json!({"format": 1, "profile": "board", "title": "Probe", "description": "A probe.",
        "size": [320, 200], "assets": assets, "items": {"card": {"id": "card", "kind": "rect@1", "name": "card",
            "order": "a0", "params": {"box": [0, 0, 40, 40], "paint": {"fill": {"role": "ink"}}}}}});
    let held = document["items"].as_object_mut().expect("items");
    held.extend(items.as_object().expect("items").clone());
    document
}

fn record(sha: &str) -> Value {
    json!({"sha256": sha, "license": {"id": "cc0", "terms": "CC0 1.0", "shareable": true,
        "credit": "a #1790 test fixture"}})
}

#[test]
fn a_gone_file_a_pack_input_names_and_the_recipe_never_draws_blocks_the_listings_check_alone() {
    let evidence = Store::new("1790-missing-pack-input");
    let gone = "0".repeat(64);
    let mark = json!({"id": "mark", "kind": "stamp.mark@1", "name": "mark", "order": "a1",
        "params": {"digest": "c3".repeat(32), "picture": gone}, "at": {"pos": [0, 0, 0]}});
    let mut document = board(json!({}), json!({"mark": mark}));
    document["packs"] = json!(["acme/stamp@1.0.0"]);
    let mut side = open_with(&evidence, json!([common::stamp_pack(&evidence.0)]));
    show(&mut side, &document);
    let [listing, numbers, _] = rows(&mut side);
    let named = [("items/mark/params/picture".to_string(), gone)];
    assert_eq!(missing_in(&listing), named, "{listing}");
    assert!(missing_in(&numbers).is_empty(), "{numbers}");
}

#[test]
fn a_gone_file_beside_an_undrawn_records_own_blocks_the_listings_check_alone() {
    let evidence = Store::new("1790-missing-beside");
    let gone = "0".repeat(64);
    let mut rig = record(&common::put(&evidence.0, b"a rig"));
    rig["bone_map"] = json!(gone);
    let mut side = open(&evidence);
    show(&mut side, &board(json!({"rig": rig}), json!({})));
    let [listing, numbers, _] = rows(&mut side);
    let named = [("assets/rig/bone_map".to_string(), gone)];
    assert_eq!(missing_in(&listing), named, "{listing}");
    assert!(missing_in(&numbers).is_empty(), "{numbers}");
}

#[test]
fn a_gone_file_inside_a_document_a_shell_shows_blocks_its_checks() {
    let evidence = Store::new("1790-missing-inside");
    let picture = common::put(&evidence.0, &png(8));
    let image = json!({"id": "shot", "kind": "image@1", "name": "shot", "order": "a1",
        "params": {"asset": picture, "box": [8, 8, 64, 64], "fit": "fill", "alt": "A white square"}});
    let level = evidence.keep(&board(json!({}), json!({"shot": image})));
    let names = ["title", "settings", "levels", "pause", "game_over", "credits"];
    let screens = names.map(|name| (name.to_string(), json!({"doc": level})));
    let screens: Value = screens.into_iter().collect();
    let game = json!({"id": "game", "kind": "shell@1", "name": "Game", "order": "a1", "params": {
        "screens": screens, "levels": [{"doc": level, "done": "card.done"}], "unlocked": [0]}});
    let mut document = board(json!({}), json!({"game": game}));
    document["items"].as_object_mut().expect("items").remove("card");
    let mut side = open(&evidence);
    show(&mut side, &document);
    forget(&evidence, &picture);
    let [_, numbers, _] = rows(&mut side);
    let path = "items/game/params/levels/0/doc:items/shot/params/asset".to_string();
    assert_eq!(numbers["result"], "BLOCKED", "{numbers}");
    assert_eq!(missing_in(&numbers), [(path, picture)], "{numbers}");
}

fn mesh_holding(picture: &[u8]) -> Vec<u8> {
    let corners: [f32; 9] = [0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0];
    let corners: Vec<u8> = corners.iter().flat_map(|x| x.to_le_bytes()).collect();
    let uri = |kind: &str, bytes: &[u8]| {
        format!("data:{kind};base64,{}", deep_canvas::base64::encode(bytes))
    };
    json!({"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0}}]}],
        "images": [{"uri": uri("image/png", picture)}],
        "buffers": [{"byteLength": 36, "uri": uri("application/octet-stream", &corners)}],
        "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": 36}],
        "accessors": [{"bufferView": 0, "componentType": 5126, "count": 3, "type": "VEC3",
            "min": [0, 0, 0], "max": [1, 1, 0]}]})
    .to_string()
    .into_bytes()
}

#[test]
fn a_picture_held_in_a_mesh_of_a_followed_document_is_not_gone() {
    let evidence = Store::new("1790-held-in-a-mesh");
    let picture = common::put(&evidence.0, &png(8));
    let mesh = common::put(&evidence.0, &mesh_holding(&png(8)));
    let mut level = box_wearing(&picture);
    level["items"]["part"] = json!({"id": "part", "kind": "mesh.asset@1", "name": "part", "order": "a3",
        "params": {"sha256": mesh, "node": {"scene": 0}}, "at": {"pos": [0, 0, 0]}});
    let level = record(&evidence.keep(&level));
    forget(&evidence, &picture);
    let mut side = open(&evidence);
    show(&mut side, &board(json!({"level": level}), json!({})));
    let [listing, ..] = rows(&mut side);
    assert_eq!(listing["result"], "PASS", "{listing}");
}

#[test]
fn an_export_writes_no_file_while_a_picture_is_gone_and_completes_once_it_is_back() {
    let evidence = Store::new("1790-missing-export");
    let picture = common::put(&evidence.0, &png(8));
    let mut side = open(&evidence);
    show(&mut side, &one_tile(&picture));
    let out = evidence.0.join("web");
    let export = json!({"call": "export", "doc": DOC, "out": out, "video": {"codec": "web"}});
    let mut exported = || side.line(json!({"call": export}))["reply"].take();

    std::fs::remove_file(evidence.0.join(&picture[..2]).join(&picture[2..])).expect("removed");
    let stopped = exported();
    assert_eq!(stopped["state"], "BLOCKED", "{stopped}");
    assert_eq!(stopped["code"], "asset_missing", "{stopped}");
    assert_eq!(stopped["sha256"], json!(picture), "{stopped}");
    assert_eq!(stopped["path"], "items/drawn/params/atlas/asset");
    assert!(common::walk(&out).is_empty(), "{stopped}");

    common::put(&evidence.0, &png(8));
    let reply = exported();
    assert_eq!(reply["outcome"], "exported", "{reply}");
    assert!(out.join("index.html").is_file(), "{reply}");
}
