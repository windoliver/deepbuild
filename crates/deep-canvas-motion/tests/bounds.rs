//! Issue #490: a hard range checks every driver against its bound, and a channel's bound holds
//! every value its keys and modifiers give, or is left unsettled.

use deep_canvas_motion::program::{channel_bound, Program};
use serde_json::{json, Map, Value};

fn doc(extra: Value) -> Map<String, Value> {
    let mut d = json!({
        "transport": {"span": "1s"},
        "items": {"a": {"id": "a", "kind": "rect@1", "params": {"box": [0, 0, 4, 4]}, "at": {"pos": [0, 0, 0]}}},
    });
    for (k, v) in extra.as_object().unwrap() {
        d[k] = v.clone();
    }
    let Value::Object(d) = d else { unreachable!() };
    d
}

#[test]
fn a_driver_of_the_six_functions_is_held_to_its_range() {
    let d = doc(json!({
        "channels": {"x": {"target": "items/a/at/pos/1", "keys": {"k0": {"t": "0s", "value": 0}, "k1": {"t": "1s", "value": 1}}}},
        "drivers": {"d": {"target": "items/a/at/pos/0", "expr": "x * 1000", "vars": {"x": "items/a/at/pos/1"}, "range": [0, 1]}},
    }));
    let r = Program::compile(&d).expect_err("x * 1000 reaches 1000, outside [0, 1]");
    assert_eq!(r.code, "out_of_range");
    assert!(r.path.contains("drivers/d"), "{}", r.path);
}

#[test]
fn a_catmull_rom_channel_has_no_settled_bound() {
    let keys = json!({"k0": {"t": "0s", "value": 0, "interp": "catmull_rom"}, "k1": {"t": "0.3s", "value": 1, "interp": "catmull_rom"},
                      "k2": {"t": "0.6s", "value": 1, "interp": "catmull_rom"}, "k3": {"t": "1s", "value": 0}});
    let p = Program::compile(&doc(
        json!({"channels": {"c": {"target": "items/a/at/pos/0", "keys": keys}}}),
    ))
    .unwrap();
    assert_eq!(channel_bound(&p.motion.channels[0]), None);
}

#[test]
fn a_pulse_with_a_negative_influence_reaches_below() {
    let c = json!({"c": {"target": "items/a/at/pos/0", "keys": {"k0": {"t": "0s", "value": 0, "interp": "hold"}},
        "modifiers": [{"pulse": {"at": "0s", "span": "1s", "amount": 10, "shape": "there_and_back"}, "influence": -1}]}});
    let p = Program::compile(&doc(json!({"channels": c}))).unwrap();
    let (lo, hi) = channel_bound(&p.motion.channels[0]).unwrap();
    assert!(lo <= -10.0 && hi >= 0.0, "[{lo}, {hi}]");
}

#[test]
fn time_past_the_span_reads_the_span() {
    let d = doc(
        json!({"drivers": {"d": {"target": "items/a/at/pos/0", "expr": "t * 10", "vars": {"t": "time"}, "range": [0, 10]}}}),
    );
    let p = Program::compile(&d).unwrap();
    let mut s = p.state();
    p.evaluate(
        2 * 705_600_000,
        deep_canvas_motion::eval::Validity::Full,
        &mut s,
    );
    let (pos, _) = p.item_values(&s, "a").unwrap();
    assert_eq!(pos[0], 10.0);
}

#[test]
fn limits_written_max_below_min_are_refused() {
    let c = json!({"c": {"target": "items/a/at/pos/0", "keys": {"k0": {"t": "0s", "value": 0, "interp": "hold"}},
        "modifiers": [{"limits": {"min": 1, "max": 0}}]}});
    let r = Program::compile(&doc(json!({"channels": c}))).expect_err("min 1 is above max 0");
    assert_eq!(r.code, "out_of_range");
    assert_eq!(r.path, "channels/c/modifiers/0/limits/min");
}

#[test]
fn a_control_range_written_high_to_low_is_refused() {
    let d = doc(json!({
        "controls": {"k": {"kind": "slider", "class": "document", "label": "K", "range": [10, 0], "default": 0}},
        "drivers": {"d": {"target": "items/a/at/pos/0", "expr": "k", "vars": {"k": "controls/k/value"}}},
    }));
    let r = Program::compile(&d).expect_err("range [10, 0] has its low end above its high end");
    assert_eq!(r.code, "out_of_range");
    assert_eq!(r.path, "controls/k/range");
}

fn opened(extra: Value) -> Program {
    let mut d = doc(json!({
        "transport": {"span": "20s"},
        "controls": {"next": {"kind": "press", "class": "document", "label": "Next", "role": "button"}},
        "track": [{"t": 705_600_000, "seq": 0, "control": "next", "value": true}],
    }));
    for (k, v) in extra.as_object().unwrap() {
        d.insert(k.clone(), v.clone());
    }
    Program::compile(&d).unwrap()
}

fn bound_of(p: &Program, k: &str, lo: f64, hi: f64) -> deep_canvas::interval::Iv {
    let slot = p
        .slot_of("a", &["at".into(), "pos".into(), k.into()])
        .unwrap();
    p.slot_bound_over(slot, deep_canvas::interval::Iv::new(lo, hi))
        .unwrap()
}

#[test]
fn a_since_long_past_its_press_settles_inside_a_late_window() {
    let p = opened(
        json!({"drivers": {"open": {"target": "items/a/at/pos/1", "expr": "min(180, 150 * since(n))",
        "vars": {"n": {"list": "input.next"}}, "fallback": 0}}}),
    );
    let late = bound_of(&p, "1", 3.0, 4.0);
    assert!(
        late.lo == 180.0 && late.hi == 180.0,
        "2 s after the press the angle is 180: {late:?}"
    );
    let opening = bound_of(&p, "1", 1.2, 1.4);
    assert!(
        opening.lo > 20.0 && opening.hi < 70.0,
        "0.2–0.4 s after the press: {opening:?}"
    );
}

#[test]
fn a_driver_reading_a_driven_slot_takes_that_drivers_bound() {
    let p = opened(json!({"drivers": {
        "open": {"target": "items/a/at/pos/1", "expr": "min(180, 150 * since(n))", "vars": {"n": {"list": "input.next"}}, "fallback": 0},
        "rise": {"target": "items/a/at/pos/0", "expr": "0.1 + (180 - a) * 0.01", "vars": {"a": "items/a/at/pos/1"}, "fallback": 2.0}}}));
    let late = bound_of(&p, "0", 3.0, 4.0);
    assert!(
        (late.lo - 0.1).abs() < 1e-12 && (late.hi - 0.1).abs() < 1e-12,
        "{late:?}"
    );
    let whole = bound_of(&p, "0", 0.0, 20.0);
    assert!(
        whole.lo >= 0.1 - 1e-12 && whole.hi <= 1.9 + 1e-12,
        "{whole:?}"
    );
}

fn driven_x(controls: Value, track: Value, times: &[i64]) -> Vec<f64> {
    let d = doc(json!({
        "transport": {"span": "20s"},
        "controls": controls,
        "track": track,
        "drivers": {"d": {"target": "items/a/at/pos/0", "expr": "k * 10", "vars": {"k": "controls/k/value"}}},
    }));
    let p = Program::compile(&d).expect("a driver reads a toggle's and a press's value");
    let mut state = p.state();
    times
        .iter()
        .map(|&t| {
            let f = deep_canvas_motion::eval::frame_with(
                &d,
                &p,
                t,
                deep_canvas_motion::eval::Validity::Full,
                &mut state,
            );
            f.items["a"]["at"]["pos"][0].as_f64().expect("a number")
        })
        .collect()
}

#[test]
fn a_driver_reads_a_toggle_as_its_option_index_and_a_press_as_its_value_while_down() {
    const S: i64 = 705_600_000;
    let toggle =
        json!({"k": {"kind": "toggle", "class": "document", "label": "K", "default": false}});
    let flips = json!([{"t": S, "seq": 0, "control": "k", "value": true}, {"t": 3 * S, "seq": 0, "control": "k", "value": false}]);
    assert_eq!(
        driven_x(toggle, flips, &[S / 2, 2 * S, 4 * S]),
        [0.0, 10.0, 0.0]
    );
    let press =
        json!({"k": {"kind": "press", "class": "document", "label": "K", "keys": {"Enter": 2}}});
    let down = json!([{"t": S, "seq": 0, "control": "k", "value": 2}, {"t": 3 * S, "seq": 0, "control": "k", "value": 0}]);
    assert_eq!(
        driven_x(press, down, &[S / 2, 2 * S, 4 * S]),
        [0.0, 20.0, 0.0]
    );
}

#[test]
fn channels_on_the_same_field_of_two_items_the_program_does_not_hold_are_two_writers_of_nothing() {
    let d = doc(json!({
        "channels": {
            "x": {"target": "items/ghost_x/at/scale/1", "type": "f32", "keys": {"k0": {"t": "0s", "value": 0}, "k1": {"t": "1s", "value": 1}}},
            "y": {"target": "items/ghost_y/at/scale/1", "type": "f32", "keys": {"k0": {"t": "0s", "value": 1}, "k1": {"t": "1s", "value": 2}}},
        },
    }));
    Program::compile(&d).expect("two items' fields are two slots, not one with two writers");
}

#[test]
fn a_driver_reading_a_baked_output_is_bounded_by_what_it_takes_in_the_window() {
    for (linear, turning) in [(false, (0.8, 0.8)), (true, (0.56, 0.74))] {
        let steps = json!([{"step": 0, "values": [[0, [5]]]}, {"step": 20, "values": [[0, [8]]]}, {"step": 40, "values": [[0, [90]]]}]);
        let p = opened(json!({
            "arrays": {"rules.x": {"type": "i32", "count": 1, "every": 70_560_000, "linear": linear, "steps": steps}},
            "drivers": {"d": {"target": "items/a/at/pos/0", "expr": "x / 10", "vars": {"x": "rules.x[0]"}}}}));
        for ((from, to), due) in [((1.0, 3.0), (0.5, 0.8)), ((2.02, 2.08), turning)] {
            let b = bound_of(&p, "0", from, to);
            assert!(
                (b.lo - due.0).abs() < 1e-6 && (b.hi - due.1).abs() < 1e-6,
                "linear {linear}, {from} s to {to} s: {b:?}, not {due:?}"
            );
        }
    }
}
