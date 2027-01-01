mod common;

use common::{Side, Store};
use serde_json::{json, Value};

const DOC: &str = "01JB1790D00000000000000041";

fn world(evidence: &Store, height: u32) -> Value {
    json!({"evidence": evidence.0, "record": {}, "packs": [],
        "sessions": {"alpha": {"thread": "thread-alpha", "name": "alpha", "process": {"pid": 0, "start": 0}}},
        "panels": {"main": {"rect": [0, 0, 320, height]}},
        "docs": {DOC: {"panel": "main"}}})
}

fn opened(evidence: &Store) -> Side {
    Side::open(world(evidence, 200))
}

fn board(image: &str) -> Value {
    let license = json!({"id": "cc0", "terms": "CC0 1.0", "shareable": true, "credit": "a #1790 test fixture"});
    json!({"format": 1, "profile": "board", "title": "Probe", "description": "A probe.", "size": [320, 200],
        "assets": {"image": {"sha256": image.repeat(64), "license": license}},
        "items": {"card": {"id": "card", "kind": "rect@1", "name": "card", "order": "a0",
            "params": {"box": [0, 0, 40, 40], "paint": {"fill": {"role": "ink"}}}}}})
}

fn shown(document: Value) -> Value {
    json!({"call": {"call": "deep_show", "session": "alpha", "doc": DOC, "document": document}})
}

fn set(patch: &str, base: u64, id: &str, path: &str, value: Value) -> Value {
    json!({"call": {"call": "deep_show", "session": "alpha", "doc": DOC, "patch": {
        "patch": patch, "doc": DOC, "base": base, "reason": "a test",
        "ops": [{"op": "set", "id": id, "path": format!("items/{id}/{path}"), "value": value}]}}})
}

fn widened(base: u64, width: u32) -> Value {
    let patch = format!("01JB1790P000000000000{width:05}");
    set(&patch, base, "card", "params/box", json!([0, 0, width, 40]))
}

fn outcome_and_rev(answer: &Value) -> [&Value; 2] {
    [&answer["reply"]["outcome"], &answer["reply"]["rev"]]
}

fn a_failed_write_keeps_the_revision_before_it(test: &str, file: &str, second: Value) {
    let whole = Store::new(&format!("1790-{test}-whole"));
    let mut side = opened(&whole);
    side.line(shown(board("a")));
    let saved = side.line(second.clone());
    assert_eq!(saved["reply"]["rev"], 2, "with no write failing: {saved}");
    let name = saved["presented"][file].as_str().expect("its hash");

    let failing = Store::new(&format!("1790-{test}-failing"));
    let mut side = opened(&failing);
    let first = side.line(shown(board("a")));
    assert_eq!(first["reply"]["rev"], 1, "{first}");
    let in_the_way = failing.0.join(&name[..2]);
    std::fs::write(&in_the_way, "a file where its folder goes").expect("the folder isn't there");
    let refused = side.line(second.clone());
    assert_eq!(refused["reply"]["outcome"], "refused", "{refused}");
    assert_eq!(refused["reply"]["code"], "evidence_unwritable", "{refused}");
    assert_eq!(refused["presented"], Value::Null, "nothing to record");

    std::fs::remove_file(&in_the_way).expect("the folder can be made again");
    let held = side.line(json!({"call": {"call": "presented", "doc": DOC}}));
    assert_eq!(held["presented"]["rev"], 1, "{held}");
    assert_eq!(held["presented"]["hash"], first["presented"]["hash"]);
    let again = side.line(second);
    assert_eq!(again["presented"]["hash"], saved["presented"]["hash"]);
    assert_eq!(again["presented"]["closure"], saved["presented"]["closure"]);
    assert_eq!(outcome_and_rev(&again), outcome_and_rev(&saved));
}

#[test]
fn a_show_whose_document_cannot_be_written_is_refused() {
    a_failed_write_keeps_the_revision_before_it("document", "hash", shown(board("b")));
}

#[test]
fn a_show_whose_listing_cannot_be_written_is_refused() {
    a_failed_write_keeps_the_revision_before_it("listing", "closure", shown(board("b")));
}

#[test]
fn a_patch_whose_document_cannot_be_written_is_refused() {
    a_failed_write_keeps_the_revision_before_it("patch", "hash", widened(1, 50));
}

fn scene(maps: Value) -> Value {
    json!({"format": 1, "profile": "scene", "title": "A box", "description": "A box that wears a map.",
        "size": [64, 64], "camera": "cam", "transport": {"span": "2s", "frame_rate": [60, 1]},
        "requires": {"modules": {"scene3d": "^1"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "cam", "order": "a0", "params": {
                "projection": "orthographic", "position": [0, 0, 5], "target": [0, 0, 0],
                "view_width": 2, "near": 0.05, "far": 100}},
            "card": {"id": "card", "kind": "mark.box@1", "name": "card", "order": "a1",
                "params": {"size": [1, 1, 0.02]}, "at": {"pos": [0, 0, 0]}, "material": "paper"},
            "paper": {"id": "paper", "kind": "material@1", "name": "paper", "order": "a2",
                "params": {"base_color": [1, 1, 1, 1], "maps": maps}}}})
}

fn white() -> Vec<u8> {
    let mut png = std::io::Cursor::new(Vec::new());
    image::RgbImage::from_pixel(8, 8, image::Rgb([255; 3]))
        .write_to(&mut png, image::ImageFormat::Png)
        .expect("a PNG");
    png.into_inner()
}

fn is_refused_until_the_map_is_stored(test: &str, change: impl Fn(&str) -> Value) {
    let evidence = Store::new(&format!("1790-{test}"));
    let map = common::put(&evidence.0, &white());
    let file = evidence.0.join(&map[..2]).join(&map[2..]);
    std::fs::remove_file(&file).expect("the map goes");
    let mut side = opened(&evidence);
    let first = side.line(shown(scene(json!({}))));
    assert_eq!(first["reply"]["outcome"], "presented", "{first}");

    let refused = side.line(change(&map));
    let reply = &refused["reply"];
    assert_eq!(reply["outcome"], "refused", "{refused}");
    let issue = &reply["issues"][0];
    assert_eq!(issue["code"], "asset_missing", "{refused}");
    assert_eq!(issue["path"], "items/paper/params/maps/occlusion");
    assert_eq!(issue["actual"], json!(map));
    assert_eq!(refused["presented"], Value::Null, "nothing to record");

    common::put(&evidence.0, &white());
    let whole = side.line(change(&map));
    let outcome = &whole["reply"]["outcome"];
    assert!(outcome == "presented" || outcome == "applied", "{whole}");
    assert!(whole["presented"]["hash"].is_string(), "{whole}");
}

#[test]
fn a_show_that_adds_a_map_the_store_lacks_is_refused_at_that_map() {
    is_refused_until_the_map_is_stored("show-adds", |map| shown(scene(json!({"occlusion": map}))));
}

#[test]
fn a_patch_that_adds_a_map_the_store_lacks_is_refused_at_that_map() {
    let patch = "01JB1790P00000000000000061";
    is_refused_until_the_map_is_stored("patch-adds", |map| {
        set(patch, 1, "paper", "params/maps/occlusion", json!(map))
    });
}

#[test]
fn a_map_that_was_already_gone_refuses_no_other_change() {
    let evidence = Store::new("1790-already-gone");
    let mut side = opened(&evidence);
    side.line(shown(scene(json!({"occlusion": "a1".repeat(32)}))));
    let patch = "01JB1790P00000000000000062";
    let moved = side.line(set(patch, 1, "card", "params/size", json!([1, 1, 0.5])));
    assert_eq!(moved["reply"]["outcome"], "applied", "{moved}");
}

#[test]
fn a_map_that_was_already_gone_may_move_to_another_item() {
    let evidence = Store::new("1790-gone-moves");
    let mut side = opened(&evidence);
    let worn = scene(json!({"occlusion": "a1".repeat(32)}));
    side.line(shown(worn.clone()));
    let mut changed = worn;
    let mut sheet = changed["items"]["paper"].clone();
    sheet["id"] = json!("sheet");
    sheet["name"] = json!("sheet");
    sheet["order"] = json!("a3");
    changed["items"]["sheet"] = sheet;
    changed["items"]["paper"]["params"]["maps"] = json!({});
    changed["items"]["card"]["material"] = json!("sheet");
    let moved = side.line(shown(changed));
    assert_eq!(moved["reply"]["outcome"], "presented", "{moved}");
    assert_eq!(moved["reply"]["rev"], 2, "{moved}");
}

fn film(more: Value) -> Value {
    let mut film = json!({"format": 1, "profile": "film", "title": "A film", "description": "A film that plays a take.",
        "size": [320, 180], "camera": "cam", "requires": {"modules": {"media": "^1"}},
        "transport": {"frame_rate": [24, 1], "span": "2s", "sample_rate": 48_000},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0", "params": {
                "projection": "orthographic", "target": [160, 90, 0], "view_width": 320}},
            "mover": {"id": "mover", "kind": "rect@1", "name": "Mover", "order": "a1", "params": {
                "box": [0, 60, 40, 40], "paint": {"fill": {"role": "accent"}}}}}});
    let held = film.as_object_mut().expect("a document");
    held.extend(more.as_object().expect("its parts").clone());
    film
}

fn is_refused_at_the_record_of_its_missing_take(test: &str, more: impl Fn(&str, Value) -> Value) {
    let evidence = Store::new(&format!("1790-{test}"));
    let mut side = opened(&evidence);
    let first = side.line(shown(film(json!({}))));
    assert_eq!(first["reply"]["outcome"], "presented", "{first}");

    let gone = "a2".repeat(32);
    let license = json!({"id": "cc0", "terms": "CC0 1.0", "shareable": true, "credit": "a #1790 test fixture"});
    let mut played = more(&gone, license.clone());
    played["assets"] = json!({"take": {"sha256": gone, "license": license}});
    let refused = side.line(shown(film(played)));
    assert_eq!(refused["reply"]["outcome"], "refused", "{refused}");
    let issue = &refused["reply"]["issues"][0];
    assert_eq!(issue["code"], "asset_missing", "{refused}");
    assert_eq!(issue["path"], "assets/take/sha256", "{refused}");
    assert_eq!(issue["actual"], json!(gone));
    assert_eq!(refused["presented"], Value::Null, "nothing to record");
}

#[test]
fn a_show_that_adds_a_spoken_line_whose_take_the_store_lacks_is_refused_at_its_record() {
    is_refused_at_the_record_of_its_missing_take("spoken-line", |_, license| {
        json!({"script": {"narrator": {"name": "A tone", "license": license},
            "lines": {"l1": {"t": "0.2s", "text": "one two", "recording": {"asset": "take"}}},
            "captions": {"profile": "netflix-en-adult"}}})
    });
}

#[test]
fn a_show_that_adds_a_strip_whose_take_the_store_lacks_is_refused_at_its_record() {
    is_refused_at_the_record_of_its_missing_take(
        "strip",
        |take, _| json!({"strips": {"voice": {"track": 1, "src": take, "start": "1s", "in": "0s", "out": "0.5s"}}}),
    );
}

#[test]
fn a_change_refused_for_a_missing_file_stays_refused_when_the_kept_calls_play_again() {
    let size = |patch: &str, base: u64, depth: f64| {
        set(patch, base, "card", "params/size", json!([1, 1, depth]))
    };
    let second = size("01JB1790P00000000000000071", 1, 0.5);
    let third = size("01JB1790P00000000000000072", 2, 0.25);

    let whole = Store::new("1790-stays-refused-whole");
    let mut side = opened(&whole);
    side.line(shown(scene(json!({}))));
    side.line(second.clone());
    let saved = side.line(third.clone());
    let name = saved["presented"]["hash"].as_str().expect("its hash");

    let evidence = Store::new("1790-stays-refused");
    let map = common::put(&whole.0, &white());
    let mut side = opened(&evidence);
    side.line(shown(scene(json!({}))));
    let worn = set(
        "01JB1790P00000000000000070",
        1,
        "paper",
        "params/maps/occlusion",
        json!(map),
    );
    let refused = side.line(worn);
    assert_eq!(refused["reply"]["outcome"], "refused", "{refused}");
    let applied = side.line(second);
    assert_eq!(applied["presented"]["rev"], 2, "{applied}");

    common::put(&evidence.0, &white());
    let in_the_way = evidence.0.join(&name[..2]);
    std::fs::write(&in_the_way, "a file where its folder goes").expect("the folder isn't there");
    let unwritten = side.line(third);
    assert_eq!(
        unwritten["reply"]["code"], "evidence_unwritable",
        "{unwritten}"
    );
    let held = side.line(json!({"call": {"call": "presented", "doc": DOC}}));
    assert_eq!(held["presented"]["rev"], 2, "{held}");
    assert_eq!(held["presented"]["hash"], applied["presented"]["hash"]);
}

fn a_refused_show_stays_refused_once_its_file_is_there(
    test: &str,
    first: Value,
    file: &[u8],
    naming: impl Fn(&str) -> Value,
    code: &str,
) {
    let evidence = Store::new(&format!("1790-{test}"));
    let sha = common::put(&evidence.0, file);
    std::fs::remove_file(evidence.0.join(&sha[..2]).join(&sha[2..])).expect("the file goes");
    let mut side = opened(&evidence);
    let shown_first = side.line(shown(first));
    assert_eq!(
        shown_first["reply"]["outcome"], "presented",
        "{shown_first}"
    );
    let refused = side.line(shown(naming(&sha)));
    assert_eq!(refused["reply"]["outcome"], "refused", "{refused}");
    assert_eq!(refused["reply"]["issues"][0]["code"], code, "{refused}");
    let renamed = set(
        "01JB1790P00000000000000081",
        1,
        "card",
        "name",
        json!("A card"),
    );
    let applied = side.line(renamed);
    assert_eq!(applied["reply"]["outcome"], "applied", "{applied}");

    common::put(&evidence.0, file);
    side.takes(world(&evidence, 240));
    let held = side.line(json!({"call": {"call": "presented", "doc": DOC}}));
    let (held, recorded) = (&held["presented"], &applied["presented"]);
    assert_eq!(
        (&held["rev"], &held["hash"]),
        (&recorded["rev"], &recorded["hash"])
    );
}

#[test]
fn a_show_refused_for_a_missing_map_stays_refused_and_keeps_its_number_when_played_again() {
    let first = scene(json!({}));
    let naming = |map: &str| scene(json!({"occlusion": map}));
    a_refused_show_stays_refused_once_its_file_is_there(
        "map-stays",
        first,
        &white(),
        naming,
        "asset_missing",
    );
}

#[test]
fn a_show_refused_for_a_missing_terminal_recording_stays_refused_when_played_again() {
    let recording = format!(
        "{}\n{}\n",
        json!({"cols": 20, "rows": 4}),
        json!({"at": 352_800_000, "text": "step 1\r\n"})
    );
    let colors = [
        "black", "red", "green", "yellow", "blue", "magenta", "cyan", "white",
    ];
    let ansi: Vec<String> = ["term_", "term_bright_"]
        .iter()
        .flat_map(|set| colors.map(|color| format!("{set}{color}")))
        .collect();
    let naming = |sha: &str| {
        let mut played = board("a");
        played["transport"] = json!({"span": "3s", "frame_rate": [30, 1]});
        played["requires"] = json!({"modules": {"cells": "^1"}});
        played["assets"]["recording"] =
            json!({"sha256": sha, "license": played["assets"]["image"]["license"]});
        played["items"]["run"] = json!({"id": "run", "kind": "cells@1", "name": "Test run", "order": "a1", "at": {"pos": [16, 16, 0]},
            "params": {"size": {"cols": 20, "rows": 4, "cell": [8, 16]},
                "font": {"family": "mono", "size": 13, "fallback": [], "ligatures": false},
                "palette": {"fg": "ink", "bg": "ground", "ansi": ansi, "truecolor": true},
                "play": {"asset": sha, "start": "0s", "in": 0, "rate": [1, 1]}}});
        played
    };
    a_refused_show_stays_refused_once_its_file_is_there(
        "recording-stays",
        board("a"),
        recording.as_bytes(),
        naming,
        "unknown_asset",
    );
}

#[test]
fn a_document_a_crash_left_torn_is_written_whole_when_it_is_shown_again() {
    let evidence = Store::new("1790-torn");
    let saved = opened(&evidence).line(shown(board("a")));
    let hash = saved["presented"]["hash"].as_str().expect("its hash");
    let file = evidence.0.join(&hash[..2]).join(&hash[2..]);
    let whole = std::fs::read(&file).expect("the document is stored");
    std::fs::write(&file, &whole[..whole.len() / 2]).expect("the crash tears it");

    let again = opened(&evidence).line(shown(board("a")));
    assert_eq!(again["presented"]["hash"], *hash, "{again}");
    assert_eq!(std::fs::read(&file).expect("the document"), whole);
}
