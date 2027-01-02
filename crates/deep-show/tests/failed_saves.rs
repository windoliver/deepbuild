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

#[test]
fn a_show_refused_for_a_missing_map_stays_refused_and_keeps_its_number_when_played_again() {
    let evidence = Store::new("1790-map-stays");
    let sha = common::put(&evidence.0, &white());
    std::fs::remove_file(evidence.0.join(&sha[..2]).join(&sha[2..])).expect("the file goes");
    let mut side = opened(&evidence);
    let shown_first = side.line(shown(scene(json!({}))));
    assert_eq!(
        shown_first["reply"]["outcome"], "presented",
        "{shown_first}"
    );
    let refused = side.line(shown(scene(json!({"occlusion": sha}))));
    assert_eq!(refused["reply"]["outcome"], "refused", "{refused}");
    assert_eq!(
        refused["reply"]["issues"][0]["code"], "asset_missing",
        "{refused}"
    );
    let renamed = set(
        "01JB1790P00000000000000081",
        1,
        "card",
        "name",
        json!("A card"),
    );
    let applied = side.line(renamed);
    assert_eq!(applied["reply"]["outcome"], "applied", "{applied}");

    common::put(&evidence.0, &white());
    side.takes(world(&evidence, 240));
    let held = side.line(json!({"call": {"call": "presented", "doc": DOC}}));
    let (held, recorded) = (&held["presented"], &applied["presented"]);
    assert_eq!(
        (&held["rev"], &held["hash"]),
        (&recorded["rev"], &recorded["hash"])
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

#[test]
fn a_revision_applied_with_its_map_stays_current_when_played_again_once_the_map_is_lost() {
    let evidence = Store::new("1790-lost-later");
    let map = common::put(&evidence.0, &white());
    let mut side = opened(&evidence);
    side.line(shown(scene(json!({}))));
    let worn = json!({"occlusion": map});
    let dressed = side.line(set(
        "01JB1790P00000000000000091",
        1,
        "paper",
        "params/maps",
        worn,
    ));
    assert_eq!(dressed["reply"]["outcome"], "applied", "{dressed}");
    let thinner = json!([1, 1, 0.5]);
    let applied = side.line(set(
        "01JB1790P00000000000000092",
        2,
        "card",
        "params/size",
        thinner,
    ));
    assert_eq!(applied["reply"]["rev"], 3, "{applied}");

    std::fs::remove_file(evidence.0.join(&map[..2]).join(&map[2..])).expect("the map is lost");
    side.takes(world(&evidence, 240));
    let held = side.line(json!({"call": {"call": "presented", "doc": DOC}}));
    assert_eq!(held["presented"]["rev"], 3, "{held}");
    assert_eq!(held["presented"]["hash"], applied["presented"]["hash"]);
}

#[test]
fn an_undo_back_to_a_map_that_was_already_gone_is_applied() {
    let evidence = Store::new("1790-undo-to-gone");
    let mut side = opened(&evidence);
    side.line(shown(scene(json!({"occlusion": "a1".repeat(32)}))));
    let bared = "01JB1790P00000000000000093";
    let bare = side.line(set(bared, 1, "paper", "params/maps", json!({})));
    assert_eq!(bare["reply"]["outcome"], "applied", "{bare}");
    let undone = side.line(
        json!({"call": {"call": "deep_show", "session": "alpha", "doc": DOC,
        "undo": {"patch": "01JB1790P00000000000000094", "of": bared}}}),
    );
    assert_eq!(undone["reply"]["outcome"], "applied", "{undone}");
}

#[test]
fn a_text_that_reads_as_a_hash_names_no_file() {
    let evidence = Store::new("1790-text-hash");
    let mut side = opened(&evidence);
    side.line(shown(board("a")));
    let mut worded = board("a");
    worded["items"]["words"] = json!({"id": "words", "kind": "text@1", "name": "words", "order": "a1",
        "params": {"font": "serif", "size": 8, "at": [10, 100], "text": "ab".repeat(32), "paint": {"fill": {"role": "ink"}}}});
    let answered = side.line(shown(worded));
    assert_eq!(answered["reply"]["outcome"], "presented", "{answered}");
}

fn is_presented_with_an_image_its_mesh_holds(
    test: &str,
    named: impl Fn(&str, &mut Value) -> String,
) {
    let mesh = include_bytes!("../../../tests/acceptance/1729/fixtures/BoxTextured.glb");
    let long = |at: usize| u32::from_le_bytes(mesh[at..at + 4].try_into().expect("4 bytes"));
    let bytes_at = 20 + long(12) as usize;
    let gltf: Value = serde_json::from_slice(&mesh[20..bytes_at]).expect("its JSON");
    let view = gltf["images"][0]["bufferView"]
        .as_u64()
        .expect("an image it holds");
    let view = &gltf["bufferViews"][view as usize];
    let part = |name: &str| view[name].as_u64().unwrap_or(0) as usize;
    let from = bytes_at + 8 + part("byteOffset");
    let elsewhere = Store::new(&format!("1790-{test}-elsewhere"));
    let image = common::put(&elsewhere.0, &mesh[from..from + part("byteLength")]);

    let evidence = Store::new(&format!("1790-{test}"));
    let stored = common::put(&evidence.0, mesh);
    let mut side = opened(&evidence);
    side.line(shown(scene(json!({}))));
    let mut boxed = scene(json!({"occlusion": image}));
    let file = named(&stored, &mut boxed);
    boxed["items"]["box"] = json!({"id": "box", "kind": "mesh.asset@1", "name": "box", "order": "a3",
        "params": {"sha256": file, "node": 0}, "at": {"pos": [0, 0, 0]}, "material": "paper"});
    let answered = side.line(shown(boxed));
    assert_eq!(answered["reply"]["outcome"], "presented", "{answered}");
}

#[test]
fn a_map_held_in_a_mesh_the_same_revision_adds_is_no_missing_file() {
    is_presented_with_an_image_its_mesh_holds("in-a-mesh", |stored, _| stored.to_string());
}

#[test]
fn a_map_held_in_a_mesh_named_by_its_record_is_no_missing_file() {
    is_presented_with_an_image_its_mesh_holds("in-a-named-mesh", |stored, doc| {
        let license =
            json!({"id": "cc-by", "terms": "CC BY 4.0", "shareable": true, "credit": "Cesium"});
        doc["assets"] = json!({"crate": {"sha256": stored, "kind": "mesh", "license": license}});
        "crate".to_string()
    });
}

#[test]
fn a_table_column_of_hashes_names_no_file() {
    let evidence = Store::new("1790-column-of-hashes");
    let mut side = opened(&evidence);
    side.line(shown(board("a")));
    let mut listed = board("a");
    let scale = |id: &str, order: &str| {
        json!({"id": id, "kind": "scale@1", "name": id, "order": order,
        "params": {"domain": [0, 10], "range": [20, 180]}})
    };
    listed["items"]["across"] = scale("across", "a1");
    listed["items"]["down"] = scale("down", "a2");
    listed["items"]["files"] = json!({"id": "files", "kind": "marks@1", "name": "files", "order": "a3", "params": {
        "mark": "point", "n": 1, "key": "sha256",
        "columns": {"sha256": {"dtype": "str", "len": 1, "data": ["ab".repeat(32)]}, "x": {"const": 4}, "y": {"const": 6}},
        "encode": {"x": {"column": "x", "scale": "across"}, "y": {"column": "y", "scale": "down"}, "size": 6},
        "paint": {"fill": {"role": "ink"}}}});
    let answered = side.line(shown(listed));
    assert_eq!(answered["reply"]["outcome"], "presented", "{answered}");
}

#[test]
fn a_hash_given_to_a_pack_input_names_a_file_only_where_the_pack_declares_an_asset() {
    let evidence = Store::new("1790-pack-input-type");
    let mut world = world(&evidence, 200);
    world["packs"] = json!([common::stamp_pack(&evidence.0)]);
    let mut side = Side::open(world);
    let stamped = |params: Value, digest: &str| {
        let mut document = board("a");
        document["packs"] = json!(["acme/stamp@1.0.0"]);
        document["items"]["mark"] = json!({"id": "mark", "kind": "stamp.mark@1", "name": "mark", "order": "a1",
            "params": params, "at": {"pos": [0, 0, 0]}});
        let set = json!([{"op": "set", "path": "items/mark/params/digest", "value": digest}]);
        document["variants"] =
            json!({"words": {"default": "said", "options": [{"name": "said", "patch": set}]}});
        shown(document)
    };
    let first = side.line(stamped(json!({}), ""));
    assert_eq!(first["reply"]["outcome"], "presented", "{first}");

    let digest = "c3".repeat(32);
    let worded = side.line(stamped(json!({"digest": digest}), &"c4".repeat(32)));
    assert_eq!(worded["reply"]["outcome"], "presented", "{worded}");

    let gone = "c5".repeat(32);
    let pictured = json!({"digest": gone, "picture": gone});
    let refused = side.line(stamped(pictured, ""));
    assert_eq!(refused["reply"]["outcome"], "refused", "{refused}");
    let issue = &refused["reply"]["issues"][0];
    assert_eq!(issue["code"], "asset_missing", "{refused}");
    assert_eq!(issue["path"], "items/mark/params/picture", "{refused}");
}

#[test]
fn a_citation_that_reads_as_a_hash_names_no_file() {
    let evidence = Store::new("1790-citation-hash");
    let mut side = opened(&evidence);
    side.line(shown(board("a")));
    let mut cited = board("a");
    cited["items"]["card"]["certainty"] =
        json!({"kind": "documented", "cite": ["A survey of 1906", "ab".repeat(32)]});
    let answered = side.line(shown(cited));
    assert_eq!(answered["reply"]["outcome"], "presented", "{answered}");
}

#[test]
fn a_text_control_that_starts_with_a_hash_names_no_file() {
    let evidence = Store::new("1790-typed-hash");
    let mut side = opened(&evidence);
    side.line(shown(board("a")));
    let mut typed = board("a");
    typed["requires"] = json!({"modules": {"input": "^1"}});
    typed["transport"] = json!({"span": "10s", "frame_rate": [60, 1]});
    typed["controls"] = json!({"digest": {"kind": "text", "class": "document", "label": "Digest",
        "role": "textbox", "default": "ab".repeat(32)}});
    let answered = side.line(shown(typed));
    assert_eq!(answered["reply"]["outcome"], "presented", "{answered}");
}

#[test]
fn a_missing_record_that_only_a_pack_input_of_words_says_refuses_nothing() {
    let evidence = Store::new("1790-pack-says-a-record");
    let mut world = world(&evidence, 200);
    world["packs"] = json!([common::stamp_pack(&evidence.0)]);
    let mut side = Side::open(world);
    let stamped = |spare: &str, params: Value| {
        let mut document = board("a");
        document["packs"] = json!(["acme/stamp@1.0.0"]);
        document["assets"]["spare"] = document["assets"]["image"].clone();
        document["assets"]["spare"]["sha256"] = json!(spare);
        document["items"]["mark"] = json!({"id": "mark", "kind": "stamp.mark@1", "name": "mark", "order": "a1",
            "params": params, "at": {"pos": [0, 0, 0]}});
        shown(document)
    };
    let stored = common::put(&evidence.0, &white());
    let first = side.line(stamped(&stored, json!({})));
    assert_eq!(first["reply"]["outcome"], "presented", "{first}");

    let [named, spelled, drawn] = ["c6", "c7", "c8"].map(|byte| byte.repeat(32));
    for (spare, digest) in [(&named, "spare"), (&spelled, spelled.as_str())] {
        let said = side.line(stamped(spare, json!({"digest": digest})));
        assert_eq!(said["reply"]["outcome"], "presented", "{said}");
    }
    let refused = side.line(stamped(
        &drawn,
        json!({"digest": "spare", "picture": drawn}),
    ));
    assert_eq!(refused["reply"]["outcome"], "refused", "{refused}");
    let issue = &refused["reply"]["issues"][0];
    assert_eq!(issue["code"], "asset_missing", "{refused}");
    assert_eq!(issue["path"], "assets/spare/sha256", "{refused}");
}

fn is_refused_for_the_image_it_names(test: &str, item: Value, field: &str) {
    let evidence = Store::new(&format!("1790-{test}"));
    let mut side = opened(&evidence);
    side.line(shown(scene(json!({}))));
    let mut lit = scene(json!({}));
    lit["items"]["lit"] = item;
    let refused = side.line(shown(lit));
    assert_eq!(refused["reply"]["outcome"], "refused", "{refused}");
    let issue = &refused["reply"]["issues"][0];
    assert_eq!(issue["code"], "asset_missing", "{refused}");
    assert_eq!(issue["path"], format!("items/lit/params/{field}"));
}

#[test]
fn a_show_that_adds_a_lit_panel_whose_picture_the_store_lacks_is_refused_at_that_field() {
    let panel = json!({"id": "lit", "kind": "light.area@1", "name": "lit", "order": "a3", "at": {"pos": [0, 0, 2]},
        "params": {"shape": "rect", "size": [1, 1], "power": 100, "range": 1000, "emission": "c3".repeat(32)}});
    is_refused_for_the_image_it_names("lit-panel", panel, "emission");
}

#[test]
fn a_show_that_adds_a_sky_whose_image_the_store_lacks_is_refused_at_that_field() {
    let sky = json!({"id": "lit", "kind": "sky@1", "name": "lit", "order": "a3",
        "params": {"top": [0.15, 0.3, 0.75, 1], "low": [0.45, 0.6, 0.85, 1], "environment": {"from": "c3".repeat(32)}}});
    is_refused_for_the_image_it_names("sky", sky, "environment/from");
}

#[test]
fn a_show_that_adds_a_map_the_store_holds_torn_is_refused_at_that_map() {
    let evidence = Store::new("1790-torn-map");
    let mut side = opened(&evidence);
    side.line(shown(scene(json!({}))));
    let whole = white();
    let map = common::put(&evidence.0, &whole);
    let file = evidence.0.join(&map[..2]).join(&map[2..]);
    std::fs::write(&file, &whole[..whole.len() / 2]).expect("the crash tears it");
    let refused = side.line(shown(scene(json!({"occlusion": map}))));
    assert_eq!(refused["reply"]["outcome"], "refused", "{refused}");
    let issue = &refused["reply"]["issues"][0];
    assert_eq!(issue["code"], "asset_missing", "{refused}");
    assert_eq!(issue["path"], "items/paper/params/maps/occlusion");
}

fn yard(doll: Value) -> Value {
    json!({"format": 1, "profile": "scene", "title": "A yard", "description": "An arm falls.",
        "size": [64, 64], "camera": "cam", "transport": {"span": "1s", "frame_rate": [60, 1]},
        "requires": {"modules": {"scene3d": "^1", "physics": "^1"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "cam", "order": "a0", "params": {
                "projection": "orthographic", "position": [0, 0, 5], "target": [0, 0, 0],
                "view_width": 2, "near": 0.05, "far": 100}},
            "hero": {"id": "hero", "kind": "mesh.asset@1", "name": "hero", "order": "a1",
                "params": {"sha256": doll["arm"], "node": {"scene": 0}}, "at": {"pos": [0, 2, 0]}}},
        "worlds": {"yard": {
            "kind": "physics.world@1", "dimensions": 3, "step_rate": 60, "gravity": [0, -9.81, 0],
            "backend": {"name": "rapier3d", "version": "=0.36.1"}, "checkpoint": {"every": 60},
            "capacity": {"bodies": 4, "shapes": 4, "joints": 2, "contacts": 32, "particles": 0},
            "contact_materials": {}, "shapes": {}, "bodies": {},
            "ragdolls": {"doll": doll["rig"]}}}})
}

#[test]
fn a_show_that_adds_a_ragdoll_profile_the_store_lacks_is_refused_at_that_profile() {
    let evidence = Store::new("1790-profile-gone");
    let arm = include_bytes!("../../../packages/jobs/import/fixtures/scene/arm.glb");
    let arm = common::put(&evidence.0, arm);
    let bone = json!({"radius": 0.1, "mass": 1, "swing": [40, 40], "twist": [-20, 20]});
    let mut rig = json!({"skin": "hero", "map": {"root": bone, "tip": bone}});
    let mut side = opened(&evidence);
    let first = side.line(shown(yard(json!({"arm": arm, "rig": rig}))));
    assert_eq!(first["reply"]["outcome"], "presented", "{first}");
    rig["profile"] = json!("c3".repeat(32));
    let refused = side.line(shown(yard(json!({"arm": arm, "rig": rig}))));
    assert_eq!(refused["reply"]["outcome"], "refused", "{refused}");
    let issue = &refused["reply"]["issues"][0];
    assert_eq!(issue["code"], "asset_missing", "{refused}");
    assert_eq!(issue["path"], "worlds/yard/ragdolls/doll/profile");
}

#[test]
fn a_record_nothing_draws_refuses_nothing_though_a_card_says_its_name() {
    let evidence = Store::new("1790-said-not-drawn");
    let mut side = opened(&evidence);
    side.line(shown(board("a")));
    let mut said = board("b");
    said["items"]["words"] = json!({"id": "words", "kind": "text@1", "name": "words", "order": "a1",
        "params": {"font": "serif", "size": 8, "at": [10, 100], "text": "image", "paint": {"fill": {"role": "ink"}}}});
    let answered = side.line(shown(said));
    assert_eq!(answered["reply"]["outcome"], "presented", "{answered}");
}

#[test]
fn a_record_nothing_draws_refuses_nothing_though_a_kind_a_role_or_a_profile_is_called_the_same() {
    let evidence = Store::new("1790-called-the-same");
    let mut side = opened(&evidence);
    side.line(shown(board("a")));
    let mut called = board("b");
    let mut record = called["assets"]["image"].clone();
    record["kind"] = json!("image");
    for name in ["image", "rect", "ink", "board"] {
        called["assets"][name] = record.clone();
    }
    let answered = side.line(shown(called));
    assert_eq!(answered["reply"]["outcome"], "presented", "{answered}");
}
