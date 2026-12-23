use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const SUB_P: &str = "01JB0687P0000000000000000A";
const NO_GLYPH: &str = "01JB0687P0000000000000000B";
const COUNTER: &[u8] = include_bytes!("../gallery/logic-counter.wasm");

fn sha_of(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn put(root: &Path, bytes: &[u8]) -> String {
    let sha = sha_of(bytes);
    let dir = root.join(&sha[..2]);
    std::fs::create_dir_all(&dir).expect("the store's folder");
    std::fs::write(dir.join(&sha[2..]), bytes).expect("the file is kept");
    sha
}

fn card(text: &str) -> Value {
    let item = |id: &str, kind: &str, order: &str, params: Value| json!({"id": id, "name": id, "kind": kind, "order": order, "params": params});
    json!({
        "format": 1, "profile": "scene", "title": "Card", "description": "A card with a printed face.",
        "size": [160, 120], "camera": "cam", "requires": {"modules": {"scene3d": "^1", "marks2d": "^1"}},
        "items": {
            "cam": item("cam", "camera@1", "a0", json!({"projection": "perspective", "position": [0, 3, 0.01], "target": [0, 0, 0], "fov": 30})),
            "card": item("card", "mark.box@1", "a1", json!({"size": [1.2, 0.1, 0.9], "paint": {"fill": {"role": "ground"}}})),
            "art": item("art", "inset@1", "a2", json!({"face": "card#top", "size": [1.2, 0.9], "px_per_unit": 100,
                "content": {"t": {"kind": "text@1", "order": "a0", "at": {"pos": [20, 5, 0]},
                    "params": {"font": "serif", "size": 60, "box": {"w": 110, "h": 80}, "text": text, "paint": {"fill": {"role": "ink"}}}}}})),
        },
    })
}

fn clean_look() -> Value {
    serde_json::from_str(include_str!("../../deep-canvas-marks/looks/clean.json"))
        .expect("the shipped look reads")
}

fn card_whose_art_a_key_opens() -> Value {
    let mut document = card("Hi");
    document["items"]["art"]["visible"] = json!(false);
    document["requires"]["modules"]["input"] = json!("^1");
    document["controls"] = json!({"open": {"kind": "toggle", "class": "view", "label": "Open", "role": "button",
                                           "default": false, "binds": ["items/art/visible"]}});
    document
}

fn card_with_a_title() -> Value {
    let mut document = card("Hi");
    document["items"]["art"] = json!({"id": "art", "name": "art", "kind": "text@1", "order": "a2",
        "params": {"font": "serif", "size": 40, "at": [10, 10], "text": "Hi", "paint": {"fill": {"role": "ink"}}}});
    document
}

fn card_turned_by_hand_with_a_ball_for_each_axis() -> Value {
    let mut document = card("Hi");
    (document["items"].as_object_mut().expect("items")).remove("art");
    document["items"]["cam"]["params"]["user"] = json!({"turn": 0.25});
    document
}

fn card_under_a_sun() -> Value {
    let mut document = card("Hi");
    document["items"]["sun"] = json!({"id": "sun", "name": "sun", "kind": "light.sun@1", "order": "a3",
        "params": {"illuminance": 3}, "at": {"rot": [-60, 20, 0]}});
    document
}

fn in_the_look(look: &Value, mut document: Value, root: &Path) -> Value {
    if !look.is_null() {
        let sha = put(root, look.to_string().as_bytes());
        document["look"] = json!({"asset": "clean@1"});
        document["assets"]["clean"] = json!({"sha256": sha, "license": "Apache-2.0"});
    }
    document
}

fn folder(name: &str) -> PathBuf {
    std::env::temp_dir().join(format!("deep-show-{name}-{}", std::process::id()))
}

fn answer(command: &str, root: &Path, more: &Value) -> Value {
    let mut scenario = json!({
        "evidence": root,
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 800, 600]}, "side": {"rect": [0, 0, 800, 600]}},
        "docs": {SUB_P: {"panel": "main"}, NO_GLYPH: {"panel": "side"}},
    });
    let fields = scenario.as_object_mut().expect("a scenario");
    fields.extend(more.as_object().expect("its fields").clone());
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-show"))
        .arg(command)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-show starts");
    writeln!(child.stdin.take().expect("stdin"), "{scenario}").expect("written");
    let out = child.wait_with_output().expect("deep-show exits");
    serde_json::from_slice(&out.stdout).expect("one JSON line")
}

fn replies(name: &str, shows: &[(&str, &Value, Value)], calls: &[Value]) -> Vec<Value> {
    let root = folder(name);
    put(&root, COUNTER);
    let show = |(doc, look, document): &(&str, &Value, Value)| {
        json!({"call": "deep_show", "session": "sess-alpha", "doc": doc, "include": ["issues", "pixels"],
               "document": in_the_look(look, document.clone(), &root)})
    };
    let calls: Vec<Value> = shows.iter().map(show).chain(calls.to_vec()).collect();
    let answer = answer("run", &root, &json!({"calls": calls}));
    let _ = std::fs::remove_dir_all(&root);
    let replies = answer["replies"].as_array().cloned();
    replies.unwrap_or_else(|| panic!("the replies, not {answer}"))
}

fn frames_of(name: &str, shows: &[(&str, &Value, &str)]) -> Vec<String> {
    let cards = shows
        .iter()
        .map(|(doc, look, text)| (*doc, *look, card(text)));
    pictures_of(name, &cards.collect::<Vec<_>>())
}

fn pictures_of(name: &str, shows: &[(&str, &Value, Value)]) -> Vec<String> {
    let replies = replies(name, shows, &[json!({"call": "view", "panel": "main"})]);
    let frame = |reply: &Value| {
        let drawn = [&reply["snapshots"][0], &reply["snapshot"]];
        let sha = drawn.iter().find_map(|s| s["sha256"].as_str());
        sha.map(str::to_string)
    };
    replies.iter().filter_map(frame).collect()
}

#[test]
fn an_inset_sets_a_glyph_its_face_lacks_in_the_look_s_fallback_font() {
    let mut look = clean_look();
    look["fonts"]["serif"] = json!({"family": "Source Serif 4", "file": "SourceSerif4-Regular.ttf",
                                    "license": "OFL-1.1", "embed": true, "single_line": false});
    look["fallback"] = json!(["body", "cjk", "arabic", "emoji"]);
    let shows = [(SUB_P, &look, "\u{209a}"), (NO_GLYPH, &look, "\u{e000}")];
    let frames = frames_of("inset-fallback", &shows);
    assert_ne!(
        frames[0], frames[1],
        "the subscript p draws, not a missing glyph's box"
    );
}

fn day_and_night() -> [Value; 2] {
    let day = clean_look();
    let mut night = day.clone();
    night["palette"]["deep"] = json!("#203080");
    night["roles"]["ink"] = json!("deep");
    [day, night]
}

#[test]
fn a_screen_takes_the_colors_of_the_look_its_document_is_given_next() {
    let [day, night] = day_and_night();
    let shows = [(SUB_P, &day, "Hi"), (SUB_P, &night, "Hi")];
    let both = frames_of("inset-next", &shows);
    let alone = frames_of("inset-night", &shows[1..]);
    assert_ne!(both[0], both[1]);
    assert_eq!(both[1..], alone);
}

#[test]
fn a_screen_of_a_document_that_names_no_look_takes_the_letters_of_the_look_shown_next() {
    let plain = clean_look();
    let mut typed = plain.clone();
    typed["fonts"]["serif"] = typed["fonts"]["mono"].clone();
    let show = |doc, look| (doc, look, card_under_a_sun());
    let names_none = || show(SUB_P, &Value::Null);
    let shows = [show(NO_GLYPH, &plain), names_none(), show(NO_GLYPH, &typed)];
    let next = pictures_of("inset-plain-typed", &shows);
    let typed_only = [show(NO_GLYPH, &typed), names_none()];
    let alone = pictures_of("inset-typed", &typed_only);
    assert_ne!(next[1], next[3]);
    assert_eq!(next[3], alone[2]);
}

fn line_of_words() -> Value {
    json!({
        "format": 1, "profile": "board", "title": "Words", "description": "A line of words.", "size": [800, 600],
        "items": {"words": {"id": "words", "name": "words", "kind": "text@1", "order": "a0", "params": {
            "font": "serif", "size": 40, "at": [40, 60], "text": "Many small words in a row here", "paint": {"fill": {"role": "ink"}}}}},
    })
}

fn match_with_a_players_name() -> Value {
    let program = sha_of(COUNTER);
    let item = |id: &str, kind: &str, order: &str, params: Value| json!({"id": id, "name": id, "kind": kind, "order": order, "params": params});
    let name = json!({"text": {"entry": "name", "player": 1, "widest": "WWWWWW"}, "size": 16, "at": [16, 40],
                      "box": {"w": 158, "h": 24}, "max_lines": 1, "overflow": "ellipsis"});
    json!({
        "format": 1, "profile": "figure", "title": "Match", "description": "A match that shows a player's name.",
        "size": [480, 240], "seed": 7, "camera": "cam", "transport": {"span": "10s", "frame_rate": [60, 1]},
        "requires": {"modules": {"input": "^1", "logic": "^1", "net": "^1"}},
        "assets": {"counter": {"sha256": program, "license": "Apache-2.0"}},
        "controls": {"name": {"kind": "text", "class": "document", "label": "Name", "role": "textbox", "default": "Player",
                              "text": {"max_bytes": 16, "lines": "one"}}},
        "items": {
            "cam": item("cam", "camera@1", "a0", json!({"projection": "orthographic", "target": [240, 120, 0], "view_width": 480})),
            "name": item("name", "text@1", "a1", name),
            "match": item("match", "net@1", "a2", json!({"relay": "https://relay.test/names", "players": 2, "step_rate": 60, "delay": 2, "window": 0})),
            "steps": item("steps", "logic@1", "a3", json!({"program": program, "step_rate": 60,
                                                           "writes": {"steps": {"type": "i32"}, "presses": {"type": "i32"}}})),
        },
    })
}

#[test]
fn a_document_beside_one_in_another_look_keeps_its_own() {
    let [day, night] = day_and_night();
    let mut typed = day.clone();
    typed["fonts"]["serif"] = typed["fonts"]["mono"].clone();
    let input = |event: Value| json!({"call": "input", "panel": "main", "event": event});
    let key = |key: &str, mods: &[&str]| input(json!({"type": "key", "key": key, "mods": mods}));
    let view = json!({"call": "view", "panel": "main"});
    let copy = vec![
        input(json!({"type": "down", "pos": [45, 45], "mods": ["alt"]})),
        input(json!({"type": "move", "pos": [300, 45]})),
        input(json!({"type": "up", "pos": [300, 45]})),
        key("c", &["cmd"]),
        json!({"call": "clipboard"}),
    ];
    let play = json!({"call": "match", "doc": SUB_P, "steps": 4, "plays": {}, "render_back": [{"player": 1, "t": 0.03}]});
    let picture = "/snapshot/sha256";
    let rows = [
        (
            "a screen a key opens",
            card_whose_art_a_key_opens(),
            &night,
            vec![key("Tab", &[]), key("Enter", &[]), view.clone()],
            picture,
        ),
        (
            "a title",
            card_with_a_title(),
            &night,
            vec![view.clone()],
            picture,
        ),
        (
            "the axes' balls",
            card_turned_by_hand_with_a_ball_for_each_axis(),
            &night,
            vec![view],
            picture,
        ),
        (
            "the letters a drag copies",
            line_of_words(),
            &typed,
            copy,
            "/clipboard/text",
        ),
        (
            "a player's copy of a match",
            match_with_a_players_name(),
            &night,
            vec![play],
            "/renders/0/sha256",
        ),
    ];
    let mut wrong = Vec::new();
    for (what, document, other, calls, seen) in rows {
        let last = |shows: &[(&str, &Value, Value)]| {
            let replies = replies("beside", shows, &calls);
            let reply = replies.last().expect("a reply");
            (reply.pointer(seen).cloned()).unwrap_or_else(|| panic!("{what}: {seen} in {reply}"))
        };
        let own = last(&[(SUB_P, &day, document.clone())]);
        let others = last(&[(SUB_P, other, document.clone())]);
        let beside = last(&[
            (SUB_P, &day, document.clone()),
            (NO_GLYPH, other, document.clone()),
        ]);
        if own == others || beside != own {
            wrong.push(what);
        }
    }
    assert!(wrong.is_empty(), "{wrong:?}");
}

#[cfg(target_os = "macos")]
#[test]
fn a_window_draws_each_document_in_its_own_look() {
    let root = folder("window");
    let out = root.join("window.png");
    let board_of_two_writers = |look: &Value| {
        let layer =
            |writer: &str, order: &str| json!({"writer": writer, "title": writer, "order": order});
        let block = |id: &str, layer: &str, side: f64| {
            json!({"id": id, "name": id, "kind": "rect@1", "layer": layer, "order": "a0",
                   "params": {"box": [0, 0, side, side], "paint": {"fill": {"role": "ink"}}}})
        };
        let board = json!({
            "format": 1, "profile": "board", "title": "Board", "description": "A board two writers draw.", "size": [400, 300],
            "layers": {"yours": layer("you:you", "a0"), "alphas": layer("agent:thread-alpha", "a1")},
            "items": {"page": block("page", "yours", 300.0), "note": block("note", "alphas", 20.0)},
        });
        in_the_look(look, board, &root)
    };
    let [day, night] = day_and_night().map(|look| board_of_two_writers(&look));
    let window = json!({
        "window": [800, 300], "calls": [], "out": out,
        "panels": {"main": {"rect": [0, 0, 400, 300]}, "side": {"rect": [400, 0, 400, 300]}},
        "docs": {SUB_P: {"panel": "main", "document": day}, NO_GLYPH: {"panel": "side", "document": night}},
    });
    let answer = answer("screen", &root, &window);
    let picture = image::open(&out).unwrap_or_else(|e| panic!("{e}: {answer}"));
    let _ = std::fs::remove_dir_all(&root);
    let colors = [150, 550].map(|x| picture.to_rgb8().get_pixel(x, 150).0);
    assert_eq!(colors, [[0x1b, 0x1d, 0x22], [0x20, 0x30, 0x80]]);
}
