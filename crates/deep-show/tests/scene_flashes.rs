mod common;

use common::Store;
use serde_json::{json, Map, Value};

const DOC: &str = "01JB6311F00000000000000002";
const CLAIM: &str = "claim:01JB6311C00000000000000002";
const FLICKS: i64 = 705_600_000;
const DIM: f64 = 0.05;
const BRIGHT: f64 = 3.0;
const FRAMES: u64 = 72;

fn room(profile: &str, lux: &[f64]) -> Value {
    let item = |id: &str, order: &str, kind: &str, params: Value| json!({"id": id, "name": id, "order": order, "kind": kind, "params": params});
    let block = |id: &str, order: &str, size: Value, pos: Value| {
        let mut block = item(id, order, "mark.box@1", json!({"size": size}));
        block["material"] = json!("white");
        block["at"] = json!({"pos": pos});
        block
    };
    let mut sun = item("sun", "a1", "light.sun@1", json!({"illuminance": lux[0]}));
    sun["at"] = json!({"pos": [0, 0, 0], "rot": [-40, 25, 0]});
    let mut room = json!({
    "format": 1, "profile": profile, "title": "A white room",
    "description": "A white wall and floor under one sun.",
    "size": [640, 360], "camera": "cam",
    "requires": {"modules": {"scene3d": "^1", "motion": "^1"}},
    "transport": {"span": "3s", "frame_rate": [24, 1]},
    "items": {
        "cam": item("cam", "a0", "camera@1", json!({"projection": "perspective",
            "position": [0, 1.5, 6], "target": [0, 1, 0], "fov": 45, "near": 0.05,
            "far": 100, "exposure": 0})),
        "sun": sun,
        "white": item("white", "a2", "material@1", json!({
            "base_color": [0.9, 0.9, 0.9, 1], "roughness": 1, "metallic": 0})),
        "floor": block("floor", "a3", json!([40, 0.1, 40]), json!([0, -0.05, 0])),
        "wall": block("wall", "a4", json!([40, 20, 0.1]), json!([0, 9, -4])),
    }});
    if lux.len() > 1 {
        let keys = eighths(24, |k| json!(lux[k % lux.len()]));
        room["channels"] = json!({"strobe": {"target": "items/sun/params/illuminance",
            "type": "f32", "keys": keys}});
    }
    on_a_layer(room)
}

fn eighths(n: usize, value: impl Fn(usize) -> Value) -> Map<String, Value> {
    let key = |k: usize| json!({"t": format!("{}s", k as f64 / 8.0), "value": value(k), "interp": "hold"});
    (0..n).map(|k| (format!("k{k:02}"), key(k))).collect()
}

fn on_a_layer(mut page: Value) -> Value {
    page["layers"] = json!({"main": {"writer": "agent-a", "title": "Main", "order": "a0"}});
    let items = page["items"].as_object_mut().expect("items");
    for item in items.values_mut() {
        item["layer"] = json!("main");
    }
    page
}

fn blinked_by_a_program(name: &str, steps: u32) -> Value {
    let store = Store::new(name);
    let gallery = common::repo().join("crates/deep-show/gallery");
    let read = |file: &str| std::fs::read(gallery.join(file)).expect("the gallery's file");
    common::put(&store.0, &read("logic_07_door.wasm"));
    let door: Value = serde_json::from_slice(&read("logic_07_door.json")).expect("a document");
    let film = json!({"format": 1, "profile": "film", "title": "A blinking panel",
        "description": "A panel a program shows and hides.", "size": [640, 360],
        "requires": {"modules": {"marks2d": "^1", "motion": "^1", "input": "^1", "logic": "^1"}},
        "transport": {"span": "2s", "frame_rate": [60, 1]},
        "controls": door["controls"], "assets": door["assets"],
        "items": {"game": door["items"]["game"], "panel": {"id": "panel", "name": "panel",
            "order": "a0", "kind": "rect@1", "params": {"box": [0, 0, 640, 360],
            "paint": {"fill": {"role": "ink"}}}}},
        "drivers": {"blink": {"target": "items/panel/adjust/opacity",
            "expr": format!("mod(floor(s / {steps}), 2)"), "vars": {"s": "game.step[0]"}}}});
    let asked = json!({"id": "req:flash", "check": {"kind": "film.flicker"}});
    let claim = json!({"requirements": [asked]});
    judged_in(&store, on_a_layer(film), claim, None)
}

fn judged(name: &str, document: Value, claim: Value, planted: Option<&str>) -> Value {
    judged_in(&Store::new(name), document, claim, planted)
}

fn judged_in(store: &Store, document: Value, claim: Value, planted: Option<&str>) -> Value {
    let calls = json!([{"call": "verdict", "claim": CLAIM}]);
    let mut asked = common::scenario(&store.0, &[DOC], calls);
    asked["docs"][DOC]["document"] = document;
    asked["claims"] = json!({CLAIM: claim});
    asked["claims"][CLAIM]["session"] = json!("sess-alpha");
    asked["claims"][CLAIM]["deliverables"] = json!([DOC]);
    if let Some(planted) = planted {
        asked["planted"] = json!(planted);
    }
    common::replies(&asked)[0]["requirements"][0].take()
}

fn flicker(name: &str, document: Value, planted: Option<&str>) -> Value {
    let asked = json!({"id": "req:flash", "check": {"kind": "film.flicker"}});
    judged(name, document, json!({"requirements": [asked]}), planted)
}

fn renditions(row: &Value) -> Vec<(&str, &str)> {
    let issues = row["issues"].as_array().expect("issues").iter();
    let mut named: Vec<(&str, &str)> = issues
        .map(|i| {
            (
                i["code"].as_str().unwrap(),
                i["rendition"].as_str().unwrap(),
            )
        })
        .collect();
    named.dedup();
    named
}

fn drawn(row: &Value) -> Vec<[u64; 2]> {
    let counters = row["counters"].as_array().expect("counters").iter();
    counters
        .map(|c| ["frames", "analyzed"].map(|k| c[k].as_u64().expect("a count")))
        .collect()
}

#[test]
fn a_3d_film_whose_sun_strobes_flashes_in_both_renditions_and_a_steady_one_passes() {
    let strobing = flicker("strobe-film", room("film", &[DIM, BRIGHT]), None);
    assert_eq!(strobing["result"], "FAIL", "{strobing}");
    let both = [("film.flash", "as_made"), ("film.flash", "reduced_motion")];
    assert_eq!(renditions(&strobing), both, "{strobing}");
    let first = strobing["issues"][0]["t"].as_i64().expect("a time");
    assert!((0..=FLICKS / 8).contains(&first), "{strobing}");
    assert_eq!(drawn(&strobing), [[FRAMES; 2]; 2], "{strobing}");
    let steady = flicker("steady-film", room("film", &[BRIGHT]), None);
    assert_eq!(steady["result"], "PASS", "{steady}");
    assert_eq!(drawn(&steady), [[FRAMES; 2]; 2], "{steady}");
}

#[test]
fn a_3d_page_that_holds_still_under_reduced_motion_flashes_only_as_made() {
    let row = flicker("strobe-scene", room("scene", &[DIM, BRIGHT]), None);
    assert_eq!(renditions(&row), [("film.flash", "as_made")], "{row}");
}

#[test]
fn a_flat_film_its_program_strobes_flashes_and_one_it_blinks_slowly_passes() {
    let strobing = blinked_by_a_program("strobed-by-a-program", 4);
    assert_eq!(strobing["result"], "FAIL", "{strobing}");
    let both = [("film.flash", "as_made"), ("film.flash", "reduced_motion")];
    assert_eq!(renditions(&strobing), both, "{strobing}");
    let slow = blinked_by_a_program("blinked-by-a-program", 60);
    assert_eq!(slow["result"], "PASS", "{slow}");
}

#[test]
fn a_film_whose_marks_a_program_places_flashes_when_they_blink() {
    let store = Store::new("blinking-marks");
    let gallery = common::repo().join("crates/deep-show/gallery/data_01_harvest");
    let read = |ending: &str| std::fs::read(gallery.with_extension(ending)).expect("the gallery's");
    common::put(&store.0, &read("wasm"));
    let mut film: Value = serde_json::from_slice(&read("json")).expect("a document");
    let items = film["items"].as_object_mut().expect("items");
    items.retain(|id, _| ["cam", "rows", "height", "crops", "game"].contains(&id.as_str()));
    items["rows"]["params"]["range"] = json!([0, 320]);
    items["height"]["params"]["range"] = json!([180, -900]);
    film["profile"] = json!("film");
    film["transport"] = json!({"span": "2s", "frame_rate": [24, 1]});
    film["requires"]["modules"]["motion"] = json!("^1");
    film["channels"] = json!({"blink": {"target": "items/crops/adjust/opacity", "type": "f32",
        "keys": eighths(16, |k| json!(k % 2))}});
    let asked = json!({"requirements": [{"id": "req:flash", "check": {"kind": "film.flicker"}}]});
    let row = judged_in(&store, on_a_layer(film), asked, None);
    assert_eq!(renditions(&row)[0], ("film.flash", "as_made"), "{row}");
}

#[test]
fn a_3d_page_its_tour_strobes_flashes_as_made_alone() {
    let mut page = room("scene", &[DIM]);
    page["requires"]["modules"]["input"] = json!("^1");
    page["controls"] = json!({"lamp": {"kind": "toggle", "class": "document", "role": "switch",
        "label": "Lamp", "default": false}});
    page["drivers"] = json!({"lit": {"target": "items/sun/params/illuminance",
        "expr": format!("{DIM} + {BRIGHT} * v"), "vars": {"v": "controls/lamp/value"}}});
    let presses = (1..24).map(|k| json!([f64::from(k) / 8.0, k % 2 == 1, "hold"]));
    page["tour"] = json!({"keys": {"lamp": presses.collect::<Vec<_>>()}, "idle_after": 0,
        "loop": false});
    let row = flicker("toured-scene", page, None);
    assert_eq!(renditions(&row), [("film.flash", "as_made")], "{row}");
}

#[test]
fn a_3d_film_is_judged_with_its_arrangement_solved() {
    let mut film = room("film", &[DIM, BRIGHT]);
    film["items"]["floor"]["params"]["size"] = json!([8, 0.1, 1]);
    film["items"]["floor"]["at"]["pos"] = json!([0, -2, -4]);
    film["items"]["wall"]["params"]["size"] = json!([12, 8, 0.1]);
    film["items"]["wall"]["at"]["pos"] = json!([0, -60, -4]);
    film["items"]["set"] = json!({"id": "set", "name": "set", "order": "a5", "kind": "arrange@1",
        "params": {"items": ["floor", "wall"],
            "relations": [{"a": "wall", "rel": "on", "b": "floor"}]}});
    let row = flicker("arranged-film", on_a_layer(film), None);
    assert_eq!(renditions(&row)[0], ("film.flash", "as_made"), "{row}");
}

#[test]
#[cfg(target_os = "macos")]
fn a_film_that_plays_a_blinking_video_flashes() {
    let store = Store::new("blinking-video");
    let made = store.0.join("blink.mp4");
    let blinks = "geq=lum='if(mod(floor(N/3),2),235,16)':cb=128:cr=128";
    let ffmpeg = std::process::Command::new("ffmpeg")
        .args(["-y", "-loglevel", "error", "-f", "lavfi", "-i"])
        .args(["color=c=black:s=64x36:r=24:d=2", "-vf", blinks])
        .args(["-c:v", "libx264", "-bf", "0", "-pix_fmt", "yuv420p"])
        .arg(&made)
        .status();
    assert!(
        ffmpeg.is_ok_and(|s| s.success()),
        "BLOCKED: ffmpeg could not make the fixture video"
    );
    let video = common::put(&store.0, &std::fs::read(&made).expect("the video"));
    let film = json!({"format": 1, "profile": "film", "title": "A recording",
        "description": "A recording that blinks.", "size": [64, 36],
        "requires": {"modules": {"marks2d": "^1", "motion": "^1"}},
        "transport": {"span": "2s", "frame_rate": [24, 1]},
        "assets": {"blink": {"sha256": video, "license": "CC0-1.0"}},
        "items": {"screen": {"id": "screen", "name": "screen", "order": "a0", "kind": "image@1",
            "params": {"asset": video, "box": [0, 0, 64, 36], "fit": "fill",
                "alt": "A blinking recording", "frames": {"start": "0s", "in": 0, "rate": [1, 1]}}}}});
    let asked = json!({"requirements": [{"id": "req:flash", "check": {"kind": "film.flicker"}}]});
    let row = judged_in(&store, on_a_layer(film), asked, None);
    assert_eq!(renditions(&row)[0], ("film.flash", "as_made"), "{row}");
}

#[test]
fn a_flat_page_that_holds_still_under_reduced_motion_draws_the_same_sought_as_played() {
    let slide = json!({"target": "items/card/at/pos/0", "type": "f32", "keys": {
        "a": {"t": "0s", "value": 0}, "b": {"t": "2s", "value": 200}}});
    let card = json!({"id": "card", "name": "card", "order": "a0", "kind": "rect@1",
        "params": {"box": [40, 60, 300, 240], "paint": {"fill": {"role": "accent"}}}});
    let page = json!({"format": 1, "profile": "figure", "title": "A card",
        "description": "A card that slides.", "size": [640, 360],
        "requires": {"modules": {"marks2d": "^1", "motion": "^1"}},
        "transport": {"span": "2s", "frame_rate": [24, 1]},
        "items": {"card": card}, "channels": {"slide": slide}});
    let row = flicker("sliding-card", on_a_layer(page), None);
    assert_eq!(row["result"], "PASS", "{row}");
}

#[test]
fn a_3d_film_no_gpu_can_draw_is_blocked_by_name() {
    let row = flicker("no-gpu", room("film", &[DIM, BRIGHT]), Some("gpu_absent"));
    assert_eq!(row["result"], "BLOCKED", "{row}");
    let why = &row["blocked"][0];
    assert_eq!(why["code"], "not_drawn", "{row}");
    assert_eq!(why["reason"], "gpu_unavailable", "{row}");
}

#[test]
fn a_3d_films_motion_share_reads_its_scene() {
    let mut film = room("film", &[BRIGHT]);
    film["items"]["dark"] = json!({"id": "dark", "name": "dark", "order": "a5",
        "kind": "material@1", "params": {"base_color": [0.05, 0.05, 0.05, 1], "roughness": 1,
        "metallic": 0}});
    film["items"]["block"] = json!({"id": "block", "name": "block", "order": "a6",
        "kind": "mark.box@1", "params": {"size": [2.5, 3, 1.5]}, "at": {"pos": [-3, 1, 0]},
        "material": "dark"});
    film["channels"] = json!({"cross": {"target": "items/block/at/pos/0", "type": "f32",
        "keys": {"a": {"t": "0s", "value": -3}, "b": {"t": "3s", "value": 3}}}});
    film["shots"] = json!({"whole": {"camera": "cam", "start": "0s", "end": "3s",
        "move": "hold", "target": [0, 1, 0],
        "orbit": {"azimuth": 0, "elevation": 5, "distance": 6}}});
    let claim = json!({"requirements": [],
        "brief": {"goal": "Show the room.", "craft": [{"check": "motion_share"}]}});
    let film = on_a_layer(film);
    let row = judged("motion-share", film.clone(), claim.clone(), None);
    assert_eq!(row["result"], "PASS", "{row}");
    assert!(
        row["measure"]["share"].as_f64().expect("a share") > 0.2,
        "{row}"
    );
    let unseen = judged("motion-share-no-gpu", film, claim, Some("gpu_absent"));
    let why = unseen["blocked"][0]["why"].as_str().expect("a cause");
    assert!(why.contains("gpu_unavailable"), "{unseen}");
}

#[test]
fn a_perspective_cameras_quick_orbit_counts_as_motion_not_as_a_cut() {
    let mut film = room("film", &[BRIGHT]);
    film["items"]["dark"] = json!({"id": "dark", "name": "dark", "order": "a5",
        "kind": "material@1", "params": {"base_color": [0.03, 0.03, 0.03, 1], "roughness": 1,
        "metallic": 0}});
    for (id, x, z) in [("p0", 0, 3), ("p1", 3, 0), ("p2", 0, -3), ("p3", -3, 0)] {
        film["items"][id] = json!({"id": id, "name": id, "order": "a6",
            "kind": "mark.box@1", "params": {"size": [2, 6, 2]}, "at": {"pos": [x, 2, z]},
            "material": "dark"});
    }
    let shot = |start: &str, end: &str, moves: &str, azimuth: i32| {
        json!({"camera": "cam", "start": start, "end": end, "move": moves, "join": "cut",
            "target": [0, 1, 0],
            "orbit": {"azimuth": azimuth, "elevation": 5, "distance": 6}})
    };
    film["shots"] = json!({"a": shot("0s", "1.25s", "hold", 0),
        "b": shot("1.25s", "1.75s", "orbit", 0), "c": shot("1.75s", "3s", "hold", 90)});
    film["shots"]["b"]["angle"] = json!(90);
    let claim = json!({"requirements": [],
        "brief": {"goal": "Show the room.", "craft": [{"check": "motion_share"}]}});
    let row = judged("quick-orbit", on_a_layer(film), claim, None);
    assert!(
        row["measure"]["fast"]
            .as_u64()
            .is_some_and(|fast| fast >= 3),
        "{row}"
    );
}

fn seen(name: &str, document: Value, times: &[(f64, bool)]) -> Vec<String> {
    let store = Store::new(name);
    let looks = times.iter().map(|&(s, reduced)| {
        json!({"call": "eval", "doc": DOC, "t": (s * FLICKS as f64) as i64, "pixels": true,
            "view": {"reduced_motion": reduced}})
    });
    let mut asked = common::scenario(&store.0, &[DOC], looks.collect());
    asked["docs"][DOC]["document"] = document;
    let answer = common::run(&asked);
    (0..times.len())
        .map(|i| common::frame_hash(&answer, i).to_string())
        .collect()
}

#[test]
fn a_3d_page_read_under_reduced_motion_shows_its_first_moment() {
    let looks = [(0.0, false), (1.0, false), (1.0, true)];
    let page = room("scene", &[DIM, BRIGHT, BRIGHT]);
    let [first, later, held] = &seen("held-scene", page, &looks)[..] else {
        panic!("three pictures");
    };
    assert_ne!(first, later);
    assert_eq!(held, first);
}

#[test]
fn a_3d_films_move_cuts_at_its_middle_under_reduced_motion() {
    let mut film = room("film", &[BRIGHT]);
    film["shots"] = json!({"in": {"camera": "cam", "start": "0s", "end": "2s", "move": "push",
        "target": [0, 1, 0], "orbit": {"azimuth": 0, "elevation": 5, "distance": 6}}});
    let looks = [
        (0.0, false),
        (0.5, false),
        (2.0, false),
        (0.5, true),
        (1.5, true),
    ];
    let [start, moving, end, before, after] = &seen("reduced-push", film, &looks)[..] else {
        panic!("five pictures");
    };
    assert_ne!(start, end);
    assert_ne!(start, moving);
    assert_eq!([before, after], [start, end]);
}
