mod common;

use common::{Side, Store};
use serde_json::{json, Value};

const DOC: &str = "01JB3943000000000000000001";

struct Pages {
    side: Side,
    store: Store,
    before: Value,
}

impl Pages {
    fn open(name: &str) -> Pages {
        let store = Store::new(name);
        let session = json!({"thread": "thread-a", "name": "a", "process": {"pid": 0, "start": 0}});
        let side = Side::open(json!({"evidence": store.0, "record": {}, "packs": [],
            "sessions": {"a": session}, "panels": {"main": {"rect": [0, 0, 320, 200]}},
            "docs": {DOC: {"panel": "main"}}}));
        Pages {
            side,
            store,
            before: json!({}),
        }
    }

    fn call(&mut self, call: Value) -> Value {
        self.side.line(json!({"call": call}))
    }

    fn shown(&mut self, document: &Value) -> Value {
        let before = std::mem::replace(&mut self.before, document.clone());
        let held = ["items", "channels", "markers", "collections"]
            .map(|section| before[section].as_object());
        let held = held
            .into_iter()
            .flatten()
            .flat_map(|entries| entries.keys());
        let removes: Vec<&String> = held.collect();
        let answer = self.call(json!({"call": "deep_show", "session": "a", "doc": DOC,
            "document": document, "removes": removes}));
        assert_eq!(
            answer["reply"]["outcome"], "presented",
            "{}",
            answer["reply"]
        );
        answer["presented"].clone()
    }

    fn at_a_second(&mut self, document: &Value) -> [Value; 2] {
        let rev = self.shown(document)["rev"].take();
        let evaluated = json!({"call": "eval", "doc": DOC, "t": 705_600_000, "pixels": true, "size": [320, 200]});
        let back = json!({"call": "render_back", "session": "a", "doc": DOC, "t": "1s", "rev": rev, "size": [320, 200]});
        [evaluated, back].map(|call| self.pictured(call))
    }

    fn pictured(&mut self, call: Value) -> Value {
        let answer = self.call(call);
        let picture = answer.pointer("/reply/snapshots/0/sha256");
        picture
            .unwrap_or_else(|| panic!("no picture: {answer}"))
            .clone()
    }

    fn held_still(&mut self, document: &Value) -> Value {
        self.shown(document);
        let view = json!({"reduced_motion": true});
        self.pictured(
            json!({"call": "eval", "doc": DOC, "t": 705_600_000, "view": view,
            "pixels": true, "size": [320, 200]}),
        )
    }

    fn in_the_app(&mut self, document: &Value) -> Value {
        let picture = self.shown(document)["layers"][0]["picture"].take();
        assert!(picture.is_string(), "the app is sent a picture");
        picture
    }

    fn input(&mut self, event: Value) -> Value {
        self.call(json!({"call": "input", "panel": "main", "event": event, "hid": true}))["reply"]
            .take()
    }

    fn clicked(&mut self, at: [f64; 2], frame: Option<i64>) -> Value {
        let mut pressed = |kind: &str| {
            let mut event = json!({"type": kind, "pos": at, "mods": []});
            if let Some(t) = frame {
                event["t"] = json!(t);
            }
            self.input(event)
        };
        pressed("down");
        pressed("up")
    }

    fn picks(&mut self, document: &Value, at: [f64; 2], frame: Option<i64>) -> Value {
        self.shown(document);
        self.clicked(at, frame)["state"]["selection"].take()
    }

    fn asked(&mut self, at: [u32; 2]) -> Vec<String> {
        self.call(json!({"call": "ask", "panel": "main", "session": "a",
            "words": "What is this?", "pointer": at}));
        let asked = self.call(json!({"call": "messages", "session": "a"}));
        let newest = asked["reply"]["messages"].as_array().and_then(|m| m.last());
        let handles = newest.expect("a question")["attachment"]["handles"].as_array();
        let handles = handles.into_iter().flatten().filter_map(Value::as_str);
        let named = handles.filter_map(|handle| Some(handle.split_once('#')?.1.to_string()));
        named.collect()
    }

    fn draws(&mut self, document: &Value, at_the_start: &Value, at_a_second: &Value) {
        let of = document["title"].clone();
        let drawn = self.at_a_second(document);
        assert_eq!(drawn, self.at_a_second(at_a_second), "{of} at a second");
        let sent = self.in_the_app(document);
        assert_eq!(sent, self.in_the_app(at_the_start), "{of} in the app");
    }
}

fn page(title: &str, items: Vec<Value>) -> Value {
    let named = items.into_iter().enumerate().map(|(k, mut item)| {
        let id = item["id"].as_str().expect("an ID").to_string();
        item["name"] = json!(id);
        item["order"] = json!(format!("a{k:02}"));
        (id, item)
    });
    let items: serde_json::Map<String, Value> = named.collect();
    json!({"format": 1, "profile": "figure", "title": title, "description": "A page.", "size": [320, 200],
        "transport": {"span": "4s", "frame_rate": [60, 1]}, "items": items})
}

fn group(id: &str, params: Value) -> Value {
    json!({"id": id, "kind": "group@1", "params": params})
}

fn card(id: &str, at: [f64; 2]) -> Value {
    json!({"id": id, "kind": "rect@1", "at": {"pos": [at[0], at[1], 0]},
        "params": {"box": [0, 0, 40, 30], "paint": {"fill": {"role": "ink"}}}})
}

fn dot(id: &str, at: [f64; 2]) -> Value {
    json!({"id": id, "kind": "circle@1", "at": {"pos": [at[0], at[1], 0]},
        "params": {"center": [0, 0], "r": 8, "paint": {"fill": {"role": "accent"}}}})
}

fn solid(id: &str, x: f64) -> Value {
    json!({"id": id, "kind": "mark.box@1", "at": {"pos": [x, 0, 0]}, "params": {"size": [1, 1, 1]}})
}

fn scene(items: Vec<Value>) -> Value {
    let camera = json!({"id": "cam", "kind": "camera@1", "params": {"projection": "orthographic",
        "target": [0, 0, 0], "orbit": {"azimuth": 0, "elevation": 0, "distance": 10}, "view_width": 8}});
    let mut scene = page("Solids", [vec![camera], items].concat());
    scene["camera"] = json!("cam");
    scene["requires"] = json!({"modules": {"scene3d": "^1", "motion": "^1"}});
    scene
}

fn with_a_switch(mut document: Value, shows: &str) -> Value {
    let options = ["none", "a", "b"].map(|id| json!({"id": id, "label": id}));
    document["items"][shows]["visible"] = json!(false);
    document["controls"] = json!({
        "more": {"kind": "toggle", "class": "document", "role": "switch", "label": "More",
            "binds": [format!("items/{shows}/visible")], "default": false},
        "pick": {"kind": "select", "class": "document", "role": "radiogroup", "label": "Pick",
            "options": options, "default": "none", "targets": {"a": "one", "b": "two"}}});
    document
}

fn flagged(id: &str, value: bool) -> Value {
    json!({"target": format!("items/{id}/visible"), "type": "bool",
        "keys": {"a": {"t": "0s", "value": value, "interp": "hold"}}})
}

fn two_buttons() -> Value {
    let held = under("g", card("one", [40.0, 40.0]));
    page(
        "Buttons",
        vec![group("g", json!({})), held, card("two", [200.0, 40.0])],
    )
}

fn under(parent: &str, mut item: Value) -> Value {
    item["parent"] = json!(parent);
    item
}

fn sliding(mut document: Value, path: &str, [from, to]: [f64; 2]) -> Value {
    let keys = json!({"a": {"t": "0s", "value": from}, "b": {"t": "2s", "value": to}});
    document["channels"] = json!({"slide": {"target": path, "type": "f32", "keys": keys}});
    document
}

#[test]
fn a_group_that_turns_by_keys_or_by_markers_shows_one_child_in_every_picture() {
    let mut pages = Pages::open("other_times_turns");
    let two = |flip: Value, shown: &[&str]| {
        let children = [card("one", [40.0, 80.0]), dot("two", [220.0, 95.0])];
        let children = children.into_iter().map(|child| under("g", child));
        let shown = children.filter(|c| shown.iter().any(|id| c["id"] == *id));
        page(
            "Two cards",
            [group("g", flip)].into_iter().chain(shown).collect(),
        )
    };
    let both = ["one", "two"];
    let keyed =
        json!({"flip": {"keys": [{"t": "0s", "show": "one"}, {"t": "0.5s", "show": "two"}]}});
    let listed =
        json!({"flip": {"from": {"list": "markers.cue"}, "map": {"a": "one", "b": "two"}}});
    let named =
        json!({"flip": {"keys": [{"t": 0, "show": "one"}, {"t": "@m1+0.5s", "show": "two"}]}});
    let marked = |flip: Value| {
        let mut marked = two(flip, &both);
        marked["markers"] = json!({"m1": {"t": "0s", "kind": "cue", "payload": {"value": "a"}},
            "m2": {"t": "@m1+0.5s", "kind": "cue", "payload": {"value": "b"}}});
        marked
    };
    for turning in [two(keyed, &both), marked(named), marked(listed)] {
        pages.draws(
            &turning,
            &two(json!({}), &["one"]),
            &two(json!({}), &["two"]),
        );
    }
}

fn faded(places: [f64; 4]) -> Vec<Value> {
    let copies = places.into_iter().zip([0.125, 0.25, 0.5, 1.0]).enumerate();
    let copies = copies.flat_map(|(k, (x, opacity))| {
        let id = format!("g{k}");
        let faded = group(&id, json!({"opacity": opacity, "isolate": true}));
        [faded, under(&id, dot(&format!("dot{k}"), [x, 100.0]))]
    });
    copies.collect()
}

#[test]
fn an_echo_draws_its_earlier_copies_beside_its_group_in_every_picture() {
    let mut pages = Pages::open("other_times_echo");
    let mut floor = card("floor", [0.0, 60.0]);
    floor["at"]["scale"] = json!([8, 3, 1]);
    floor["params"]["paint"]["fill"]["role"] = json!("raised");
    let lid = card("lid", [84.0, 92.0]);
    let between = |items: Vec<Value>| {
        let items = [vec![floor.clone()], items, vec![lid.clone()]];
        page("An echo", items.concat())
    };
    let copies = |places: [f64; 4]| between(faded(places));
    for (newest, lag) in [("top", json!("0.2s")), ("bottom", json!(141_120_000))] {
        let echo = json!({"copies": 3, "lag": lag, "decay": 0.5, "newest": newest});
        let echo = group("g", json!({"echo": echo}));
        let moving = between(vec![echo, under("g", dot("dot", [20.0, 100.0]))]);
        let moving = sliding(moving, "items/dot/at/pos/0", [20.0, 260.0]);
        pages.draws(
            &moving,
            &copies([20.0; 4]),
            &copies([68.0, 92.0, 116.0, 140.0]),
        );
        let alone = between(vec![dot("dot", [20.0, 100.0])]);
        let still = [&moving, &alone].map(|document| pages.held_still(document));
        assert_eq!(still[0], still[1], "no copy under reduced motion");
    }
}

#[test]
fn a_trail_ends_at_the_dot_it_follows_in_every_picture() {
    let mut pages = Pages::open("other_times_trail");
    let trail = json!({"id": "trail", "kind": "path@1", "params": {"d": "M 0 0",
        "trail": {"of": "dot", "span": 0.5, "segments": 8, "width": 8, "taper": 0, "fade": 0},
        "paint": {"stroke": {"role": "ink", "width": 3}}}});
    let following = |mut items: Vec<Value>| {
        items.push(dot("dot", [20.0, 100.0]));
        sliding(page("A trail", items), "items/dot/at/pos/0", [20.0, 260.0])
    };
    let plain = pages.at_a_second(&following(vec![trail.clone()]));
    for picture in &plain {
        let picture = common::picture(&pages.store.0, picture.as_str().unwrap()).to_rgba8();
        let inked = |x: u32| picture.get_pixel(x, 100) != picture.get_pixel(0, 0);
        let row = [70, 90, 110, 128, 160].map(inked);
        assert_eq!(
            row,
            [false, true, true, true, false],
            "the trail lies behind the dot"
        );
    }
    let mut moved = group("holder", json!({}));
    moved["at"] = json!({"pos": [30, 20, 0], "rot": [0, 0, 90], "scale": [2, 2, 2]});
    let mut set_off = trail;
    set_off["at"] = json!({"pos": [10, 5, 0]});
    let held = following(vec![moved, under("holder", set_off)]);
    assert_eq!(pages.at_a_second(&held), plain, "a trail in a moved group");
}

#[test]
fn a_trail_that_has_not_begun_or_has_no_size_draws_nothing_and_stops_no_picture() {
    let mut pages = Pages::open("other_times_not_begun");
    let since = json!({"since": {"on": {"list": "markers.cue"}}});
    let trail = json!({"id": "trail", "kind": "path@1", "params": {"d": "M 0 0",
        "trail": {"of": "dot", "span": 2, "segments": 8, "width": 8, "window": since},
        "paint": {"stroke": {"role": "ink", "width": 3}}}});
    let moving = |items: Vec<Value>| {
        let mut moving = sliding(
            page("Not begun", items),
            "items/dot/at/pos/0",
            [20.0, 260.0],
        );
        moving["markers"] = json!({"m": {"t": "3s", "kind": "cue", "payload": {"v": 1}}});
        moving
    };
    let dot = dot("dot", [20.0, 100.0]);
    let alone = moving(vec![dot.clone()]);
    let mut shrunk = trail.clone();
    let trailing = shrunk["params"]["trail"].as_object_mut().unwrap();
    trailing.remove("window");
    shrunk["at"] = json!({"scale": [0, 0, 1]});
    for unseen in [trail, shrunk] {
        pages.draws(&moving(vec![unseen, dot.clone()]), &alone, &alone);
    }
}

fn band(more: Value) -> Value {
    let mut parallax = json!({"rate": [1, 1]});
    parallax
        .as_object_mut()
        .unwrap()
        .extend(more.as_object().unwrap().clone());
    group("band", json!({"parallax": parallax}))
}

fn drifting() -> Vec<Value> {
    let drifting = json!({"drift": [40, 0], "repeat": [160, 160], "repeat_count": 3});
    vec![band(drifting), under("band", card("one", [20.0, 20.0]))]
}

fn cards(x: f64) -> Vec<Value> {
    let places = [[x, 20.0], [x + 160.0, 20.0], [x, 180.0], [x + 160.0, 180.0]];
    let cards = places.iter().enumerate();
    let cards = cards.map(|(k, at)| card(&format!("card{k}"), *at));
    cards.collect()
}

#[test]
fn a_band_drifts_and_repeats_in_every_picture() {
    let mut pages = Pages::open("other_times_band");
    for beside in [None, Some(dot("dot", [150.0, 100.0]))] {
        let with = |mut items: Vec<Value>| {
            items.extend(beside.clone());
            page("A band", items)
        };
        pages.draws(&with(drifting()), &with(cards(20.0)), &with(cards(60.0)));
    }
}

#[test]
fn a_page_to_play_rests_though_a_band_drifts_on_and_a_trail_grows() {
    let root = common::root("other-times-at-rest");
    let since = json!({"since": {"on": {"list": "markers.cue"}}});
    let trail = json!({"id": "trail", "kind": "path@1", "params": {"d": "M 0 0",
        "trail": {"of": "dot", "segments": 8, "width": 8, "window": since},
        "paint": {"stroke": {"role": "ink", "width": 3}}}});
    let still = |behind: Vec<Value>| {
        let items = [behind, vec![trail.clone(), dot("dot", [20.0, 100.0])]].concat();
        let mut played = sliding(page("At rest", items), "items/dot/at/pos/0", [20.0, 260.0]);
        played["markers"] = json!({"m": {"t": "0s", "kind": "cue", "payload": {"v": 1}}});
        let mut run = common::deep_show("run");
        let to_play = json!({"video": {"codec": "page"}});
        let stills = common::exported_frames(run.env("HOME", &root), &root, DOC, played, to_play);
        let still = image::open(&stills[0]).expect("a PNG").to_rgba8();
        std::fs::remove_dir_all(root.join("frames")).expect("the page");
        still
    };
    let (moved, by_hand) = (still(drifting()), still(cards(100.0)));
    let _ = std::fs::remove_dir_all(&root);
    assert!(moved == by_hand, "the band is as far as when the dot stops");
}

#[test]
fn a_band_follows_a_camera_that_a_channel_moves() {
    let mut pages = Pages::open("other_times_camera");
    let camera = json!({"id": "cam", "kind": "camera@1",
        "params": {"projection": "orthographic", "target": [160, 100, 0], "view_width": 320}});
    let seen = |more: Vec<Value>| {
        let items = std::iter::once(camera.clone()).chain(more).collect();
        let mut seen = page("A panned band", items);
        seen["camera"] = json!("cam");
        sliding(seen, "items/cam/params/target/0", [160.0, 260.0])
    };
    let follows = band(json!({"rate": [0.5, 1]}));
    pages.draws(
        &seen(vec![follows, under("band", card("one", [20.0, 20.0]))]),
        &seen(vec![card("one", [100.0, 20.0])]),
        &seen(vec![card("one", [125.0, 20.0])]),
    );
}

#[test]
fn a_repeated_band_repeats_its_groups_text_and_drawings_whole() {
    let mut pages = Pages::open("other_times_whole");
    let svg = r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20"><path fill="#cc0000" d="M0 0H20V20H0Z"/><path fill="#000000" d="M20 0H40V20H20Z"/></svg>"##;
    let src = common::put(&pages.store.0, svg.as_bytes());
    let content = |nth: &str, x: f64| {
        let holder = format!("holder{nth}");
        let mut held = group(&holder, json!({}));
        held["at"] = json!({"pos": [x + 10.0, 10, 0]});
        let word = json!({"id": format!("word{nth}"), "kind": "text@1", "at": {"pos": [x + 20.0, 60, 0]},
            "params": {"text": "Hill", "size": 18, "box": {"w": 80, "h": 24}}});
        let drawing = json!({"id": format!("drawing{nth}"), "kind": "vector@1", "at": {"pos": [x + 20.0, 110, 0]},
            "params": {"src": src, "size": [40, 20], "alt": "Two halves", "colors": {"#cc0000": "accent", "#000000": "ink"}}});
        let card = under(&holder, card(&format!("card{nth}"), [5.0, 5.0]));
        (vec![held, word, drawing], card)
    };
    let (inside, card) = content("", 0.0);
    let inside = inside.into_iter().map(|item| under("band", item));
    let repeats = band(json!({"repeat": [160, 0], "repeat_count": 3}));
    let repeated: Vec<Value> = std::iter::once(repeats)
        .chain(inside)
        .chain([card])
        .collect();
    let twice = [content("0", 0.0), content("1", 160.0)];
    let twice = twice
        .into_iter()
        .flat_map(|(items, card)| items.into_iter().chain([card]));
    let whole = |items: Vec<Value>| {
        let mut whole = page("Repeated whole", items);
        whole["requires"] = json!({"modules": {"vector": "^1"}});
        whole
    };
    let twice = whole(twice.collect());
    pages.draws(&whole(repeated), &twice, &twice);
}

#[test]
fn a_chart_shows_the_cues_that_have_landed_in_every_picture() {
    let mut pages = Pages::open("other_times_rows");
    let scale = json!({"id": "xs", "kind": "scale@1",
        "params": {"type": "linear", "domain": [0, 2_822_400_000_i64], "range": [20, 300], "nice": false}});
    let charted = |rows: Value| {
        let mut chart = json!({"id": "chart", "kind": "marks@1", "params": {"mark": "point",
            "encode": {"x": {"column": "x", "scale": "xs"}, "y": {"column": "y"}, "size": 16},
            "paint": {"fill": {"role": "accent"}}}});
        let params = chart["params"].as_object_mut().unwrap();
        params.extend(rows.as_object().unwrap().clone());
        let mut charted = page("Landings", vec![scale.clone(), chart]);
        let cue = |t: &str, y: u32| json!({"t": t, "kind": "cue", "payload": {"at": y}});
        charted["markers"] =
            json!({"m1": cue("0s", 60), "m2": cue("0.5s", 120), "m3": cue("3s", 90)});
        charted
    };
    let landed = |columns: [&[f64]; 2]| {
        let [x, y] = columns.map(deep_canvas::columns::f64_column);
        let keys: Vec<String> = (0..columns[0].len()).map(|k| k.to_string()).collect();
        charted(
            json!({"n": keys.len(), "key": "key", "columns": {"x": x, "y": y,
            "key": {"dtype": "str", "len": keys.len(), "data": keys}}}),
        )
    };
    let listed =
        json!({"rows": {"from": {"list": "markers.cue"}, "columns": {"x": "flick", "y": "at"}}});
    pages.draws(
        &charted(listed),
        &landed([&[0.0], &[60.0]]),
        &landed([&[0.0, 352_800_000.0], &[60.0, 120.0]]),
    );
}

#[test]
fn what_a_hidden_or_turned_away_group_holds_is_in_no_picture() {
    let mut pages = Pages::open("other_times_hidden");
    let row = json!({"layout": "row", "gap": 4, "box": [0, 0, 100, 40]});
    let row = json!({"id": "two", "kind": "frame@1", "at": {"pos": [150, 40, 0]}, "params": row});
    let echo = json!({"echo": {"copies": 1, "lag": "0.5s", "decay": 0.5}});
    let repeats = json!({"rate": [1, 1], "repeat": [60, 0], "repeat_count": 2});
    let one = vec![
        group("one", json!({})),
        under("one", group("band", json!({"parallax": repeats}))),
        under("band", card("far", [20.0, 20.0])),
        under("one", group("echoing", echo)),
        under("echoing", dot("ball", [20.0, 100.0])),
    ];
    let two = vec![row, under("two", card("near", [0.0, 0.0]))];
    let mut shut = group("shut", json!({}));
    shut["visible"] = json!(false);
    let shut = [vec![shut], vec![under("shut", card("lost", [40.0, 150.0]))]].concat();
    let keys = json!([{"t": "0s", "show": "one"}, {"t": "0.5s", "show": "two"}]);
    let turning = group("turning", json!({"flip": {"keys": keys}}));
    let held = [one.clone(), two.clone()].concat().into_iter();
    let held = held.map(|item| match item["parent"].is_null() {
        true => under("turning", item),
        false => item,
    });
    let moving = |items: Vec<Value>| {
        let moving = page("Turned away", items);
        sliding(moving, "items/ball/at/pos/0", [20.0, 260.0])
    };
    let whole = moving([vec![turning], held.collect(), shut].concat());
    pages.draws(&whole, &moving(one), &page("Turned away", two));
}

#[test]
fn an_echos_copy_is_what_its_group_drew_a_lag_earlier() {
    let mut pages = Pages::open("other_times_copies");
    let content = |nth: &str, late: f64| {
        let id = |name: &str| format!("{name}{nth}");
        let drifts = json!({"rate": [1, 1], "drift": [40, 0], "origin": [-40.0 * late, 0]});
        let echo = json!({"echo": {"copies": 1, "lag": "0.25s", "decay": 1}});
        let nodes = json!([{"id": "a", "w": 30, "h": 16}, {"id": "b", "w": 30, "h": 16}]);
        let graph = json!({"nodes": nodes, "edges": [{"id": "e", "a": "a", "b": "b"}]});
        let graph = json!({"id": id("graph"), "kind": "graph@1", "at": {"pos": [0, 20, 0]},
            "params": {"layout": {"algo": "layered", "seed": 7}, "graph": graph}});
        let trail = json!({"id": id("trail"), "kind": "path@1", "params": {"d": "M 0 0",
            "trail": {"of": id("dot"), "span": 0.25, "segments": 8, "width": 5},
            "paint": {"stroke": {"role": "ink", "width": 3}}}});
        let mover = id("mover");
        let inner = under(&mover, group(&id("inner"), echo));
        let items = vec![
            group(&mover, json!({})),
            under(&mover, graph),
            under(&mover, dot(&id("dot"), [20.0, 120.0])),
            inner,
            under(&id("inner"), dot(&id("ball"), [20.0, 150.0])),
            group(&id("band"), json!({"parallax": drifts})),
            under(&id("band"), card(&id("cloud"), [20.0, 165.0])),
            trail,
        ];
        let [from, to] = [late, late + 2.0].map(|t| format!("{t}s"));
        let keys = json!({"a": {"t": from, "value": 0}, "b": {"t": to, "value": 240}});
        let slide =
            json!({"target": format!("items/{mover}/at/pos/0"), "type": "f32", "keys": keys});
        (items, slide)
    };
    let held = |holder: &str, items: Vec<Value>| -> Vec<Value> {
        let items = items
            .into_iter()
            .map(|item| match item["parent"].is_null() {
                true => under(holder, item),
                false => item,
            });
        items.collect()
    };
    let with = |items: Vec<Value>, slides: Value| {
        let mut with = page("A lag earlier", items);
        with["requires"] = json!({"modules": {"graph": "^1"}});
        with["channels"] = slides;
        with
    };
    let ((now, slide), (then, slid)) = (content("", 0.0), content("0", 0.5));
    let echo = json!({"echo": {"copies": 1, "lag": "0.5s", "decay": 0.5}});
    let echoed = [vec![group("g", echo)], held("g", now.clone())].concat();
    let faded = group("h", json!({"opacity": 0.5, "isolate": true}));
    let twice = [
        vec![faded],
        held("h", then),
        vec![group("g", json!({}))],
        held("g", now),
    ];
    let twice = with(twice.concat(), json!({"slide": slide, "slid": slid}));
    pages.draws(&with(echoed, json!({"slide": slide})), &twice, &twice);
}

#[test]
fn an_echo_and_a_trail_follow_what_the_page_itself_places() {
    let mut pages = Pages::open("other_times_placed");
    let trail = |more: Value| {
        let mut trail = json!({"of": "second", "span": 0.3, "segments": 8, "width": 6});
        trail
            .as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        json!({"id": "trail", "kind": "path@1", "params": {"d": "M 0 0", "trail": trail,
            "paint": {"stroke": {"role": "accent", "width": 3}}}})
    };
    let holding = |holder: Value, second: Value, trail: Value| {
        let mut holder = holder;
        holder["at"] = json!({"pos": [20, 60, 0]});
        let cards = [card("first", [0.0, 0.0]), second].map(|item| under("holder", item));
        let items = [vec![holder], cards.to_vec(), vec![trail]].concat();
        sliding(
            page("Placed", items),
            "items/holder/at/pos/0",
            [20.0, 220.0],
        )
    };
    let plain = |x: f64| {
        holding(
            group("holder", json!({})),
            card("second", [x, 0.0]),
            trail(json!({})),
        )
    };
    let row = json!({"layout": "row", "gap": 10, "box": [0, 0, 90, 30]});
    let row = json!({"id": "holder", "kind": "frame@1", "params": row});
    let laid_out = holding(row, card("second", [0.0, 0.0]), trail(json!({})));
    let mut beside = card("second", [0.0, 0.0]);
    beside["at"] = json!({"place": {"beside": "first", "side": "e", "gap": 10}});
    let beside = holding(group("holder", json!({})), beside, trail(json!({})));
    for placed in [laid_out, beside] {
        assert_eq!(pages.at_a_second(&placed), pages.at_a_second(&plain(50.0)));
    }
    let local = holding(
        group("holder", json!({})),
        card("second", [50.0, 0.0]),
        trail(json!({"space": "local"})),
    );
    let mut still = plain(50.0);
    still["items"].as_object_mut().unwrap().remove("trail");
    assert_eq!(
        pages.at_a_second(&local),
        pages.at_a_second(&still),
        "a still card in its group"
    );
}

#[test]
fn a_games_grid_moves_and_turns_away_with_its_group() {
    let mut pages = Pages::open("other_times_grid");
    let program = common::put(&pages.store.0, &common::unhex(common::COUNTER));
    let int = json!({"type": "i32"});
    let game = json!({"id": "game", "kind": "logic@1", "params": {"program": program,
        "step_rate": 60, "writes": {"steps": int, "presses": int}}});
    let ansi = vec!["ink"; 16];
    let grid = |x: f64| {
        json!({"id": "grid", "kind": "cells@1", "at": {"pos": [x, 20, 0]},
            "params": {"size": {"cols": 1, "rows": 1, "cell": [80, 80]},
            "font": {"family": "mono", "size": 60, "fallback": [], "ligatures": false},
            "palette": {"fg": "ink", "bg": "muted", "ansi": ansi, "truecolor": true},
            "grid": {"array": "game.presses", "size": [1, 1], "glyphs": ["#", "o"], "roles": ["ink", "ink"]}}})
    };
    let with = |items: Vec<Value>| {
        let mut with = page("A grid", [vec![game.clone()], items].concat());
        with["requires"] = json!({"modules": {"cells": "^1", "logic": "^1"}});
        with
    };
    let carried = with(vec![
        group("holder", json!({})),
        under("holder", grid(20.0)),
    ]);
    let carried = sliding(carried, "items/holder/at/pos/0", [0.0, 200.0]);
    pages.draws(&carried, &with(vec![grid(20.0)]), &with(vec![grid(120.0)]));
    let keys = json!([{"t": "0s", "show": "grid"}, {"t": "0.5s", "show": "one"}]);
    let one = card("one", [200.0, 20.0]);
    let turning = with(vec![
        group("turning", json!({"flip": {"keys": keys}})),
        under("turning", grid(20.0)),
        under("turning", one.clone()),
    ]);
    pages.draws(&turning, &with(vec![grid(20.0)]), &with(vec![one.clone()]));
    let echo = group(
        "g",
        json!({"echo": {"copies": 1, "lag": "0.5s", "decay": 0.5}}),
    );
    let echoing = with(vec![echo, under("g", one.clone()), under("g", grid(20.0))]);
    let still = with(vec![one, grid(20.0)]);
    pages.draws(&echoing, &still, &still);
}

#[test]
#[cfg(target_os = "macos")]
fn a_scene_draws_the_solid_its_group_turns_to_and_takes_an_echo_that_holds_one() {
    let mut pages = Pages::open("other_times_solids");
    let keys = json!([{"t": "0s", "show": "left"}, {"t": "0.5s", "show": "holder"}]);
    let turning = scene(vec![
        group("turning", json!({"flip": {"keys": keys}})),
        under("turning", solid("left", -2.0)),
        under("turning", group("holder", json!({}))),
        under("holder", solid("right", 2.0)),
    ]);
    let right = scene(vec![solid("right", 2.0)]);
    assert_eq!(pages.at_a_second(&turning), pages.at_a_second(&right));
    let places = [[80.0, 100.0], [240.0, 100.0]];
    let mut pressed = |t: i64| places.map(|at| pages.picks(&turning, at, Some(t)));
    assert_eq!(pressed(0), [json!(["left"]), json!([])]);
    assert_eq!(pressed(705_600_000), [json!([]), json!(["right"])]);
    let echo = group(
        "g",
        json!({"echo": {"copies": 1, "lag": "0.5s", "decay": 0.5}}),
    );
    let [holds, beside] = [under("g", solid("right", 2.0)), solid("right", 2.0)].map(|right| {
        scene(vec![
            echo.clone(),
            under("g", dot("dot", [40.0, 40.0])),
            right,
        ])
    });
    assert_eq!(pages.at_a_second(&holds), pages.at_a_second(&beside));
}

#[test]
fn a_press_reaches_what_the_page_draws_under_it() {
    let mut pages = Pages::open("other_times_press");
    let keys = json!([{"t": "0s", "show": "one"}, {"t": "2s", "show": "two"}]);
    let turning = vec![
        group("turning", json!({"flip": {"keys": keys}})),
        under("turning", card("one", [40.0, 40.0])),
        under("turning", card("two", [200.0, 40.0])),
    ];
    let mut shut = group("shut", json!({}));
    shut["visible"] = json!(false);
    let mut aside = group("aside", json!({}));
    aside["at"] = json!({"pos": [100, 100, 0]});
    let moved = band(json!({"origin": [150, 0]}));
    let page = page(
        "Pressed",
        [
            turning,
            vec![shut, under("shut", card("lost", [40.0, 40.0]))],
            vec![aside, under("aside", card("near", [0.0, 0.0]))],
            vec![moved, under("band", card("far", [50.0, 120.0]))],
        ]
        .concat(),
    );
    let seen = [
        ("one", [60.0, 55.0]),
        ("near", [120.0, 115.0]),
        ("far", [220.0, 135.0]),
    ];
    for (id, at) in seen {
        assert_eq!(
            pages.picks(&page, at, None),
            json!([id]),
            "{id} is drawn there"
        );
    }
    for at in [[220.0, 55.0], [20.0, 15.0], [70.0, 135.0]] {
        assert_eq!(pages.picks(&page, at, None), json!([]), "nothing at {at:?}");
    }
}

#[test]
fn a_button_picks_only_while_a_switch_shows_it() {
    let held = under("g", solid("one", -2.0));
    let solids = scene(vec![group("g", json!({})), held, solid("two", 2.0)]);
    let documents = [
        (two_buttons(), [[60.0, 55.0], [220.0, 55.0]], None),
        (
            solids,
            [[80.0, 100.0], [240.0, 100.0]],
            Some(3600 * 705_600_000),
        ),
    ];
    for (document, places, frame) in documents {
        let mut pages = Pages::open("other_times_buttons");
        for shows in ["g", "one"] {
            pages.shown(&with_a_switch(document.clone(), shows));
            for (on, one) in [(false, None), (true, Some("a")), (false, None)] {
                pages.input(json!({"type": "control", "control": "more", "value": on}));
                let picked = places.map(|at| {
                    let answer = pages.clicked(at, frame);
                    answer.pointer("/appended/0/value").cloned()
                });
                let title = &document["title"];
                let want = [one, Some("b")].map(|id| id.map(|id| json!(id)));
                assert_eq!(picked, want, "{title}: {shows} shows: {on}");
            }
        }
    }
}

#[test]
fn a_view_of_one_item_leaves_out_what_the_timeline_shows_beside_it() {
    let mut pages = Pages::open("other_times_isolated");
    let [held, two] = [("held", 40.0), ("two", 200.0)].map(|(id, x)| card(id, [x, 40.0]));
    let mut beside = card("one", [0.0, 0.0]);
    beside["at"] = json!({"place": {"beside": "held", "side": "e", "gap": 10}});
    let clay =
        json!({"id": "clay", "kind": "material@1", "params": {"base_color": [0.9, 0.1, 0.1, 1]}});
    let mut clad = solid("one", -2.0);
    clad["material"] = json!("clay");
    let mut clad = scene(vec![clay, clad, solid("two", 2.0)]);
    clad["title"] = json!("A solid of a material");
    for document in [
        page("Cards", vec![card("one", [40.0, 40.0]), two.clone()]),
        page("A card beside another", vec![held, beside, two]),
        scene(vec![solid("one", -2.0), solid("two", 2.0)]),
        clad,
    ] {
        let mut viewed = |document: &Value, id: &str| {
            pages.shown(document);
            pages.input(json!({"type": "control", "control": "isolate", "value": id}));
            let answer = pages.call(json!({"call": "view", "panel": "main"}));
            answer["reply"]["snapshot"]["sha256"].clone()
        };
        let title = &document["title"];
        let [one, two] = ["one", "two"].map(|id| viewed(&document, id));
        assert!(one.is_string() && one != two, "{title}: {one}");
        let mut played = document.clone();
        played["channels"] = json!({"two": flagged("two", true)});
        assert_eq!(viewed(&played, "one"), one, "{title}");
    }
}

#[test]
fn a_page_to_play_names_a_button_only_where_it_shows() {
    let root = common::root("other-times-states");
    let mut run = common::deep_show("run");
    let to_play = json!({"video": {"codec": "page"}});
    let mut document = with_a_switch(two_buttons(), "g");
    document["items"]["two"]["visible"] = json!(false);
    document["channels"] = json!({"two": {"target": "items/two/visible", "type": "bool", "keys": {
        "a": {"t": "0s", "value": false, "interp": "hold"},
        "b": {"t": "1s", "value": true, "interp": "hold"}}}});
    common::exported_frames(run.env("HOME", &root), &root, DOC, document, to_play);
    let manifest = std::fs::read(root.join("frames/manifest.json")).expect("the page's manifest");
    let _ = std::fs::remove_dir_all(&root);
    let manifest: Value = serde_json::from_slice(&manifest).expect("JSON");
    let states = manifest["states"].as_array().expect("the page's states");
    let named = states.iter().map(|state| {
        let named = ["targets", "tree"].map(|section| {
            let entries = state[section].as_array().into_iter().flatten();
            let named = entries.filter_map(|entry| entry.get("item").cloned());
            json!(named.collect::<Vec<Value>>())
        });
        (state["controls"]["more"].clone(), named)
    });
    let named: Vec<(Value, [Value; 2])> = named.collect();
    let shown = [(false, json!(["two"])), (true, json!(["one", "two"]))];
    let shown = shown.map(|(more, items)| (json!(more), [items.clone(), items]));
    assert_eq!(named, shown);
}

#[test]
fn a_film_of_a_page_that_only_turns_shows_each_child_in_its_time() {
    let root = common::root("other-times-film");
    let keys = json!([{"t": "0s", "show": "one"}, {"t": "0.5s", "show": "two"}]);
    let children = [card("one", [40.0, 80.0]), dot("two", [220.0, 95.0])];
    let mut floor = card("floor", [0.0, 140.0]);
    floor["at"]["scale"] = json!([8, 2, 1]);
    let mut items = vec![floor, group("g", json!({"flip": {"keys": keys}}))];
    items.extend(children.map(|child| under("g", child)));
    let mut run = common::deep_show("run");
    let film = json!({"range": ["0s", "1s"]});
    let turning = page("Two cards", items);
    let frames = common::exported_frames(run.env("HOME", &root), &root, DOC, turning, film);
    let shown = |frame: &std::path::Path| {
        let frame = image::open(frame).expect("a PNG").to_rgba8();
        let (scale, ground) = (frame.width() / 320, *frame.get_pixel(0, 0));
        [[60, 95], [220, 95]].map(|[x, y]| *frame.get_pixel(x * scale, y * scale) != ground)
    };
    let (first, last) = (shown(&frames[0]), shown(&frames[frames.len() - 1]));
    let _ = std::fs::remove_dir_all(&root);
    assert_eq!([first, last], [[true, false], [false, true]]);
}

#[test]
fn a_lottie_file_turns_echoes_and_repeats_as_the_page_does() {
    let root = common::root("other-times-lottie");
    let keys = json!([{"t": "0s", "show": "one"}, {"t": "0.5s", "show": "holder"}]);
    let echo = json!({"copies": 3, "lag": "0.2s", "decay": 0.5});
    let items = vec![
        group("turning", json!({"flip": {"keys": keys}})),
        under("turning", card("one", [40.0, 80.0])),
        under("turning", group("holder", json!({}))),
        under("holder", card("two", [220.0, 80.0])),
        group("echoing", json!({"echo": echo})),
        under("echoing", dot("ball", [20.0, 150.0])),
        band(json!({"drift": [40, 0], "repeat": [160, 0], "repeat_count": 2})),
        under("band", card("hill", [20.0, 20.0])),
    ];
    let document = sliding(page("A file", items), "items/ball/at/pos/0", [20.0, 260.0]);
    let out = root.join("page.json");
    let calls = json!([{"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document},
        {"call": "export", "doc": DOC, "out": out, "video": {"codec": "lottie"}, "range": ["0s", "1s"]}]);
    let scenario = common::scenario(&root.join("evidence"), &[DOC], calls);
    let answer = common::answer(common::deep_show("run").env("HOME", &root), &scenario);
    let exported = &answer["replies"][1];
    assert_eq!(exported["outcome"], "exported", "{exported}");
    let file = std::fs::read(&out).expect("the file");
    let _ = std::fs::remove_dir_all(&root);
    let file: Value = serde_json::from_slice(&file).expect("JSON");
    let nested = file["assets"].as_array().into_iter().flatten();
    let lists = nested
        .map(|asset| &asset["layers"])
        .chain([&file["layers"]]);
    let layers: Vec<&Value> = lists.filter_map(Value::as_array).flatten().collect();
    let named = |name: &str| layers.iter().filter(|layer| layer["nm"] == name).count();
    let first_and_last = |name: &str| {
        let layer = layers.iter().find(|layer| layer["nm"] == name);
        let keys = layer.and_then(|layer| layer["ks"]["o"]["k"].as_array());
        let shown = |key: Option<&Value>| key.is_some_and(|key| key["s"][0].as_f64() > Some(0.0));
        [keys.and_then(|k| k.first()), keys.and_then(|k| k.last())].map(shown)
    };
    let turned = ["one", "two"].map(first_and_last);
    assert_eq!(
        turned,
        [[true, false], [false, true]],
        "one child at a time"
    );
    assert_eq!(
        ["ball", "hill"].map(named),
        [4, 2],
        "each copy has its layer"
    );
}

fn word(id: &str, at: [f64; 2]) -> Value {
    json!({"id": id, "kind": "text@1", "at": {"pos": [at[0], at[1], 0]},
        "params": {"text": "Hill", "size": 18, "box": {"w": 60, "h": 24}}})
}

fn judged(store: &Store, mut film: Value, check: Value) -> Value {
    film["profile"] = json!("film");
    film["layers"] = json!({"main": {"writer": "agent-a", "title": "Main", "order": "a0"}});
    for item in film["items"].as_object_mut().unwrap().values_mut() {
        item["layer"] = json!("main");
    }
    let claim = "claim:01JB3943000000000000000002";
    let asked = json!({"id": "req:01JB3943000000000000000003", "check": check});
    let calls = json!([{"call": "verdict", "claim": claim}]);
    let mut scenario = common::scenario(&store.0, &[DOC], calls);
    scenario["docs"][DOC]["document"] = film;
    scenario["claims"] = json!({claim: {"session": "sess-alpha", "deliverables": [DOC],
        "requirements": [asked]}});
    let mut verdict = common::replies(&scenario).remove(0);
    verdict["requirements"][0].take()
}

#[test]
fn the_film_checks_take_no_effect_of_a_title_for_another_text() {
    let store = Store::new("other_times_effects");
    let title = |id: &str, role: &str| {
        let mut title = word(id, [40.0, 40.0]);
        title["params"]["halo"] = json!([{"width": 4, "role": "ground"}]);
        title["params"]["paint"] = json!({"fill": {"role": role}, "satin": {"role": "accent"},
            "drop": {"role": "accent", "offset": [2, 2]}, "glow": {"role": "accent", "size": 4},
            "bevel": {"highlight": {"role": "ground"}, "shadow": {"role": "ink"}},
            "shade": {"kind": "inner", "role": "accent"}});
        title
    };
    let two = page("Two titles", vec![title("one", "ink"), title("two", "ink")]);
    let laid = judged(&store, two, json!({"kind": "film.layout"}));
    let pairs = laid["issues"].as_array().expect("issues");
    let pairs: Vec<&Value> = pairs.iter().map(|issue| &issue["ids"]).collect();
    assert_eq!(pairs, [&json!(["one", "two"])], "{laid}");
    for (role, result) in [("ink", "PASS"), ("ground", "FAIL")] {
        let film = page("A title", vec![title("one", role)]);
        let audited = judged(&store, film, json!({"kind": "film.audit"}));
        assert_eq!(audited["result"], result, "{role}: {audited}");
    }
}

#[test]
fn the_film_check_takes_no_echo_for_an_overlap_and_no_running_band_for_a_cut() {
    let store = Store::new("other_times_film");
    let checked = |drift: u8, x: f64| {
        let echo = json!({"copies": 3, "lag": "0.05s", "decay": 0.5});
        let items = vec![
            group("echoing", json!({"echo": echo})),
            under("echoing", word("title", [40.0, 40.0])),
            band(json!({"drift": [drift, 0], "repeat": [300, 0], "repeat_count": 3})),
            under("band", word("name", [x, 140.0])),
        ];
        let film = sliding(page("A film", items), "items/title/at/pos/0", [40.0, 180.0]);
        let check = json!({"kind": "film.layout", "at": ["0.5s", "1s", "1.5s"]});
        judged(&store, film, check)
    };
    let running = checked(100, 200.0);
    assert_eq!(running["result"], "PASS", "{running}");
    let still = checked(0, 300.0);
    assert_eq!(still["issues"][0]["code"], "layout.cut", "{still}");
    assert_eq!(still["result"], "FAIL", "{still}");
}

#[test]
#[cfg(target_os = "macos")]
fn a_look_that_prints_draws_an_echos_copies_in_its_ink() {
    let root = common::root("other-times-printed");
    let clean = include_str!("../../deep-canvas-marks/looks/clean.json");
    let mut look: Value = serde_json::from_str(clean).expect("a look");
    look["separations"] = json!([{"role": "accent", "offset": [2, 0], "order": 0, "anchor": "plate",
        "overprint": "multiply", "halftone": {"angle": 20, "pitch": 6, "spot": "round"}}]);
    let look = common::put(&root.join("evidence"), look.to_string().as_bytes());
    let printed = |mut document: Value| {
        document["look"] = json!({"asset": "own@1"});
        document["assets"] = json!({"own": {"sha256": look, "license": "Apache-2.0"}});
        let mut run = common::deep_show("run");
        let run = run.env("HOME", &root);
        let still = json!({"range": ["1s", "1.1s"], "frame_rate": [10, 1]});
        let frames = common::exported_frames(run, &root, DOC, document, still);
        let printed = image::open(&frames[0]).expect("a PNG").to_rgba8();
        std::fs::remove_dir_all(root.join("frames")).expect("the frames");
        printed
    };
    let echo = json!({"echo": {"copies": 3, "lag": "0.2s", "decay": 0.5}, "isolate": true});
    let mut floor = card("floor", [0.0, 140.0]);
    floor["at"]["scale"] = json!([8, 2, 1]);
    let over_it = |items: Vec<Value>| page("Its ink", [vec![floor.clone()], items].concat());
    let echoing = over_it(vec![
        group("g", echo),
        under("g", dot("dot", [20.0, 100.0])),
    ]);
    let echoing = printed(sliding(echoing, "items/dot/at/pos/0", [20.0, 260.0]));
    let by_hand = printed(over_it(faded([68.0, 92.0, 116.0, 140.0])));
    assert!(echoing == by_hand, "the copies print as dots do");
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn a_press_or_a_question_reaches_the_card_drawn_there() {
    let mut pages = Pages::open("other_times_cards");
    let inside = |kind: &str, at: Value, params: Value, apart: f64| {
        let holder = json!({"id": "holder", "kind": kind, "at": at, "params": params});
        let cards = ["one", "two", "three"].into_iter().enumerate();
        let cards = cards.map(|(k, id)| under("holder", card(id, [apart * k as f64, 0.0])));
        page("Cards", std::iter::once(holder).chain(cards).collect())
    };
    let laid_out = |layout: &str, [w, h]: [u32; 2]| {
        let params = json!({"layout": layout, "gap": 10, "box": [0, 0, w, h]});
        inside("frame@1", json!({"pos": [20, 20, 0]}), params, 0.0)
    };
    let twice = json!({"pos": [20, 20, 0], "scale": [2, 2, 1]});
    let turned = json!({"pos": [100, 60, 0], "rot": [0, 0, 45]});
    let mut beside = card("two", [0.0, 0.0]);
    beside["at"] = json!({"place": {"beside": "one", "side": "e", "gap": 10}});
    let beside = page("Beside", vec![card("one", [40.0, 40.0]), beside]);
    let pages_and_presses = [
        (
            laid_out("row", [180, 60]),
            [([30, 40], "one"), ([80, 40], "two"), ([130, 40], "three")],
        ),
        (
            laid_out("column", [60, 160]),
            [([30, 30], "one"), ([30, 75], "two"), ([30, 115], "three")],
        ),
        (
            inside("group@1", twice, json!({}), 50.0),
            [([90, 70], "one"), ([130, 30], "two"), ([105, 50], "")],
        ),
        (
            inside("group@1", turned, json!({}), 90.0),
            [([104, 85], "one"), ([168, 149], "two"), ([125, 65], "")],
        ),
        (
            beside,
            [([60, 50], "one"), ([110, 50], "two"), ([10, 10], "")],
        ),
    ];
    for (document, presses) in pages_and_presses {
        for (at, id) in presses {
            let reached: Vec<&str> = [id].into_iter().filter(|id| !id.is_empty()).collect();
            let picked = pages.picks(&document, at.map(f64::from), None);
            assert_eq!(picked, json!(reached), "a press at {at:?}");
            assert_eq!(pages.asked(at), reached, "a question at {at:?}");
        }
    }
}

#[test]
fn a_question_over_a_scene_names_no_drawing_that_is_hidden() {
    let mut pages = Pages::open("other_times_hidden_drawing");
    let svg = r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><path id="square" fill="#cc0000" d="M0 0H40V40H0Z"/></svg>"##;
    let src = common::put(&pages.store.0, svg.as_bytes());
    let mut asked_over = |shown: bool| {
        let mut holder = group("holder", json!({}));
        holder["visible"] = json!(shown);
        let drawing = json!({"id": "drawing", "kind": "vector@1", "at": {"pos": [40, 40, 0]},
            "params": {"src": src, "size": [40, 40], "alt": "A square", "colors": {"#cc0000": "accent"}}});
        let over = page("Over a scene", vec![holder, under("holder", drawing)]);
        let mut scene = common::lamp([320, 200]);
        scene["requires"]["modules"]["vector"] = json!("^1");
        let items = scene["items"].as_object_mut().unwrap();
        items.extend(over["items"].as_object().unwrap().clone());
        pages.shown(&scene);
        pages.asked([60, 60])
    };
    assert_eq!(asked_over(true), ["drawing#square"]);
    assert_eq!(asked_over(false), ["lamp"], "what lies behind it");
}

fn strip(id: &str, [from, width]: [f64; 2]) -> Value {
    let mut strip = card(id, [20.0, 40.0]);
    strip["params"]["box"] = json!([from, 0, width, 60]);
    strip
}

#[test]
fn a_mask_covers_every_copy_of_what_it_covers() {
    let mut pages = Pages::open("other_times_masks");
    let strips = |places: &[f64]| {
        let strips = places.iter().enumerate();
        let strips = strips.map(|(k, x)| strip(&format!("strip{k}"), [*x, 40.0]));
        page("Strips", strips.collect())
    };
    let covered = |holder: Value| {
        let id = holder["id"].as_str().unwrap().to_string();
        let window = json!({"id": "window", "kind": "mask@1",
            "params": {"box": [20, 40, 40, 60], "applies_to": "shown"}});
        let held = [window, strip("wide", [0.0, 280.0])].map(|item| under(&id, item));
        let mut covered = page("Covered", std::iter::once(holder).chain(held).collect());
        covered["collections"] = json!({"shown": {"members": ["wide"]}});
        covered
    };
    let echo = json!({"echo": {"copies": 1, "lag": "0.5s", "decay": 1}});
    let echoed = covered(group("holder", echo));
    let echoed = sliding(echoed, "items/window/at/pos/0", [0.0, 200.0]);
    pages.draws(&echoed, &strips(&[0.0]), &strips(&[50.0, 100.0]));
    let repeated = covered(band(json!({"repeat": [100, 0], "repeat_count": 3})));
    let repeats = strips(&[0.0, 100.0]);
    pages.draws(&repeated, &repeats, &repeats);
}

#[test]
fn a_trail_reaches_its_dot_when_a_band_carries_either() {
    let mut pages = Pages::open("other_times_carried");
    let trail = json!({"id": "trail", "kind": "path@1", "params": {"d": "M 0 0",
        "trail": {"of": "dot", "span": 0.3, "segments": 8, "width": 5, "taper": 0, "fade": 0},
        "paint": {"stroke": {"role": "ink", "width": 5}}}});
    let ball = || dot("dot", [20.0, 100.0]);
    let slides = |items: Vec<Value>, from: f64| {
        let slides = page("Carried", items);
        sliding(slides, "items/dot/at/pos/0", [from, from + 240.0])
    };
    let aside = || band(json!({"origin": [80, 0]}));
    let plain = |from: f64| slides(vec![trail.clone(), ball()], from);
    let dot_aside = slides(vec![aside(), trail.clone(), under("band", ball())], 20.0);
    let trail_aside = vec![aside(), under("band", trail.clone()), ball()];
    for (carried, from) in [(dot_aside, 100.0), (slides(trail_aside, 20.0), 20.0)] {
        pages.draws(&carried, &plain(from), &plain(from));
    }
    let drifts = |more: Value, from: f64, others: &[f64]| {
        let mut drift = json!({"drift": [120, 0]});
        let drift_by = drift.as_object_mut().unwrap();
        drift_by.extend(more.as_object().unwrap().clone());
        let drifting = vec![band(drift), trail.clone(), under("band", ball())];
        let others = others.iter().enumerate();
        let others = others.map(|(k, x)| dot(&format!("other{k}"), [*x, 100.0]));
        let still = [vec![trail.clone(), ball()], others.collect()].concat();
        (page("Drifting", drifting), slides(still, from))
    };
    let repeats = json!({"repeat": [100, 0], "repeat_count": 3});
    for (drifting, still) in [
        drifts(json!({}), 20.0, &[]),
        drifts(repeats, -80.0, &[140.0]),
    ] {
        assert_eq!(pages.at_a_second(&drifting), pages.at_a_second(&still));
    }
}

#[test]
fn a_trail_in_its_groups_own_space_is_the_same_whichever_frame_is_drawn_first() {
    let mut pages = Pages::open("other_times_seeks");
    let trail = json!({"of": "dot", "space": "local", "span": 2, "segments": 8, "width": 5,
        "window": {"whole": {"from": "0s"}}});
    let trail = json!({"id": "trail", "kind": "path@1", "params": {"d": "M 0 0", "trail": trail,
        "paint": {"stroke": {"role": "ink", "width": 5}}}});
    let items = vec![
        group("g", json!({})),
        trail,
        under("g", dot("dot", [20.0, 60.0])),
    ];
    let mut document = sliding(page("Seeks", items), "items/g/at/pos/0", [0.0, 200.0]);
    let keys = json!({"a": {"t": "0s", "value": 60}, "b": {"t": "2s", "value": 160}});
    document["channels"]["falls"] =
        json!({"target": "items/dot/at/pos/1", "type": "f32", "keys": keys});
    let rev = pages.shown(&document)["rev"].take();
    let mut back = |t: &str| {
        pages.pictured(
            json!({"call": "render_back", "session": "a", "doc": DOC, "t": t,
            "rev": rev, "size": [320, 200]}),
        )
    };
    let _ = back("2s");
    let after_the_end = back("1s");
    assert_eq!(
        [after_the_end.clone(), after_the_end],
        pages.at_a_second(&document)
    );
}

#[test]
fn a_whole_trail_drawn_with_reduced_motion_first_is_whole_without_it() {
    let trail = json!({"id": "trail", "kind": "path@1", "params": {"d": "M 0 0",
        "trail": {"of": "dot", "window": {"whole": {"from": "0s"}}},
        "paint": {"stroke": {"role": "ink", "width": 5}}}});
    let carried = under("band", dot("dot", [20.0, 100.0]));
    let carried = vec![band(json!({"drift": [120, 0]})), trail, carried];
    let carried = page("Carried", carried);
    let carried = sliding(carried, "items/dot/at/pos/1", [100.0, 160.0]);
    let last_drawn = |reduced: &[bool]| {
        let mut pages = Pages::open("other_times_reduced");
        pages.shown(&carried);
        let drawn = reduced.iter().map(|reduced| {
            pages.pictured(
                json!({"call": "eval", "doc": DOC, "t": 705_600_000, "pixels": true,
                "size": [320, 200], "view": {"reduced_motion": reduced}}),
            )
        });
        let mut drawn: Vec<_> = drawn.collect();
        drawn.pop().expect("a picture")
    };
    assert_eq!(last_drawn(&[true, false]), last_drawn(&[false]));
    assert_ne!(last_drawn(&[true]), last_drawn(&[false]));
}

#[test]
fn a_lag_or_a_span_of_centuries_reaches_back_to_the_start() {
    let mut pages = Pages::open("other_times_centuries");
    let moving = |lag: &str, span: f64| {
        let trail = json!({"id": "trail", "kind": "path@1", "params": {"d": "M 0 0",
            "trail": {"of": "dot", "span": span, "segments": 8, "width": 5},
            "paint": {"stroke": {"role": "ink", "width": 5}}}});
        let echo = json!({"echo": {"copies": 2, "lag": lag, "decay": 0.5}});
        let items = vec![
            group("g", echo),
            trail,
            under("g", dot("dot", [20.0, 100.0])),
        ];
        sliding(page("Long", items), "items/dot/at/pos/0", [20.0, 260.0])
    };
    let years = pages.at_a_second(&moving("100000000s", 1e8));
    let centuries = pages.at_a_second(&moving("10000000000s", 1e10));
    assert_eq!(centuries, years);
}

#[test]
fn a_flip_or_an_echo_written_on_a_frame_changes_nothing() {
    let mut pages = Pages::open("other_times_on_a_frame");
    let framed = |more: Value| {
        let mut params = json!({"box": [0, 0, 300, 180]});
        params
            .as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        let frame = json!({"id": "frame", "kind": "frame@1", "params": params});
        let cards = [card("one", [20.0, 40.0]), card("two", [200.0, 40.0])];
        let cards = cards.map(|card| under("frame", card));
        page("Framed", [vec![frame], cards.to_vec()].concat())
    };
    let plain = framed(json!({}));
    let keys = json!([{"t": "0s", "show": "one"}, {"t": "0.5s", "show": "two"}]);
    let echo = json!({"copies": 1, "lag": "0.5s", "decay": 0.5});
    for more in [json!({"flip": {"keys": keys}}), json!({"echo": echo})] {
        pages.draws(&framed(more), &plain, &plain);
    }
}

fn exported(name: &str, document: Value, export: Value) -> Value {
    let root = common::root(name);
    let program = include_bytes!("../gallery/logic_01_counter.wasm");
    common::put(&root.join("evidence"), program);
    let mut export = export;
    export["call"] = json!("export");
    export["doc"] = json!(DOC);
    export["out"] = json!(root.join("file"));
    let calls = json!([{"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document},
        export]);
    let scenario = common::scenario(&root.join("evidence"), &[DOC], calls);
    let answer = common::answer(common::deep_show("run").env("HOME", &root), &scenario);
    let _ = std::fs::remove_dir_all(&root);
    let exported = answer["replies"][1].clone();
    assert_eq!(exported["outcome"], "exported", "{answer}");
    exported
}

#[test]
fn a_lottie_file_names_what_it_cant_hold_in_a_group_that_shows_later() {
    let lists = |shown: bool| {
        let mut later = group("later", json!({}));
        later["visible"] = json!(false);
        let vivid = under("later", group("vivid", json!({"blend": "vivid_light"})));
        let items = vec![later, vivid, under("vivid", card("one", [40.0, 40.0]))];
        let mut document = page("Later", items);
        let keys = json!({"a": {"t": "0s", "value": false, "interp": "hold"},
            "b": {"t": "0.5s", "value": shown, "interp": "hold"}});
        document["channels"] =
            json!({"shows": {"target": "items/later/visible", "type": "bool", "keys": keys}});
        let lottie =
            json!({"video": {"codec": "lottie"}, "range": ["0s", "1s"], "frame_rate": [10, 1]});
        let file = exported("other-times-later", document, lottie);
        file.to_string().contains("past Lottie's sixteen")
    };
    assert_eq!([true, false].map(lists), [true, false]);
}

#[test]
fn a_sprite_sheets_cell_holds_only_what_its_pictures_show() {
    let cell = |extra: Vec<Value>| {
        let hero = group("hero", json!({}));
        let held = [vec![card("one", [40.0, 40.0])], extra].concat();
        let held = held.into_iter().map(|item| match item["parent"].is_null() {
            true => under("hero", item),
            false => item,
        });
        let document = page("Sprites", std::iter::once(hero).chain(held).collect());
        let sheet = json!({"video": {"codec": "sheet"}, "target": "sheet", "sheet": {"item": "hero"},
            "range": ["0s", "0.4s"], "frame_rate": [10, 1]});
        exported("other-times-sheet", document, sheet)["receipt"]["sheet"].take()
    };
    let far = || under("unseen", card("far", [240.0, 140.0]));
    let mut shut = group("unseen", json!({}));
    shut["visible"] = json!(false);
    let turned = group(
        "turns",
        json!({"flip": {"keys": [{"t": "0s", "show": "near"}]}}),
    );
    let poses = vec![
        turned,
        under("turns", card("near", [40.0, 40.0])),
        under("turns", group("unseen", json!({}))),
        far(),
    ];
    let alone = cell(vec![]);
    assert!(alone.is_object(), "{alone}");
    assert_eq!(cell(vec![shut, far()]), alone, "a hidden group");
    assert_eq!(cell(poses), alone, "a pose never turned to");
}

#[test]
fn a_sprite_sheet_draws_the_item_it_names_whatever_hides_it_on_the_page() {
    let sheet = |document: Value| {
        let sheet = json!({"video": {"codec": "sheet"}, "target": "sheet", "sheet": {"item": "hero"},
            "range": ["0s", "0.4s"], "frame_rate": [10, 1]});
        exported("other-times-named", document, sheet)["receipt"]["sheet"].take()
    };
    let within = |stage: Value| {
        let hero = under("stage", group("hero", json!({})));
        let held = under("hero", card("one", [40.0, 40.0]));
        page("Sprites", vec![stage, hero, held])
    };
    let plain = within(group("stage", json!({})));
    let shown = sheet(plain.clone());
    assert!(shown.is_object(), "{shown}");
    let filled = within(card("stage", [0.0, 0.0]));
    let panel = json!({"box": [0, 0, 240, 120]});
    let mut panel = within(json!({"id": "stage", "kind": "frame@1", "params": panel}));
    panel["items"]["stage"]["visible"] = json!(false);
    assert_eq!(sheet(panel), shown, "a hidden panel takes no room");
    let mut masked = within(json!({"id": "stage", "kind": "mask@1", "params": {"shape": "hole"}}));
    masked["items"]["hole"] = json!({"id": "hole", "kind": "path@1", "name": "hole", "order": "a90",
        "visible": false, "params": {"d": "M 50 50 L 60 50 L 60 60 L 50 60 Z"}});
    let binds = |id: &str| {
        json!({"more": {"kind": "toggle", "class": "document", "role": "switch", "label": "More",
            "binds": [format!("items/{id}/visible")], "default": false}})
    };
    let clip = json!({"slots": {"who": {"type": "item", "required": true}}, "span": "1s",
        "channels": {"off": {"target": "slot:who/visible", "type": "bool",
            "keys": flagged("stage", false)["keys"]}}});
    let plays = json!({"clip": "off", "slots": {"who": "stage"}, "start": "0s",
        "extend": {"after": "hold"}});
    let set = json!([{"op": "set", "path": "items/stage/visible", "value": false}]);
    let options = json!([{"name": "off", "label": "Off", "patch": set}, {"name": "on", "label": "On", "patch": []}]);
    let picks =
        json!({"v": {"kind": "choice", "variant": "v", "role": "radiogroup", "label": "V"}});
    for (what, more) in [
        ("a switch", json!({"controls": binds("stage")})),
        (
            "a channel",
            json!({"channels": {"off": flagged("stage", false)}}),
        ),
        (
            "a clip",
            json!({"clips": {"off": clip}, "placements": {"off": plays}}),
        ),
        (
            "a variant",
            json!({"variants": {"v": {"default": "off", "options": options}}, "controls": picks}),
        ),
    ] {
        for document in [&plain, &filled, &masked] {
            let mut document = document.clone();
            let more = more.as_object().unwrap().clone();
            document.as_object_mut().unwrap().extend(more);
            let stage = document["items"]["stage"]["kind"].clone();
            assert_eq!(sheet(document), shown, "{what} hides the {stage}");
        }
    }
    for hidden in ["stage", "hero"] {
        let mut written = plain.clone();
        written["items"][hidden]["visible"] = json!(false);
        assert_eq!(sheet(written), shown, "{hidden} is written hidden");
    }
    let mut switched = plain;
    switched["controls"] = binds("hero");
    assert_eq!(sheet(switched), shown, "a switch hides hero");
    let counter = include_bytes!("../gallery/logic_01_counter.json");
    let mut game: Value = serde_json::from_slice(counter).unwrap();
    let mut floor = game["items"]
        .as_object_mut()
        .unwrap()
        .remove("stage")
        .unwrap();
    floor["id"] = json!("hero");
    game["items"]["hero"] = floor;
    let mut still = game.clone();
    let fields = still.as_object_mut().unwrap();
    fields.retain(|name, _| !["controls", "drivers", "requires"].contains(&name.as_str()));
    still["items"] = json!({"cam": game["items"]["cam"], "hero": game["items"]["hero"]});
    let floor = sheet(still);
    assert_eq!(floor["cell"], json!([322, 182]));
    assert_eq!(sheet(game.clone()), floor, "a game moves another item");
    game["controls"]["more"] = binds("hero")["more"].take();
    assert_eq!(sheet(game), floor, "and a switch hides hero");
}

#[test]
fn a_sprite_sheet_keeps_what_its_item_leans_on() {
    let sheet = |document: Value, item: &str| {
        let sheet = json!({"video": {"codec": "sheet"}, "target": "sheet", "sheet": {"item": item},
            "range": ["0s", "0.2s"], "frame_rate": [10, 1]});
        exported("other-times-leans", document, sheet)["receipt"]["sheet"].take()
    };
    let hidden = |mut item: Value| {
        item["visible"] = json!(false);
        item
    };
    let whole_page = |mut document: Value| {
        let row = document["items"]["hero"].get("parent").cloned();
        let shown = ["cam", "hero", "window", "one", "dots", "box"].map(|id| json!(id));
        let items = document["items"].as_object_mut().expect("the items");
        for (id, item) in items.iter_mut() {
            if !shown.contains(&json!(id)) && row != Some(json!(id)) {
                item["visible"] = json!(false);
            }
            if item.get("parent").is_none() {
                item["parent"] = json!("all");
            }
        }
        let mut all = group("all", json!({}));
        (all["name"], all["order"]) = (json!("all"), json!("b"));
        items.insert("all".into(), all);
        document
    };
    let hero = || group("hero", json!({}));
    let masked = |mut items: Vec<Value>, one: Value| {
        items.push(hidden(json!({"id": "hole", "kind": "path@1",
            "params": {"d": "M 50 50 L 60 50 L 60 60 L 50 60 Z"}})));
        let window = json!({"id": "window", "kind": "mask@1", "params": {"shape": "hole"}});
        items.extend([under("hero", window), under("window", one)]);
        page("A masked card", items)
    };
    let one = || card("one", [40.0, 40.0]);
    let stand = || hidden(card("stand", [10.0, 40.0]));
    let beside = |id: &str, items: Vec<Value>| {
        let mut document = masked(items, one());
        document["items"][id]["at"] = json!({"place": {"beside": "stand", "side": "e", "gap": 4}});
        document
    };
    let mut driven = masked(vec![stand(), hero()], one());
    driven["drivers"] = json!({"d": {"target": "items/one/at/pos/0", "expr": "x + 44",
        "vars": {"x": "items/stand/at/pos/0"}}});
    let scale =
        json!({"id": "xs", "kind": "scale@1", "params": {"domain": [0, 10], "range": [20, 300]}});
    let columns = json!({"v": {"dtype": "f64", "len": 2, "data": "AAAAAAAAAEAAAAAAAAAUQA=="},
        "k": {"dtype": "str", "len": 2, "data": ["a", "b"]}});
    let dots = json!({"id": "dots", "kind": "marks@1", "params": {"mark": "point", "n": 2, "key": "k",
        "columns": columns, "encode": {"x": {"column": "v", "scale": "xs"}, "y": 80, "size": 8}}});
    let solid = under("hero", solid("box", 0.0));
    let mut rigged = scene(vec![group("rig", json!({})), hero(), solid]);
    rigged["items"]["cam"]["parent"] = json!("rig");
    let line = json!({"id": "line", "kind": "frame@1", "at": {"pos": [10, 45, 0]},
        "params": {"layout": "row", "gap": 4, "padding": 2}});
    let cell = |id: &str, kind: &str, width: f64| json!({"id": id, "kind": kind, "parent": "line", "params": {"box": [0, 0, width, 20]}});
    let first = cell("first", "rect@1", 12.0);
    let block = vec![
        group("stand", json!({})),
        under("stand", card("inner", [10.0, 40.0])),
        hero(),
    ];
    let row = vec![
        line.clone(),
        first.clone(),
        cell("stand", "rect@1", 14.0),
        hero(),
    ];
    let in_a_row = vec![line, first, cell("hero", "frame@1", 60.0), stand()];
    for (document, named) in [
        (masked(vec![hero()], one()), "a path"),
        (
            page("A chart", vec![scale, hero(), under("hero", dots)]),
            "a scale",
        ),
        (
            beside("hole", vec![stand(), hero()]),
            "a card, for its path",
        ),
        (beside("one", vec![stand(), hero()]), "a card"),
        (driven, "a card, in a driver"),
        (beside("hole", block), "a group"),
        (beside("hole", row), "a card of a row"),
        (beside("hole", in_a_row), "a card outside its own row"),
        (rigged, "the camera's group"),
    ] {
        let shown = sheet(whole_page(document.clone()), "all");
        assert!(shown.is_object(), "{named}: {shown}");
        assert_eq!(sheet(document, "hero"), shown, "what names {named}");
    }
}
