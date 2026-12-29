use deep_canvas_motion::eval::{frame_with, Validity};
use deep_canvas_motion::input::Entry;
use deep_canvas_motion::program::{Options, Program};
use serde_json::{json, Value};

const S: i64 = 705_600_000;
const STEP: i64 = S / 60;

fn held(value: Value, ty: &str, target: &str) -> Value {
    json!({"channels": {"v": {"target": target, "type": ty, "keys": {"a": {"t": "0s", "value": value}}}}})
}

fn state_array(changes: &[(i64, i64)]) -> Value {
    let steps: Vec<Value> = changes
        .iter()
        .map(|(step, v)| json!({"step": step, "changed": [[0, 1]], "values": [[0, [v]]]}))
        .collect();
    json!({"type": "i32", "count": 1, "every": STEP, "linear": false, "steps": steps})
}

fn table(changes: &[(i64, i64)]) -> Value {
    let case = |clip: &str, case: i64| {
        json!({"clip": clip, "slots": {"s": "dot"}, "start": "0s", "blend": "mix",
            "switch": {"on": "rules.state", "case": case, "span": "0.2s", "ease": "linear"}})
    };
    let mut clips = serde_json::Map::new();
    for (id, x, shown) in [
        ("idle", 100, false),
        ("walk", 200, false),
        ("jump", 300, true),
    ] {
        let mut c = held(json!(x), "f32", "slot:s/at/pos/0");
        c["span"] = json!("10s");
        c["slots"] = json!({"s": {"type": "rect@1", "required": true}});
        c["channels"]["shown"] =
            held(json!(shown), "bool", "slot:s/adjust/invert")["channels"]["v"].clone();
        clips.insert(id.into(), c);
    }
    json!({
        "format": 1, "id": "s1059", "profile": "film", "size": [100, 100], "layers": {"main": {"order": "a0"}},
        "transport": {"span": "10s"},
        "items": {"dot": {"id": "dot", "kind": "rect@1", "layer": "main", "at": {"pos": [500, 0, 0]},
            "adjust": {"invert": false}, "params": {"box": [0, 0, 1, 1]}}},
        "clips": clips,
        "placements": {"idle": case("idle", 0), "walk": case("walk", 1), "jump": case("jump", 2)},
        "arrays": {"rules.state": state_array(changes)},
    })
}

fn chosen_by_control(doc: &mut Value) {
    let names = ["idle", "walk", "jump"];
    for (k, name) in names.iter().enumerate() {
        let switch = &mut doc["placements"][name]["switch"];
        switch.as_object_mut().expect("a switch").remove("on");
        switch["control"] = json!("go");
        switch["case"] = json!(names[k]);
        switch["ease"] = json!("smoothstep");
    }
    doc["controls"] = json!({"go": {"kind": "choice", "options": names, "default": "walk"}});
}

fn entry(step: i64, seq: i64, value: &str) -> Entry {
    Entry {
        t: step * STEP,
        seq,
        control: "go".into(),
        value: json!(value),
        player: 1,
    }
}

fn at_steps(doc: &Value, steps: &[i64]) -> Vec<(f64, Value)> {
    at_steps_with(doc, Vec::new(), steps)
}

fn at_steps_with(doc: &Value, input: Vec<Entry>, steps: &[i64]) -> Vec<(f64, Value)> {
    let doc = doc.as_object().expect("an object");
    let options = Options {
        input,
        ..Options::default()
    };
    let program = Program::compile_with(doc, options).expect("the document reads");
    let mut state = program.state();
    steps
        .iter()
        .map(|&k| {
            let f = frame_with(doc, &program, k * STEP, Validity::Full, &mut state);
            let dot = &f.items["dot"];
            (
                dot["at"]["pos"][0].as_f64().expect("x"),
                dot["adjust"]["invert"].clone(),
            )
        })
        .collect()
}

#[test]
fn a_second_change_inside_the_fade_freezes_the_mix_in_flight_and_fades_it_out_as_one() {
    let mut doc = table(&[(0, 1)]);
    chosen_by_control(&mut doc);
    let track = vec![entry(300, 0, "jump"), entry(306, 1, "idle")];
    let got = at_steps_with(&doc, track, &[309]);
    let (idle, jump) = (0.15625, 0.5);
    let want = 500.0
        + idle * (100.0 - 500.0)
        + (1.0 - idle) * (1.0 - jump) * (200.0 - 500.0)
        + (1.0 - idle) * jump * (300.0 - 500.0);
    assert!(
        (got[0].0 - want).abs() < 1e-6,
        "{} against {want}",
        got[0].0
    );
}

#[test]
fn a_switch_on_a_logic_array_cross_fades_linearly_from_the_change_step() {
    let doc = table(&[(0, 1), (300, 2)]);
    let got = at_steps(&doc, &[299, 300, 306, 312]);
    let xs: Vec<f64> = got.iter().map(|g| g.0).collect();
    let want = [200.0, 200.0, 250.0, 300.0];
    for (g, w) in xs.iter().zip(want) {
        assert!((g - w).abs() < 1e-6, "{xs:?} against {want:?}");
    }
}

#[test]
fn a_bool_channel_takes_the_newest_state_from_the_flick_of_the_change() {
    let doc = table(&[(0, 1), (300, 2), (306, 0)]);
    let got = at_steps(&doc, &[299, 300, 305, 306]);
    let shown: Vec<Value> = got.into_iter().map(|g| g.1).collect();
    assert_eq!(
        shown,
        vec![json!(false), json!(true), json!(true), json!(false)]
    );
}
