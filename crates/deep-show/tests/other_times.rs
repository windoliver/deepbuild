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
    let mut by_markers = two(listed, &both);
    by_markers["markers"] = json!({"m1": {"t": "0s", "kind": "cue", "payload": {"value": "a"}},
        "m2": {"t": "0.5s", "kind": "cue", "payload": {"value": "b"}}});
    for turning in [two(keyed, &both), by_markers] {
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
    for newest in ["top", "bottom"] {
        let echo = json!({"copies": 3, "lag": "0.2s", "decay": 0.5, "newest": newest});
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
fn a_trail_that_has_not_begun_draws_nothing_and_stops_no_picture() {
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
    pages.draws(&moving(vec![trail, dot]), &alone, &alone);
}

fn band(more: Value) -> Value {
    let mut parallax = json!({"rate": [1, 1]});
    parallax
        .as_object_mut()
        .unwrap()
        .extend(more.as_object().unwrap().clone());
    group("band", json!({"parallax": parallax}))
}

#[test]
fn a_band_drifts_and_repeats_in_every_picture() {
    let mut pages = Pages::open("other_times_band");
    let drifting = json!({"drift": [40, 0], "repeat": [160, 160], "repeat_count": 3});
    let drifting = vec![band(drifting), under("band", card("one", [20.0, 20.0]))];
    let cards = |x: f64| {
        let places = [[x, 20.0], [x + 160.0, 20.0], [x, 180.0], [x + 160.0, 180.0]];
        let cards = places.iter().enumerate();
        cards
            .map(|(k, at)| card(&format!("card{k}"), *at))
            .collect::<Vec<_>>()
    };
    for beside in [None, Some(dot("dot", [150.0, 100.0]))] {
        let with = |mut items: Vec<Value>| {
            items.extend(beside.clone());
            page("A band", items)
        };
        pages.draws(
            &with(drifting.clone()),
            &with(cards(20.0)),
            &with(cards(60.0)),
        );
    }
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
    let keys = json!([{"t": "0s", "show": "one"}, {"t": "0.5s", "show": "two"}]);
    let echo = json!({"copies": 3, "lag": "0.2s", "decay": 0.5});
    let items = vec![
        group("turning", json!({"flip": {"keys": keys}})),
        under("turning", card("one", [40.0, 80.0])),
        under("turning", card("two", [220.0, 80.0])),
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

#[test]
fn the_film_check_takes_no_echo_for_an_overlap_and_no_running_band_for_a_cut() {
    let store = Store::new("other_times_film");
    let word = |id: &str, at: [f64; 2]| {
        json!({"id": id, "kind": "text@1", "at": {"pos": [at[0], at[1], 0]},
            "params": {"text": "Hill", "size": 18, "box": {"w": 60, "h": 24}}})
    };
    let checked = |drift: u8, x: f64| {
        let echo = json!({"copies": 3, "lag": "0.05s", "decay": 0.5});
        let items = vec![
            group("echoing", json!({"echo": echo})),
            under("echoing", word("title", [40.0, 40.0])),
            band(json!({"drift": [drift, 0], "repeat": [300, 0], "repeat_count": 3})),
            under("band", word("name", [x, 140.0])),
        ];
        let mut film = sliding(page("A film", items), "items/title/at/pos/0", [40.0, 180.0]);
        film["profile"] = json!("film");
        film["layers"] = json!({"main": {"writer": "agent-a", "title": "Main", "order": "a0"}});
        for item in film["items"].as_object_mut().unwrap().values_mut() {
            item["layer"] = json!("main");
        }
        let claim = "claim:01JB3943000000000000000002";
        let check = json!({"kind": "film.layout", "at": ["0.5s", "1s", "1.5s"]});
        let asked = json!({"id": "req:01JB3943000000000000000003", "check": check});
        let calls = json!([{"call": "verdict", "claim": claim}]);
        let mut scenario = common::scenario(&store.0, &[DOC], calls);
        scenario["docs"][DOC]["document"] = film;
        scenario["claims"] = json!({claim: {"session": "sess-alpha", "deliverables": [DOC],
            "requirements": [asked]}});
        let mut verdict = common::replies(&scenario).remove(0);
        verdict["requirements"][0].take()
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
