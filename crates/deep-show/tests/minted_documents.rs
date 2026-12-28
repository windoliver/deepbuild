//! #1721: a document the hub minted, one its world stores no document for, is a shared document
//! from its first revision on the hub's canvas side: what #96 defines for patches, whole revisions,
//! undo, `read` and history holds on it, and the hub's record opens it again.
mod common;

use common::{Side, Store};
use serde_json::{json, Value};

const DOC: &str = "01JB1721000000000000000001";
const PATCHES: [&str; 3] = [
    "01JB1721000000000000000011",
    "01JB1721000000000000000012",
    "01JB1721000000000000000013",
];

/// One canvas side on an evidence folder, its world naming DOC with what the record holds of it.
fn open(evidence: &Store, recorded: Value) -> Side {
    open_with(evidence, recorded, json!([]))
}

fn open_with(evidence: &Store, recorded: Value, packs: Value) -> Side {
    let session = |n: &str| json!({"thread": format!("thread-{n}"), "name": n, "process": {"pid": 0, "start": 0}});
    Side::open(json!({"evidence": evidence.0, "record": {}, "packs": packs,
        "sessions": {"alpha": session("alpha"), "beta": session("beta")},
        "panels": {"main": {"rect": [0, 0, 320, 200]}},
        "docs": {DOC: {"panel": "main", "recorded": recorded}}}))
}

impl Side {
    /// The call's reply, and the revision it presented as the hub would record it.
    fn call(&mut self, call: Value) -> (Value, Value) {
        let mut answer = self.line(json!({"call": call}));
        (answer["reply"].take(), answer["presented"].take())
    }
    fn show(&mut self, session: &str, items: Value) -> (Value, Value) {
        self.call(
            json!({"call": "deep_show", "session": session, "doc": DOC, "document": board(items)}),
        )
    }
    fn patch(&mut self, session: &str, id: &str, base: u64, ops: Value) -> (Value, Value) {
        let patch = json!({"patch": id, "doc": DOC, "base": base, "reason": "a test", "ops": ops});
        self.call(json!({"call": "deep_show", "session": session, "doc": DOC, "patch": patch}))
    }
    fn read(&mut self) -> Value {
        self.call(json!({"call": "read", "doc": DOC})).0
    }
    fn takes_input(&mut self, event: Value) -> Value {
        self.call(json!({"call": "input", "panel": "main", "event": event, "hid": true}))
            .0
    }
    fn drawn_back(&mut self, rev: u64) -> Value {
        let call =
            json!({"call": "render_back", "session": "alpha", "doc": DOC, "t": "1s", "rev": rev});
        self.call(call).0["snapshots"][0]["sha256"].take()
    }
    fn ask_at(&mut self, pointer: [u32; 2]) -> Value {
        self.call(json!({"call": "ask", "panel": "main", "session": "alpha",
            "words": "What is this?", "pointer": pointer}));
        let (asked, _) = self.call(json!({"call": "messages", "session": "alpha"}));
        let newest = asked["messages"].as_array().and_then(|kept| kept.last());
        newest.expect("the ask is kept")["attachment"].clone()
    }
    fn evaluated(&mut self) -> Value {
        let read = json!({"call": "eval", "doc": DOC, "t": 0, "pixels": true});
        self.call(read).0["snapshots"][0]["sha256"].take()
    }
    fn view(&mut self) -> Value {
        self.call(json!({"call": "view", "panel": "main"})).0["snapshot"]["sha256"].take()
    }
    fn sets(&mut self, control: &str, value: Value) -> Value {
        self.takes_input(json!({"type": "control", "control": control, "value": value}))
    }
    fn clicks(&mut self, at: [u32; 2]) -> Value {
        self.takes_input(json!({"type": "down", "pos": at, "mods": []}));
        self.takes_input(json!({"type": "up", "pos": at, "mods": []}))["state"]["selection"].take()
    }
    fn quotes_across(&mut self, y: u32) -> Value {
        for (kind, x) in [("down", 22), ("move", 300), ("up", 300)] {
            self.takes_input(json!({"type": kind, "pos": [x, y], "mods": ["alt"]}));
        }
        self.ask_at([60, y])["quote"].take()
    }
    fn steps_at_half_a_second(&mut self) -> Value {
        let read = json!({"call": "eval", "doc": DOC, "t": 352_800_000, "arrays": ["game.steps"]});
        self.call(read).0["arrays"]["game.steps"].take()
    }
    fn shown(&mut self, document: Value) -> Value {
        let call =
            json!({"call": "deep_show", "session": "alpha", "doc": DOC, "document": document});
        let (reply, presented) = self.call(call);
        assert_eq!(reply["outcome"], json!("presented"), "{reply}");
        presented
    }
}

fn board(items: Value) -> Value {
    json!({"format": 1, "profile": "board", "title": "Probe", "description": "A probe.", "size": [320, 200], "items": items})
}

fn rect(id: &str, x: u64) -> Value {
    json!({"id": id, "kind": "rect@1", "name": id, "order": "a0", "params": {"box": [x, 0, 40, 40], "paint": {"fill": {"role": "ink"}}}})
}

/// A presented revision as the hub's record holds it.
fn recorded(presented: &Value) -> Value {
    let w = &presented["writer"];
    let writer = format!(
        "{}:{}",
        w["kind"].as_str().unwrap(),
        w["id"].as_str().unwrap()
    );
    json!({"rev": presented["rev"], "writer": writer, "patch": presented["patch"], "hash": presented["hash"]})
}

fn moved(mut item: Value, by: u64) -> Value {
    item["at"] = json!({"pos": [by, 0, 0]});
    item
}

fn picture_of(presented: &Value, item: &str) -> Value {
    let layers = presented["layers"].as_array().into_iter().flatten();
    let holds = |l: &&Value| {
        l["items"]
            .as_array()
            .is_some_and(|i| i.contains(&json!(item)))
    };
    let mut held = layers.filter(holds);
    held.next().expect("the layer that holds it")["picture"].clone()
}

fn counts_presses(evidence: &Store) -> Value {
    let program = common::put(&evidence.0, &common::unhex(common::COUNTER));
    let writes = json!({"steps": {"type": "i32"}, "presses": {"type": "i32"}});
    let mut game = board(json!({"marker": rect("marker", 0),
        "game": {"id": "game", "kind": "logic@1", "name": "Game", "order": "a9", "params":
            {"program": program, "step_rate": 60, "reads": ["press"], "writes": writes}}}));
    game["transport"] = json!({"span": "10s", "frame_rate": [60, 1]});
    game["controls"] = json!({"press": {"kind": "press", "class": "document", "label": "Press",
        "role": "button", "keys": {"t": 1}}});
    game["drivers"] = json!({"count": {"target": "items/marker/at/pos/0", "expr": "100 * n",
        "vars": {"n": "game.presses[0]"}}});
    game
}

fn press() -> Value {
    json!({"type": "key", "key": "t", "phase": "down"})
}

fn mover(kind: &str, params: Value) -> Value {
    json!({"id": "mover", "kind": kind, "name": "Mover", "order": "a8", "params": params})
}

fn cue_list(on: &str) -> Value {
    let go = json!({"id": "go", "targets": [on], "span": "1s", "set": {"at/pos": [60, 0, 0]}});
    mover("cues@1", json!({"cues": [go]}))
}

fn layer(on: &str) -> Value {
    let play = json!({"clip": "slide", "slots": {"who": on}, "start": "0s"});
    mover(
        "anim.layer@1",
        json!({"target": on, "order": "a", "placements": [play]}),
    )
}

fn board_with_a_slide(items: Value) -> Value {
    let mut document = board(items);
    document["clips"] = json!({"slide": {"slots": {"who": {"type": "item", "required": true}},
        "span": "1s", "channels": {"x": {"target": "slot:who/at/pos/0", "type": "f32", "keys": {
            "a": {"t": "0s", "value": 100}, "b": {"t": "1s", "value": 60}}}}}});
    document
}

fn title() -> Value {
    json!({"id": "title", "kind": "text@1", "name": "Title", "order": "a7", "at": {"pos": [20, 120, 0]},
        "params": {"text": "Hello there", "size": 24, "box": {"w": 280, "h": 40}}})
}

fn slides(id: &str, axis: usize, item: Value) -> Value {
    let mut page = board(json!({ id: item }));
    page["controls"] = json!({"by": {"kind": "slider", "class": "document", "label": "By",
        "role": "slider", "range": [0, 200], "default": 0}});
    page["drivers"] = json!({"slide": {"target": format!("items/{id}/at/pos/{axis}"), "expr": "by",
        "vars": {"by": "controls/by/value"}}});
    page
}

fn moved_by(mover: Value) -> Value {
    board_with_a_slide(json!({"marker": moved(rect("marker", 0), 0), "mover": mover}))
}

/// `id`'s box's left edge as `read` gives it.
fn left(read: &Value, id: &str) -> Value {
    read["document"]["items"][id]["params"]["box"][0].clone()
}

#[test]
fn a_page_shown_again_by_another_writer_still_draws_the_first_writers_items() {
    let evidence = Store::new("1721-shown-again");
    let mut side = open(&evidence, json!([]));
    let mut seen_by = |session: &str, rev: u64| {
        let (reply, presented) = side.show(session, json!({"one": rect("one", 0)}));
        assert_eq!(reply["outcome"], json!("presented"), "{reply}");
        let panel = picture_of(&presented, "one");
        [panel, side.drawn_back(rev), side.evaluated()]
    };
    let first = seen_by("alpha", 1);
    assert!(first.iter().all(Value::is_string), "{first:?}");
    assert_eq!(seen_by("beta", 2), first);
}

#[test]
fn a_page_in_the_dark_theme_lies_on_its_dark_ground_in_every_picture() {
    let evidence = Store::new("1721-dark");
    let mut side = open(&evidence, json!([]));
    let mut page = board(json!({"one": rect("one", 0)}));
    page["look"] = json!({"theme": "dark"});
    let presented = side.shown(page.clone());
    let out = evidence.0.join("still");
    let calls = json!([
        {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": page},
        {"call": "export", "doc": DOC, "out": out, "range": {"still": {"t": "0s"}}, "video": {"codec": "png_seq"}},
    ]);
    let replies = common::replies(&common::scenario(&evidence.0, &[DOC], calls));
    assert_eq!(replies[1]["outcome"], "exported", "{replies:?}");
    let files = std::fs::read_dir(&out).expect("the still's folder");
    let still = files.map(|file| file.expect("a file").path());
    let still = still.min().expect("the still's file");
    let panel = picture_of(&presented, "one");
    let kept = [panel, side.drawn_back(1), side.evaluated()];
    let kept = kept.map(|sha| common::kept(&evidence.0, sha.as_str().expect("a picture")));
    let [ink, night] = [[0xf2, 0xf3, 0xf5, 255], [4, 4, 5, 255]];
    for png in kept.into_iter().chain(std::fs::read(still)) {
        let drawn = image::load_from_memory(&png).expect("a PNG").to_rgba8();
        let seen = [(10, 10), (300, 190)].map(|(x, y)| drawn.get_pixel(x, y).0);
        assert_eq!(seen, [ink, night]);
    }
}

#[test]
fn every_writers_layer_holds_and_the_record_opens_it_again() {
    let evidence = Store::new("1721-layers");
    let mut side = open(&evidence, json!([]));
    let (first, r1) = side.show("alpha", json!({"one": rect("one", 0)}));
    assert_eq!(first["rev"], json!(1), "{first}");

    // A refused whole revision takes the number 2: the patch on the last good one is revision 3.
    let (refused, _) = side.show("alpha", json!({"two": rect("two", 0)}));
    assert_eq!(
        refused["issues"][0]["code"],
        json!("unintended_removal"),
        "{refused}"
    );
    let moved = json!([{"op": "set", "id": "one", "path": "items/one/params/box", "value": [60, 0, 40, 40]}]);
    let (applied, r3) = side.patch("alpha", PATCHES[0], 1, moved);
    assert_eq!(
        (&applied["outcome"], &applied["rev"]),
        (&json!("applied"), &json!(3)),
        "{applied}"
    );
    assert_eq!(r3["patch"], json!(PATCHES[0]), "{r3}");

    // Another session's whole revision fills its own layer and leaves the first one's alone.
    let (theirs, r4) = side.show("beta", json!({"three": rect("three", 100)}));
    assert_eq!(
        (&theirs["outcome"], &theirs["created"]),
        (&json!("presented"), &json!(["three"])),
        "{theirs}"
    );
    let read = side.read();
    assert_eq!(read["draws"], json!(["one", "three"]), "{read}");
    assert_eq!(
        read["document"]["layers"].as_object().map(|l| l.len()),
        Some(2),
        "{read}"
    );

    // Neither session writes the other's item.
    let theirs =
        json!([{"op": "set", "id": "one", "path": "items/one/params/box", "value": [0, 0, 1, 1]}]);
    let (refused, kept) = side.patch("beta", PATCHES[1], 4, theirs);
    assert_eq!(
        refused["issues"][0]["code"],
        json!("not_your_layer"),
        "{refused}"
    );
    assert_eq!(kept, Value::Null, "a refused patch presents nothing");

    // A fresh canvas side opens it from the record, and undoes and patches it there.
    drop(side);
    let record = json!([recorded(&r1), recorded(&r3), recorded(&r4)]);
    let mut side = open(&evidence, record.clone());
    let undo = json!({"patch": PATCHES[1], "of": PATCHES[0]});
    let (undone, r5) =
        side.call(json!({"call": "deep_show", "session": "alpha", "doc": DOC, "undo": undo}));
    assert_eq!(
        (&undone["outcome"], &undone["rev"]),
        (&json!("applied"), &json!(5)),
        "{undone}"
    );
    assert_eq!(left(&side.read(), "one"), json!(0));
    assert_eq!(left(&side.read(), "three"), json!(100));
    let history = side
        .call(json!({"call": "history", "doc": DOC, "item": "one"}))
        .0;
    let revs: Vec<Value> = history["history"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|r| r["rev"].clone())
        .collect();
    assert_eq!(revs, [json!(1), json!(3), json!(5)], "{history}");
    let stale = json!([{"op": "set", "id": "one", "path": "items/one/params/box", "value": [9, 0, 40, 40]}]);
    let (conflict, _) = side.patch("alpha", PATCHES[2], 3, stale);
    assert_eq!(conflict["outcome"], json!("conflict"), "{conflict}");

    // With its newest bytes gone the document stays shut, saying which.
    drop(side);
    let hash = r5["hash"].as_str().expect("a hash").to_string();
    std::fs::remove_file(evidence.0.join(&hash[..2]).join(&hash[2..])).expect("removed");
    let mut all = record.as_array().cloned().unwrap_or_default();
    all.push(recorded(&r5));
    let mut side = open(&evidence, json!(all));
    for (reply, _) in [
        side.show("alpha", json!({"one": rect("one", 0)})),
        side.patch("alpha", PATCHES[2], 4, json!([])),
    ] {
        assert_eq!(
            (
                &reply["outcome"],
                &reply["issues"][0]["code"],
                &reply["issues"][0]["actual"]
            ),
            (&json!("refused"), &json!("asset_missing"), &json!(hash)),
            "{reply}"
        );
    }
}

#[test]
fn a_flat_games_picture_shows_what_its_logic_counted_and_so_does_one_opened_from_the_record() {
    let evidence = Store::new("1721-game");
    let still = |x: u64| {
        let marker = moved(rect("marker", 0), x);
        let presented = open(&evidence, json!([])).shown(board(json!({"marker": marker})));
        picture_of(&presented, "marker")
    };
    let (unpressed, pressed) = (still(0), still(100));
    assert_ne!(unpressed, pressed, "the marker's two places draw apart");

    let mut side = open(&evidence, json!([]));
    let first = side.shown(counts_presses(&evidence));
    assert_eq!(picture_of(&first, "marker"), unpressed, "before a press");
    let reply = side.takes_input(press());
    assert_eq!(reply["appended"][0]["control"], json!("press"), "{reply}");
    let after = picture_of(&reply["presented"], "marker");
    assert_eq!(after, pressed, "after a press");

    let mut again = open(&evidence, json!([recorded(&first)]));
    let (_, reopened) = again.call(json!({"call": "presented", "doc": DOC}));
    assert_eq!(picture_of(&reopened, "marker"), unpressed, "opened again");
}

#[test]
fn a_flat_game_is_drawn_back_where_its_logic_put_it_at_every_revision() {
    let evidence = Store::new("1721-back");
    let still = |x: u64| {
        let mut side = open(&evidence, json!([]));
        side.shown(board(json!({"marker": moved(rect("marker", 0), x)})));
        side.drawn_back(1)
    };
    let (unpressed, pressed) = (still(0), still(100));
    assert!(unpressed.is_string() && pressed.is_string());
    assert_ne!(unpressed, pressed, "the marker's two places draw apart");

    let mut side = open(&evidence, json!([]));
    let mut game = counts_presses(&evidence);
    let first = side.shown(game.clone());
    assert_eq!(side.drawn_back(1), unpressed, "before a press");
    side.takes_input(press());
    assert_eq!(side.drawn_back(1), pressed, "after a press");
    game["title"] = json!("Renamed");
    side.shown(game);
    assert_eq!(side.drawn_back(1), pressed, "its earlier revision");

    let mut again = open(&evidence, json!([recorded(&first)]));
    assert_eq!(again.drawn_back(1), unpressed, "opened from the record");
}

#[test]
fn a_panel_scrubbed_back_shows_where_an_animation_layer_or_a_game_put_a_card() {
    let evidence = Store::new("1721-view");
    let mut game = counts_presses(&evidence);
    game["drivers"]["count"]["vars"]["n"] = json!("game.steps[0]");
    for mut document in [moved_by(layer("marker")), game] {
        let mut side = open(&evidence, json!([]));
        side.shown(document.clone());
        let once_live = side.view();
        assert!(once_live.is_string(), "the panel shows revision 1");
        document["items"]["marker"]["params"]["box"] = json!([0, 60, 40, 40]);
        side.shown(document);
        assert_ne!(side.view(), once_live, "the panel shows revision 2");
        side.takes_input(json!({"type": "control", "control": "time", "value": 100_000_000}));
        assert_eq!(side.view(), once_live, "the panel shows revision 1 again");
    }
}

#[test]
fn a_view_turned_by_hand_stays_turned_over_an_earlier_revision_whose_camera_a_layer_moves() {
    let evidence = Store::new("1721-turned");
    let mut scene = common::lamp([320, 200]);
    scene["clips"] = json!({"slide": {"slots": {"who": {"type": "item", "required": true}},
        "span": "1s", "channels": {"rise": {"target": "slot:who/params/orbit/elevation",
            "type": "f32", "keys": {"a": {"t": "0s", "value": 10}, "b": {"t": "1s", "value": 30}}}}}});
    scene["items"]["mover"] = layer("cam");
    let mut side = open(&evidence, json!([]));
    side.shown(scene.clone());
    let untouched = side.view();
    for (kind, x) in [("down", 40), ("move", 100), ("up", 100)] {
        side.takes_input(json!({"type": kind, "pos": [x, 100], "mods": []}));
    }
    let turned = side.view();
    assert_ne!(turned, untouched, "the drag turns the view");
    scene["items"]["lamp"]["params"]["size"] = json!([1, 1, 1]);
    side.shown(scene);
    assert_ne!(side.view(), turned, "the panel shows revision 2");
    side.sets("time", json!(100_000_000));
    assert_eq!(side.view(), turned, "revision 1 as the viewer turned it");
}

#[test]
fn text_beside_a_card_that_a_cue_list_an_animation_layer_or_a_game_moves_can_be_selected() {
    let evidence = Store::new("1721-text");
    for mut document in [
        moved_by(cue_list("marker")),
        moved_by(layer("marker")),
        counts_presses(&evidence),
    ] {
        document["items"]["title"] = title();
        let mut side = open(&evidence, json!([]));
        side.shown(document);
        assert_eq!(side.quotes_across(134), json!("Hello there"));
    }
}

#[test]
fn an_ask_at_a_title_over_a_scene_an_animation_layer_moves_names_the_title() {
    let evidence = Store::new("1721-ask");
    let mut document = board_with_a_slide(json!({}));
    for (field, value) in common::lamp([320, 200]).as_object().expect("a scene") {
        document[field] = value.clone();
    }
    document["items"]["mover"] = layer("lamp");
    document["items"]["title"] = title();
    let mut side = open(&evidence, json!([]));
    side.shown(document);
    let attached = side.ask_at([60, 134]);
    let handle = attached["handles"][0].as_str().unwrap_or_default();
    assert!(handle.ends_with("#title"), "{attached}");
    assert_eq!(attached["quote"], json!("Hello there"));
}

#[test]
fn an_ask_at_a_box_names_it_where_the_frame_draws_it_and_beside_it_nothing() {
    let evidence = Store::new("1721-ask-box");
    let mut document = common::lamp([320, 200]);
    document["items"]["lamp"]["at"]["pos"] = json!([-2, 0, 0]);
    document["items"]["red"] = json!({"id": "red", "kind": "material@1", "name": "red",
        "order": "a5", "params": {"base_color": [1, 0, 0, 1]}});
    let keys = json!({"a": {"t": "0s", "value": 2}, "b": {"t": "1s", "value": 2}});
    document["channels"] =
        json!({"x": {"target": "items/lamp/at/pos/0", "type": "f32", "keys": keys}});
    let mut side = open(&evidence, json!([]));
    side.shown(document);
    let attached = side.ask_at([240, 100]);
    let handle = attached["handles"][0].as_str().unwrap_or_default();
    assert!(handle.ends_with("#lamp"), "{attached}");
    let beside = side.ask_at([160, 100]);
    assert_eq!(beside["handles"], json!([]), "{beside}");
}

#[test]
fn a_click_and_an_ask_find_a_card_where_its_picture_draws_it() {
    let evidence = Store::new("1721-point");
    let mut channel = board(json!({"marker": moved(rect("marker", 0), 0)}));
    channel["channels"] = json!({"x": {"target": "items/marker/at/pos/0", "type": "f32", "keys": {
        "a": {"t": "0s", "value": 100}, "b": {"t": "1s", "value": 60}}}});
    for (by, document) in [
        ("a channel", channel),
        ("an animation layer", moved_by(layer("marker"))),
        ("a game", counts_presses(&evidence)),
    ] {
        let mut side = open(&evidence, json!([]));
        side.shown(document);
        side.takes_input(press());
        assert_eq!(
            [120, 20].map(|x| side.clicks([x, 20])),
            [json!(["marker"]), json!([])],
            "{by}: a click where it is drawn, then one where it was written"
        );
        let attached = side.ask_at([120, 20]);
        let handle = attached["handles"][0].as_str().unwrap_or_default();
        assert!(handle.ends_with("#marker"), "{by}: {attached}");
    }
}

#[test]
fn a_game_whose_arrays_are_put_in_another_order_is_laid_out_anew() {
    let evidence = Store::new("1721-order");
    let written = counts_presses(&evidence);
    let mut swapped = written.clone();
    let int = json!({"type": "i32"});
    swapped["items"]["game"]["params"]["writes"] = json!({"presses": int, "steps": int});
    let mut side = open(&evidence, json!([]));
    let other = picture_of(&side.shown(swapped.clone()), "marker");
    let put_right = json!([{"op": "set", "id": "game", "path": "items/game/params/writes",
        "value": written["items"]["game"]["params"]["writes"]}]);
    let (applied, right) = side.patch("alpha", PATCHES[0], 1, put_right);
    assert_eq!(applied["outcome"], json!("applied"), "{applied}");
    let steps = side.steps_at_half_a_second();
    assert_eq!(steps, json!(31), "the 31st step is at half a second");
    let alone = open(&evidence, json!([])).shown(written);
    let right = picture_of(&right, "marker");
    assert_eq!(
        right,
        picture_of(&alone, "marker"),
        "as if shown so at once"
    );
    let back = picture_of(&side.shown(swapped), "marker");
    assert_eq!(back, other, "shown whole in the first order again");
    assert_ne!(side.steps_at_half_a_second(), steps);
    assert_ne!(other, right, "the marker reads the steps as its presses");
}

#[test]
fn a_card_hung_from_another_writers_card_is_in_the_picture_the_app_is_sent() {
    let evidence = Store::new("1721-hung");
    let beside_one = |card: Value| {
        let mut side = open(&evidence, json!([]));
        side.show("alpha", json!({"one": moved(rect("one", 0), 100)}));
        let ops = json!([{"op": "create", "item": card}]);
        let (applied, presented) = side.patch("beta", PATCHES[0], 1, ops);
        assert_eq!(applied["outcome"], json!("applied"), "{applied}");
        picture_of(&presented, "two")
    };
    let mut hung = rect("two", 40);
    hung["parent"] = json!("one");
    let placed = beside_one(moved(rect("two", 40), 100));
    assert!(placed.is_string(), "a card of its own has a picture");
    assert_eq!(beside_one(hung), placed, "drawn where its parent puts it");
}

#[test]
fn a_cue_list_or_an_animation_layer_never_moves_another_writers_card() {
    let evidence = Store::new("1721-moves");
    for on in [cue_list, layer] {
        let mut side = open(&evidence, json!([]));
        side.shown(board_with_a_slide(json!({"one": moved(rect("one", 0), 0)})));
        let create = |item: Value| json!({"op": "create", "item": item});
        let on_theirs = json!([create(on("one"))]);
        let (refused, _) = side.patch("beta", PATCHES[0], 1, on_theirs);
        assert_eq!(
            refused["issues"][0]["code"],
            json!("not_your_layer"),
            "{refused}"
        );
        let own = moved(rect("two", 100), 0);
        let on_its_own = json!([create(own), create(on("two"))]);
        let (applied, _) = side.patch("beta", PATCHES[1], 1, on_its_own);
        assert_eq!(applied["outcome"], json!("applied"), "{applied}");
    }
    let mut side = open(&evidence, json!([]));
    side.shown(board(json!({"one": moved(rect("one", 0), 0)})));
    let (refused, _) = side.show("beta", json!({"mover": cue_list("one")}));
    assert_eq!(
        refused["issues"][0]["code"],
        json!("not_your_layer"),
        "{refused}"
    );
}

#[test]
fn a_tour_moves_nothing_in_the_apps_picture_or_under_a_click_before_it_plays() {
    let evidence = Store::new("1721-tour");
    let mut page = slides("marker", 0, moved(rect("marker", 0), 0));
    page["transport"] = json!({"span": "5s", "frame_rate": [60, 1]});
    let mut side = open(&evidence, json!([]));
    let still = picture_of(&side.shown(page.clone()), "marker");
    page["tour"] =
        json!({"idle_after": "0s", "loop": false, "keys": {"by": [[0.5, 50], [1, 100]]}});
    let toured = side.shown(page);
    assert_eq!(picture_of(&toured, "marker"), still);
    assert_eq!(side.clicks([20, 20]), json!(["marker"]));
}

#[test]
fn a_grid_is_in_its_writers_picture_alone_and_follows_what_the_game_writes() {
    let evidence = Store::new("1721-grid");
    let ansi = vec!["ink"; 16];
    let grid = json!({"id": "grid", "kind": "cells@1", "name": "Grid", "order": "a8",
        "at": {"pos": [60, 60, 0]}, "params": {
        "size": {"cols": 1, "rows": 1, "cell": [40, 40]},
        "font": {"family": "mono", "size": 30, "fallback": [], "ligatures": false},
        "palette": {"fg": "ink", "bg": "ground", "ansi": ansi, "truecolor": true},
        "grid": {"array": "game.presses", "size": [1, 1], "glyphs": ["o"], "roles": ["ink"]}}});
    let mut game = counts_presses(&evidence);
    game.as_object_mut()
        .expect("an object")
        .shift_remove("drivers");
    game["requires"] =
        json!({"modules": {"cells": "^1", "input": "^1", "logic": "^1", "marks2d": "^1"}});
    let mut side = open(&evidence, json!([]));
    let bare = picture_of(&side.shown(game.clone()), "marker");
    game["items"]["grid"] = grid;
    let first = picture_of(&side.shown(game), "marker");
    assert_ne!(first, bare, "the grid is in the picture");
    let create = json!([{"op": "create", "item": moved(rect("two", 0), 100)}]);
    let (_, both) = side.patch("beta", PATCHES[0], 2, create);
    let mut alone = open(&evidence, json!([]));
    let alone = alone.shown(board(json!({"two": moved(rect("two", 0), 100)})));
    assert_eq!(picture_of(&both, "grid"), first, "in its writer's picture");
    assert_eq!(
        picture_of(&both, "two"),
        picture_of(&alone, "two"),
        "and not in the other's"
    );
    let pressed = picture_of(&side.takes_input(press())["presented"], "grid");
    assert!(
        pressed.is_string() && pressed != first,
        "pressed: {pressed}"
    );
}

fn shows(item: &str) -> Value {
    json!({"seen": {"kind": "toggle", "class": "view", "label": "Show it", "role": "switch",
        "binds": [format!("items/{item}/visible")], "default": true}})
}

#[test]
fn a_switch_of_the_view_alone_sends_the_app_the_page_as_it_now_is() {
    let evidence = Store::new("1721-switch");
    let mut page = board(json!({"marker": rect("marker", 100), "other": rect("other", 0)}));
    page["controls"] = shows("marker");
    let mut side = open(&evidence, json!([]));
    side.shown(page);
    let reply = side.sets("seen", json!(false));
    assert_eq!(reply["appended"], json!([]), "{reply}");
    let without = open(&evidence, json!([])).shown(board(json!({"other": rect("other", 0)})));
    assert_eq!(
        picture_of(&reply["presented"], "other"),
        picture_of(&without, "other")
    );
    let moved = side.takes_input(json!({"type": "move", "pos": [300, 20], "mods": []}));
    assert_eq!(moved.get("presented"), None, "nothing switched: {moved}");
}

#[test]
fn a_switch_of_the_view_on_a_scene_sends_the_app_the_scene_as_it_now_is() {
    let evidence = Store::new("1721-switch-scene");
    let mut scene = common::lamp([320, 200]);
    scene["controls"] = shows("lamp");
    let mut side = open(&evidence, json!([]));
    side.shown(scene);
    let sent = side.sets("seen", json!(false))["presented"]["layers"][0]["scene"].take();
    let sent = common::kept(&evidence.0, sent.as_str().expect("a scene"));
    let sent: Value = serde_json::from_slice(&sent).expect("the scene");
    assert_eq!(sent["items"]["lamp"]["visible"], json!(false), "{sent}");
}

#[test]
fn text_that_an_input_moved_is_selected_where_the_page_now_draws_it() {
    let evidence = Store::new("1721-text-moved");
    let mut side = open(&evidence, json!([]));
    side.shown(slides("title", 1, title()));
    assert_eq!(side.quotes_across(14), json!("Hello there"), "as written");
    side.sets("by", json!(100));
    assert_eq!(side.quotes_across(114), json!("Hello there"), "once moved");
}

#[test]
fn a_writer_whose_cue_list_the_record_holds_on_anothers_card_still_edits_its_own() {
    let evidence = Store::new("1721-older");
    let mut side = open(&evidence, json!([]));
    let theirs = json!({"one": moved(rect("one", 0), 0), "three": moved(rect("three", 50), 0)});
    let (_, first) = side.show("alpha", theirs);
    let create = |item: Value| json!({"op": "create", "item": item});
    let own = json!([create(moved(rect("two", 100), 0)), create(cue_list("two"))]);
    let (_, second) = side.patch("beta", PATCHES[0], 1, own);
    let hash = second["hash"].as_str().expect("a hash");
    let mut document: Value =
        serde_json::from_slice(&common::kept(&evidence.0, hash)).expect("the document");
    document["items"]["mover"]["params"]["cues"][0]["targets"] = json!(["one"]);
    let mut older = recorded(&second);
    older["hash"] = json!(evidence.keep(&document));
    let mut side = open(&evidence, json!([recorded(&first), older]));
    let set = |id: &str, path: &str, value: Value| json!({"op": "set", "id": id, "path": format!("items/{id}/{path}"), "value": value});
    let renamed = ["two", "mover"].map(|id| set(id, "name", json!("Renamed")));
    let (applied, _) = side.patch("beta", PATCHES[1], 2, json!(renamed));
    assert_eq!(applied["outcome"], json!("applied"), "{applied}");
    let cues = cue_list("three")["params"]["cues"].take();
    let onto_another = json!([set("mover", "params/cues", cues)]);
    let (refused, _) = side.patch("beta", PATCHES[2], 3, onto_another);
    assert_eq!(
        refused["issues"][0]["code"],
        json!("not_your_layer"),
        "{refused}"
    );
}

#[test]
fn a_recipe_whose_cue_list_moves_another_writers_card_is_refused() {
    let evidence = Store::new("1721-recipe");
    let dir = evidence.0.join("pack");
    std::fs::create_dir_all(&dir).expect("the pack's folder");
    let go = json!({"id": "go", "targets": ["on"], "span": "1s", "set": {"at/pos": [60, 0, 0]}});
    let recipe = json!({"id": "mover.push", "version": "1.0", "title": "Push", "license": "Apache-2.0",
        "author": "deep-show's tests", "description": "Moves one card.",
        "inputs": {"on": {"type": "text", "default": "one", "about": "the card"}},
        "steps": {"story": {"op": "item", "kind": "cues@1", "params": {"cues": [go]}}},
        "outputs": {"parts": ["story"]}});
    let pack = json!({"name": "mover", "version": "1.0.0", "license": "Apache-2.0",
        "description": "A test's pack.",
        "requires": {"core": ">=0.0.0", "modules": {"marks2d": ">=0.0.0", "motion": ">=0.0.0"}},
        "recipes": {"mover.push@1": "push.json"}});
    for (name, text) in [("pack.json", pack), ("push.json", recipe)] {
        std::fs::write(dir.join(name), text.to_string()).expect("written");
    }
    let packs = json!([{"id": "acme/mover", "dir": dir}]);
    let mut side = open_with(&evidence, json!([]), packs);
    let mut page = board(json!({"one": moved(rect("one", 0), 0)}));
    page["packs"] = json!(["acme/mover@1.0.0"]);
    side.shown(page);
    let create = |item: Value| json!({"op": "create", "item": item});
    let push = |on: &str| create(mover("mover.push@1", json!({ "on": on })));
    let (refused, _) = side.patch("beta", PATCHES[0], 1, json!([push("one")]));
    let issue = &refused["issues"][0];
    assert_eq!(
        (&issue["code"], &issue["ids"]),
        (&json!("not_your_layer"), &json!(["mover"])),
        "{refused}"
    );
    let own = json!([create(moved(rect("two", 100), 0)), push("two")]);
    let (applied, _) = side.patch("beta", PATCHES[1], 1, own);
    assert_eq!(applied["outcome"], json!("applied"), "{applied}");
}

#[test]
fn an_issue_says_what_to_write_at_the_field_it_names() {
    let evidence = Store::new("1721-fixes");
    let mut side = open(&evidence, json!([]));
    let mut fix = |kind: &str, params: Value| {
        let item =
            json!({"id": "one", "kind": kind, "name": "one", "order": "a0", "params": params});
        let (reply, _) = side.show("alpha", json!({"one": item}));
        let issues = reply["issues"].as_array().cloned().unwrap_or_default();
        let said: Vec<String> = issues
            .iter()
            .map(|i| format!("{} {}: {}", i["severity"], i["code"], i["fix"]))
            .collect();
        said.join("; ")
    };
    let boxless = fix("rect@1", json!({"paint": {"fill": {"role": "ink"}}}));
    assert!(
        boxless.contains("`box` is [x, y, width, height]"),
        "{boxless}"
    );
    let unstored = fix(
        "image@1",
        json!({"box": [0, 0, 40, 40], "asset": "a".repeat(64), "alt": "A cart"}),
    );
    assert!(unstored.contains("deep_evidence"), "{unstored}");
    let stray = fix(
        "rect@1",
        json!({"box": [0, 0, 40, 40], "fill": {"role": "ink"}}),
    );
    assert!(
        stray.contains("warning") && stray.contains("Move `fill` into `paint`"),
        "{stray}"
    );
}

#[test]
fn a_kind_whose_schema_names_no_fields_answers_a_field_read_with_an_example() {
    let evidence = Store::new("1721-fields");
    let mut side = open(&evidence, json!([]));
    let (reply, _) = side.call(json!({"call": "deep_kinds", "op": "field", "path": "rect@1"}));
    assert!(reply["example"]["box"].is_array(), "{reply}");
}

#[test]
fn a_column_given_another_array_shows_that_arrays_rows_at_once() {
    let evidence = Store::new("1721-column");
    let page = |array: &str| {
        let mut page = counts_presses(&evidence);
        page["items"]["unit"] = json!({"id": "unit", "kind": "marks@1", "name": "Unit",
            "order": "a5", "at": {"pos": [60, 60, 0]}, "params": {"mark": "point",
                "grid": {"shape": "square", "cell": [40, 40], "size": [1, 1]},
                "encode": {"x": 30, "y": 30, "size": 20},
                "alive": {"array": array, "as": "bool"}}});
        page
    };
    let mut at_once = open(&evidence, json!([]));
    let sent = at_once.shown(page("game.steps"));
    let mut side = open(&evidence, json!([]));
    let before = side.shown(page("game.presses"));
    assert_ne!(picture_of(&before, "unit"), picture_of(&sent, "unit"));
    let steps = json!({"array": "game.steps", "as": "bool"});
    let set =
        json!([{"op": "set", "id": "unit", "path": "items/unit/params/alive", "value": steps}]);
    let (_, patched) = side.patch("alpha", PATCHES[0], 1, set);
    assert_eq!(picture_of(&patched, "unit"), picture_of(&sent, "unit"));
    assert_eq!(side.view(), at_once.view());
}
