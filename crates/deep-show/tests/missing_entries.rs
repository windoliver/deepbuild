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
    let session =
        json!({"thread": "thread-alpha", "name": "alpha", "process": {"pid": 0, "start": 0}});
    let checks = json!([
        {"id": LISTING, "check": {"kind": "document.closure"}},
        {"id": NUMBERS, "check": {"kind": "honest_numbers"}},
        {"id": FIELDS, "check": {"kind": "document.validate"}}
    ]);
    Side::open(json!({"evidence": evidence.0, "record": {}, "packs": [],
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

#[test]
fn an_export_writes_no_file_while_a_picture_is_gone_and_completes_once_it_is_back() {
    let evidence = Store::new("1790-missing-export");
    let picture = common::put(&evidence.0, &png(8));
    let set = json!({"mark": "image", "n": 1, "grid": {"shape": "square", "cell": [8, 8]},
        "atlas": {"asset": picture, "cell": [8, 8], "margin": [0, 0], "separation": [0, 0]},
        "columns": {"cx": {"dtype": "i32", "len": 1, "data": "AgAAAA=="},
            "cy": {"dtype": "i32", "len": 1, "data": "AgAAAA=="},
            "tile": {"dtype": "u16", "len": 1, "data": "AAA="}}});
    let document = json!({"format": 1, "profile": "figure", "title": "One picture", "description": "One stored picture.",
        "size": [160, 120], "items": {"drawn": {"id": "drawn", "kind": "marks@1", "name": "Drawn", "order": "a0",
            "params": set}}});
    let mut side = open(&evidence);
    show(&mut side, &document);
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
