use deep_canvas::registry::{BuildSet, Registry};
use deep_canvas::schedule::{default_view, Options, Scheduler, Session};
use deep_canvas_marks::modules::{data, look, marks2d, text, tokens};
use deep_canvas_marks::scene::Palette;
use deep_play::drawing::changes_next;
use serde_json::{json, Value};

const SECOND: i64 = 705_600_000;

fn changes(doc: &Value, at: &[i64]) -> Vec<Option<i64>> {
    let modules = [
        text(),
        look(),
        data(),
        marks2d(),
        deep_canvas_motion::module::module(),
    ];
    let sealed = modules
        .into_iter()
        .fold(Registry::new(BuildSet::R1), Registry::with)
        .seal()
        .expect("the modules seal");
    let palette: Palette = [
        ("ground", [255; 3]),
        ("ink", [0; 3]),
        ("accent", [0, 0, 255]),
    ]
    .map(|(role, color)| (role.to_string(), color))
    .into();
    let mut sched = Scheduler::new(&sealed, Options::default());
    let mut session = Session::new(0, tokens(&palette));
    let issues = session.load(&mut sched, doc);
    assert!(issues.is_empty(), "{issues:?}");
    let next = |t: &i64| {
        session.frame(&mut sched, *t, &default_view(doc));
        let issues = &session.report.issues;
        assert!(issues.is_empty(), "{issues:?}");
        changes_next(&sched, &session, *t)
    };
    at.iter().map(next).collect()
}

fn page(items: Value) -> Value {
    json!({"format": 1, "profile": "board", "title": "Page", "description": "A page.",
        "size": [80, 80], "transport": {"span": "10s", "frame_rate": [60, 1]},
        "layers": {"main": {"writer": "agent:t", "title": "Main", "order": "a0"}}, "items": items})
}

fn sprite(frames: &str) -> Value {
    let zero = json!({"dtype": "i32", "len": 1, "data": "AAAAAA=="});
    page(
        json!({"flame": {"id": "flame", "kind": "marks@1", "layer": "main", "name": "Flame",
        "order": "a0", "at": {"pos": [2, 2, 0]}, "params": {"mark": "image", "n": 1,
        "atlas": {"asset": "0".repeat(64), "cell": [4, 4], "margin": [0, 0], "separation": [0, 0]},
        "grid": {"shape": "square", "cell": [4, 4]},
        "columns": {"cx": zero, "cy": zero,
            "tile": {"dtype": "u16", "len": 1, "data": "AAA="},
            "flip": {"dtype": "u8", "len": 1, "data": "AA=="},
            "frames": {"dtype": "u8", "len": 1, "data": frames},
            "frame_rate": {"dtype": "str", "len": 1, "data": ["2"]}}}}}),
    )
}

fn swirl(streams: Value) -> Value {
    let mut params = json!({"fn": {"x": "-y", "y": "x"},
        "streams": {"starts": [[1, 0]], "step": 0.05, "time": 2}});
    for (name, value) in streams.as_object().into_iter().flatten() {
        params[name] = value.clone();
    }
    page(
        json!({"swirl": {"id": "swirl", "kind": "vector_field@1", "layer": "main",
        "name": "Swirl", "order": "a0", "params": params}}),
    )
}

#[test]
fn a_sprite_of_one_picture_is_at_rest_and_one_of_two_changes_when_it_turns() {
    let [one, two] = ["AQ==", "Ag=="].map(sprite);
    assert_eq!(changes(&one, &[0, SECOND]), [None, None]);
    let halves = [SECOND / 2, SECOND, 2 * SECOND + SECOND / 2].map(Some);
    let asked = [0, SECOND / 2, 2 * SECOND + SECOND / 3];
    assert_eq!(changes(&two, &asked), halves);
}

#[test]
fn stream_lines_change_at_each_moment_while_they_flow() {
    let flowing = swirl(json!({"flow": {"speed": 1}}));
    assert_eq!(changes(&flowing, &[0, SECOND]), [Some(1), Some(SECOND + 1)]);
    let timed = swirl(json!({"fn": {"x": "-y", "y": "x + s"}, "vars": {"s": "time"}}));
    assert_eq!(changes(&timed, &[SECOND]), [Some(SECOND + 1)]);
    let held = [json!({}), json!({"flow": {"speed": 0}})].map(swirl);
    assert_eq!(held.map(|doc| changes(&doc, &[SECOND])), [[None], [None]]);
}

#[test]
fn a_dot_that_follows_a_stream_rests_past_the_stream_s_end() {
    let mut followed = swirl(json!({}));
    followed["items"]["dot"] = json!({"id": "dot", "kind": "circle@1", "layer": "main",
        "name": "Dot", "order": "a1", "params": {"center": [0, 0], "r": 4}});
    followed["constraints"] = json!({"go": {"owner": "dot", "kind": "follow_stream",
        "vector_field": "swirl", "from": [2, 0], "speed": 1, "time_offset": 1}});
    let asked = [0, 2 * SECOND, 4 * SECOND];
    let next = [Some(SECOND), Some(2 * SECOND + 1), None];
    assert_eq!(changes(&followed, &asked), next);
}

#[test]
fn an_array_read_by_anything_on_the_page_changes_at_its_next_step() {
    let steps = json!([
        {"step": 0, "changed": [[0, 1]], "values": [[0, [2.0]]]},
        {"step": 3, "changed": [[0, 1]], "values": [[0, [3.0]]]}]);
    let array = json!({"type": "f64", "count": 1, "every": SECOND, "steps": steps});
    let mut told = page(
        json!({"tag": {"id": "tag", "kind": "text@1", "layer": "main",
        "name": "Tag", "order": "a0", "params": {"font": "body", "size": 8, "text": "Tag"}}}),
    );
    told["arrays"] = json!({"score.value": array});
    assert_eq!(
        changes(&told, &[0, SECOND, 3 * SECOND]),
        [Some(3 * SECOND), Some(3 * SECOND), None]
    );
}

fn seen_through(camera: Value, shots: Value) -> Value {
    let mut film = page(
        json!({"cam": {"id": "cam", "kind": "camera@1", "layer": "main",
        "name": "Camera", "order": "a0", "params": camera}}),
    );
    film["camera"] = json!("cam");
    film["shots"] = shots;
    film
}

fn flat() -> Value {
    json!({"projection": "orthographic", "target": [40, 40, 0], "view_width": 80})
}

fn shot(start: i64, end: i64, moves: &str) -> Value {
    let [start, end] = [start, end].map(|at| format!("{at}s"));
    json!({"start": start, "end": end, "camera": "cam", "move": moves, "target": [40, 40, 0],
        "view_width": 40})
}

#[test]
fn a_page_seen_through_a_shot_changes_while_the_shot_moves_and_where_the_next_begins() {
    let shots = json!({"in": shot(0, 2, "push"), "still": shot(3, 5, "hold")});
    let filmed = seen_through(flat(), shots);
    let mut by_another = filmed.clone();
    let cameras = &mut by_another["items"];
    cameras["second"] = cameras["cam"].clone();
    (cameras["second"]["id"], cameras["second"]["name"]) = (json!("second"), json!("Second"));
    cameras["cam"]["params"] = json!({"projection": "orthographic"});
    for shot in ["in", "still"] {
        by_another["shots"][shot]["camera"] = json!("second");
    }
    let asked = [0, SECOND, 2 * SECOND, 3 * SECOND, 5 * SECOND];
    let next = [
        Some(1),
        Some(SECOND + 1),
        Some(3 * SECOND),
        Some(5 * SECOND),
        None,
    ];
    for (whose, page) in [("its own", filmed), ("another", by_another)] {
        assert_eq!(changes(&page, &asked), next, "a shot of {whose} camera");
    }
}

#[test]
fn a_page_whose_shots_come_round_again_changes_where_the_first_begins_anew() {
    let mut filmed = seen_through(
        flat(),
        json!({"wide": shot(0, 1, "hold"), "near": shot(1, 2, "hold")}),
    );
    filmed["transport"] = json!({"span": "4s", "frame_rate": [60, 1], "loop": "wrap"});
    let asked = [0, SECOND, 3 * SECOND, 5 * SECOND];
    let next = [1, 2, 4, 6].map(|at| Some(at * SECOND));
    assert_eq!(changes(&filmed, &asked), next);
}

#[test]
fn a_page_whose_camera_is_kicked_changes_from_the_kick_on_until_it_dies_down() {
    let mut camera = flat();
    camera["kick"] = json!([{"at": ["1s"], "s": "0.5s"}]);
    let filmed = seen_through(camera, json!({"still": shot(0, 4, "hold")}));
    let half = SECOND / 2;
    let asked = [0, 2 * half, 3 * half, 8 * half];
    let next = [Some(2 * half), Some(2 * half + 1), Some(8 * half), None];
    assert_eq!(changes(&filmed, &asked), next);
}

#[test]
fn a_page_its_picture_shows_as_it_lies_rests_whatever_its_shots_do() {
    let straight_on = json!({"projection": "perspective", "position": [40, 40, 100], "target": [40, 40, 0], "fov": 40});
    let mut push = shot(0, 2, "push");
    push.as_object_mut().expect("a shot").remove("view_width");
    let filmed = seen_through(straight_on, json!({"in": push}));
    assert_eq!(changes(&filmed, &[0, SECOND]), [None, None]);
}
