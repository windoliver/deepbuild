use deep_canvas_motion::eval::{frame_with, Validity};
use deep_canvas_motion::program::Program;
use serde_json::{json, Map, Value};

const SECOND: i64 = 705_600_000;

fn item(kind: &str, parent: Option<&str>, params: Value) -> Value {
    json!({"kind": kind, "layer": "main", "order": "a0", "parent": parent, "params": params})
}

fn card(parent: &str) -> Value {
    item("rect@1", Some(parent), json!({"box": [0, 0, 4, 4]}))
}

fn echo(lag: &str) -> Value {
    json!({"echo": {"copies": 1, "lag": lag, "decay": 0.5}})
}

fn turning(parent: &str) -> Value {
    let keys = json!([{"t": "0s", "show": "one"}, {"t": "0.5s", "show": "two"}]);
    item("group@1", Some(parent), json!({"flip": {"keys": keys}}))
}

fn stays_right(what: &str, items: Value, more: Value) {
    let drawn = frames_drawn(what, items, more);
    assert!((2..40).contains(&drawn), "{what}: {drawn} frames drawn");
}

fn frames_drawn(what: &str, items: Value, more: Value) -> usize {
    let mut page = json!({"format": 1, "id": "d", "profile": "film", "size": [100, 100],
        "layers": {"main": {"writer": "a", "order": "a0"}},
        "transport": {"span": "4s", "frame_rate": [10, 1]}, "items": items});
    let page = page.as_object_mut().unwrap();
    page.extend(more.as_object().unwrap().clone());
    let program = Program::compile(page).ok().unwrap();
    let mut state = program.state();
    let mut held: Option<(Map<String, Value>, i64)> = None;
    let mut drawn = 0;
    for tenth in 0..40 {
        let t = tenth * SECOND / 10;
        let frame = frame_with(page, &program, t, Validity::Full, &mut state);
        if held.as_ref().is_none_or(|(_, until)| t >= *until) {
            held = Some((frame.items, frame.valid_until.unwrap_or(i64::MAX)));
            drawn += 1;
            continue;
        }
        let shown = &held.as_ref().unwrap().0;
        assert_eq!(*shown, frame.items, "{what}, at {tenth} tenths");
    }
    drawn
}

#[test]
fn a_frame_holds_only_while_nothing_an_echo_repeats_has_changed() {
    let turned = |lag: &str| {
        json!({"g": item("group@1", None, echo(lag)), "f": turning("g"),
            "one": card("f"), "two": card("f")})
    };
    stays_right("a turn", turned("1s"), json!({}));
    stays_right("a turn ahead", turned("-0.3s"), json!({}));
    let mut twice = turned("0.3s");
    twice["g"]["parent"] = json!("over");
    twice["over"] = item("group@1", None, echo("1s"));
    stays_right("a turn in an echo in an echo", twice, json!({}));
    let mut unseen = item("group@1", None, echo("1s"));
    unseen["visible"] = json!(false);
    let keys = json!({"a": {"t": "0.5s", "value": true}});
    let shows = json!({"target": "items/g/visible", "type": "bool", "keys": keys});
    let shows = json!({"channels": {"shows": shows}});
    let unseen = json!({"g": unseen, "one": card("g")});
    stays_right("an echo that a channel shows", unseen, shows);
    let rows = json!({"from": {"list": "markers.cue"}, "columns": {"x": "flick"}});
    let chart = json!({"mark": "point", "rows": rows});
    let chart =
        json!({"g": item("group@1", None, echo("1s")), "c": item("marks@1", Some("g"), chart)});
    let cue = |t: &str| json!({"t": t, "kind": "cue", "payload": {}});
    let cues = json!({"markers": {"a": cue("0s"), "b": cue("0.3s")}});
    stays_right("a landing", chart, cues);
}

#[test]
fn a_frame_holds_only_once_the_trail_in_it_has_run_out() {
    let keys = json!({"a": {"t": "0s", "value": 0}, "b": {"t": "0.5s", "value": 40}});
    let moves = json!({"target": "items/dot/at/pos/0", "type": "f32", "keys": keys});
    let moves = json!({"channels": {"moves": moves}});
    let dot = item("circle@1", None, json!({"center": [0, 0], "r": 4}));
    for window in [json!("span"), json!({"whole": {"from": "0s"}})] {
        let trail = json!({"of": "dot", "span": 0.4, "window": window});
        let trail = item("path@1", None, json!({"d": "M 0 0", "trail": trail}));
        let page = json!({"dot": dot, "trail": trail});
        stays_right(&format!("a trail over {window}"), page, moves.clone());
    }
}

#[test]
fn a_page_goes_on_while_something_on_it_reads_a_hidden_band_that_drifts() {
    let mut band = item(
        "group@1",
        None,
        json!({"parallax": {"rate": [1, 1], "drift": [20, 0]}}),
    );
    band["visible"] = json!(false);
    let shape = item("path@1", Some("band"), json!({"d": "M 0 0 L 9 0 L 9 9 Z"}));
    let mask = json!({"shape": "shape", "applies_to": "children"});
    let masked = json!({"band": band, "shape": shape, "mask": item("mask@1", None, mask),
        "one": card("mask")});
    let mut beside = item("rect@1", None, json!({"box": [0, 0, 4, 4]}));
    beside["at"] = json!({"place": {"beside": "one", "side": "e"}});
    let beside = json!({"band": band, "one": card("band"), "two": beside});
    for (what, items) in [("a mask's shape", masked), ("a card's place", beside)] {
        assert_eq!(frames_drawn(what, items, json!({})), 40, "{what}");
    }
}

#[test]
fn a_page_with_nothing_left_to_change_is_drawn_no_more() {
    let dot = item("circle@1", None, json!({"center": [0, 0], "r": 4}));
    let trail = json!({"of": "dot", "window": {"since": {"on": {"list": "markers.cue"}}}});
    let trail = item("path@1", None, json!({"d": "M 0 0", "trail": trail}));
    let followed = json!({"dot": dot, "trail": trail});
    let cue = json!({"markers": {"m": {"t": "0.5s", "kind": "cue", "payload": {}}}});
    let drifts = json!({"parallax": {"rate": [1, 1], "drift": [20, 0]}});
    let band = |parent: Option<&str>| item("group@1", parent, drifts.clone());
    let mut shut = item("group@1", None, json!({}));
    shut["visible"] = json!(false);
    let keys = json!([{"t": "0s", "show": "band"}, {"t": "0.1s", "show": "two"}]);
    let turns = item("group@1", None, json!({"flip": {"keys": keys}}));
    let in_shut = json!({"g": shut, "band": band(Some("g")), "one": card("band")});
    let away = json!({"g": turns, "band": band(Some("g")), "one": card("band"), "two": card("g")});
    let ink = json!({"fill": {"role": "ink"}});
    let label = json!({"text": "hill", "role": "title", "font": "body", "paint": ink});
    let dots = json!({"mark": "point", "encode": {"x": {"column": "x"}}});
    let mut words = json!({"g": in_shut["g"], "band": in_shut["band"],
        "label": item("text@1", None, label), "dots": item("marks@1", None, dots),
        "frame": item("frame@1", None, json!({"layout": "row"}))});
    for word in ["hill", "title", "body", "ink", "point", "x", "row"] {
        words[word] = card("band");
    }
    let still = json!({});
    for (what, items, more) in [
        ("a trail on a dot that stands still", followed.clone(), cue),
        ("a trail whose cue never comes", followed, still.clone()),
        ("a band in a hidden group", in_shut, still.clone()),
        (
            "a band whose cards are named like words",
            words,
            still.clone(),
        ),
        ("a band turned away", away, still.clone()),
        (
            "a band that holds nothing",
            json!({"band": band(None), "dot": dot}),
            still,
        ),
    ] {
        let drawn = frames_drawn(what, items, more);
        assert!(drawn <= 3, "{what}: {drawn} frames drawn");
    }
}
