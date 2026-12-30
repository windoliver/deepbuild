use super::*;

#[test]
fn a_range_written_high_to_low_is_refused() {
    let doc = json!({"controls": {"gain": {"kind": "slider", "range": [1, 0]}}});
    let key = json!({"op": "key", "control": "gain", "key": "ArrowRight", "t": 0});
    let refusal = Session::new(
        &doc,
        [640.0, 360.0],
        (60, 1),
        false,
        Planted::default(),
        &[],
    )
    .and_then(|mut s| s.op(key.as_object().expect("an op")))
    .err();
    assert_eq!(
        refusal,
        Some(refused("out_of_range", "controls/gain/range"))
    );
}

#[test]
fn holders_names_the_controls_a_key_reaches_and_no_other() {
    let doc = json!({"controls": {
        "speed": {"kind": "slider"},
        "sound": {"kind": "toggle", "keys": {"m": "toggle"}},
        "go": {"kind": "press"},
    }});
    let s = Session::new(
        &doc,
        [640.0, 360.0],
        (60, 1),
        false,
        Planted::default(),
        &[],
    )
    .unwrap();
    assert_eq!(s.holders("m", &[]), ["sound"]);
    assert_eq!(s.holders("ArrowRight", &["alt"]), ["speed"]);
    assert_eq!(s.holders(" ", &[]), ["sound", "go"]);
    assert_eq!(s.holders("j", &[]), [] as [&str; 0]);
}

fn slid(last: Value, locked: bool) -> Vec<Value> {
    let doc = json!({"size": [640, 360],
        "controls": {"gain": {"kind": "slider", "class": "document", "range": [0, 1], "default": 0.2,
            "handle": {"item": "knob", "along": "x", "travel": 200}},
            "moves": {"kind": "actions", "class": "document", "look": {},
                "actions": {"fire": {"keys": ["KeyF"]}}}},
        "items": {"knob": {"kind": "test.rect@1", "params": {"w": 20, "h": 20}, "at": {"pos": [100, 100, 0]}}}});
    let mut s = Session::new(
        &doc,
        [640.0, 360.0],
        (60, 1),
        false,
        Planted::default(),
        &[],
    )
    .unwrap();
    let pointer = |phase: &str, x: f64, t: i64| json!({"op": "pointer", "phase": phase, "at": [x, 110], "t": t, "mods": []});
    let began = [pointer("down", 150.0, 100), pointer("move", 213.0, 200)];
    let later = [pointer("move", 290.0, 400), pointer("up", 290.0, 500)];
    for op in &began {
        s.op(op.as_object().unwrap()).unwrap();
    }
    if locked {
        assert!(s.lock_look("primary"));
    }
    s.op(last.as_object().unwrap()).unwrap();
    for op in &later {
        s.op(op.as_object().unwrap()).unwrap();
    }
    s.track.entries().iter().map(Entry::to_json).collect()
}

#[test]
fn a_drag_ends_where_it_stood_when_input_left_and_later_motion_writes_nothing() {
    let entries = slid(
        json!({"op": "input_leaves", "cause": "card", "t": 300}),
        false,
    );
    let [entry] = &entries[..] else {
        panic!("one entry, not {entries:?}");
    };
    let samples = entry["samples"].as_array().unwrap();
    assert_eq!((&entry["t"], &entry["serial"]), (&json!(100), &json!(1)));
    assert_eq!(samples.last().unwrap()["t"], 300);
    assert_eq!(samples.last().unwrap()["value"], samples[1]["value"]);
    assert_eq!(entry["value"], samples[1]["value"]);
    assert_ne!(entry["value"], json!(0.2));
}

#[test]
fn escape_in_a_drag_puts_back_the_value_it_began_with_in_one_entry() {
    let entries = slid(
        json!({"op": "key", "control": "gain", "key": "Escape", "t": 300}),
        false,
    );
    let [entry] = &entries[..] else {
        panic!("one entry, not {entries:?}");
    };
    let samples = entry["samples"].as_array().unwrap();
    assert_eq!(entry["value"], json!(0.2));
    assert_eq!(
        (samples.len(), &samples[2]),
        (3, &json!({"t": 300, "value": 0.2}))
    );
}

#[test]
fn escape_ends_the_pointer_lock_before_it_ends_a_drag() {
    let escape = json!({"op": "key", "code": "Escape", "phase": "down", "t": 300});
    let entries = slid(escape, true);
    let [entry] = &entries[..] else {
        panic!("one entry, not {entries:?}");
    };
    let last = entry["samples"].as_array().unwrap().last().unwrap();
    assert!(last["t"].as_i64() >= Some(400), "{entry}");
    assert_ne!(entry["value"], json!(0.2));
}
