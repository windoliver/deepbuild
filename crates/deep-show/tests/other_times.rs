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
        let held = ["items", "channels", "markers"].map(|section| before[section].as_object());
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

    fn picks(&mut self, document: &Value, at: [f64; 2], frame: Option<i64>) -> Value {
        self.shown(document);
        let mut pressed = |kind: &str| {
            let mut event = json!({"type": kind, "pos": at, "mods": []});
            if let Some(t) = frame {
                event["t"] = json!(t);
            }
            self.call(json!({"call": "input", "panel": "main", "event": event, "hid": true}))
        };
        pressed("down");
        pressed("up")["reply"]["state"]["selection"].take()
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
    let camera = json!({"id": "cam", "kind": "camera@1", "params": {"projection": "orthographic",
        "target": [0, 0, 0], "orbit": {"azimuth": 0, "elevation": 0, "distance": 10}, "view_width": 8}});
    let solid = |id: &str, x: f64| json!({"id": id, "kind": "mark.box@1", "at": {"pos": [x, 0, 0]}, "params": {"size": [1, 1, 1]}});
    let scene = |items: Vec<Value>| {
        let mut scene = page("Solids", [vec![camera.clone()], items].concat());
        scene["camera"] = json!("cam");
        scene["requires"] = json!({"modules": {"scene3d": "^1", "motion": "^1"}});
        scene
    };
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
