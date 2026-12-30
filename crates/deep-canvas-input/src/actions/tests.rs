use super::*;

const STEP: i64 = deep_canvas::grammar::FLICKS_PER_SECOND / 60;

fn written(count: usize, steps: &[(i64, usize, i64)]) -> Value {
    let steps: Vec<Value> = steps
        .iter()
        .map(|(step, at, value)| json!({"step": step, "changed": [[at, at + 1]], "values": [[at, [value]]]}))
        .collect();
    json!({"type": "i32", "count": count, "every": STEP, "linear": false, "steps": steps})
}

fn piece(control: Value, arrays: Value) -> Value {
    json!({
        "items": {"rules": {"kind": "logic@1", "params": {"step_rate": 60, "reads": ["moves"],
            "writes": {"mode": {"type": "i32", "count": 1}, "bindings": {"type": "i32", "count": 8}}}}},
        "controls": {"moves": control},
        "arrays": arrays,
    })
}

fn rebindable() -> Value {
    json!({"kind": "actions", "bindings": "rules.bindings",
        "actions": {"jump": {"keys": ["KeyW"], "pad": ["south"]}, "fire": {"keys": ["KeyF"]}}})
}

fn values(wrote: &[Wrote]) -> Vec<Value> {
    wrote.iter().map(|w| w.value.clone()).collect()
}

#[test]
fn a_stick_that_changes_twice_in_one_step_writes_the_second_change_at_the_next_step() {
    let doc = piece(
        json!({"kind": "actions", "sticks": {"left": {}}}),
        json!({}),
    );
    let mut live = Live::of(&doc);
    let tilt = |x: f64| Reading::Stick {
        stick: 0,
        raw: [x, 0.0],
    };
    let first = live.pad(&doc, &tilt(0.5), 10 * STEP, 1);
    assert_eq!(values(&first), [json!({"stick": "left", "x": 32, "y": 0})]);
    assert_eq!(live.pad(&doc, &tilt(1.0), 10 * STEP + 5, 2), []);
    assert_eq!(live.due(10 * STEP + 9), []);
    let next = live.due(11 * STEP + 3);
    assert_eq!(values(&next), [json!({"stick": "left", "x": 64, "y": 0})]);
    assert_eq!((next[0].t, next[0].serial), (11 * STEP, 2));
    assert_eq!(live.pad(&doc, &tilt(0.5), 12 * STEP, 3).len(), 1);
    assert_eq!(live.pad(&doc, &tilt(1.0), 12 * STEP + 1, 4), []);
    assert_eq!(live.pad(&doc, &tilt(0.5), 12 * STEP + 2, 5), []);
    assert_eq!(live.due(14 * STEP), []);
    assert_eq!(live.pad(&doc, &tilt(0.75), 14 * STEP + 1, 6), []);
    assert_eq!(live.due(15 * STEP), []);
    let at_its_step = live.pad(&doc, &tilt(1.0), 15 * STEP, 7);
    assert_eq!(
        values(&at_its_step),
        [json!({"stick": "left", "x": 64, "y": 0})]
    );
    assert_eq!((at_its_step[0].t, at_its_step[0].serial), (15 * STEP, 7));
}

#[test]
fn a_chord_of_two_keys_fires_when_its_last_key_goes_down_and_the_longer_chord_wins() {
    let control = json!({"kind": "actions", "actions": {
        "walk": {"keys": ["KeyW"]}, "run": {"keys": ["ShiftLeft+KeyW"]}}});
    let doc = piece(control, json!({}));
    let mut live = Live::of(&doc);
    assert_eq!(
        values(&live.key(&doc, "KeyW", true, 0, 1)),
        [json!({"action": 1, "repeat": 0})]
    );
    assert_eq!(live.key(&doc, "KeyW", true, 1, 2), []);
    assert_eq!(live.key(&doc, "KeyW", false, 2, 3), []);
    assert_eq!(live.key(&doc, "ShiftLeft", true, 3, 4), []);
    assert_eq!(
        values(&live.key(&doc, "KeyW", true, 4, 5)),
        [json!({"action": 0, "repeat": 0})]
    );
}

#[test]
fn a_button_held_past_its_delay_repeats_at_steps_until_it_is_let_go() {
    let control = json!({"kind": "actions",
        "actions": {"fire": {"pad": ["south"], "key_repeat": {"delay": 0.05, "rate": 20}}}});
    let doc = piece(control, json!({}));
    let mut live = Live::of(&doc);
    let south = |down| Reading::Button {
        button: "south",
        down,
    };
    assert_eq!(live.pad(&doc, &south(true), 60 * STEP + 7, 1).len(), 1);
    let held = live.pad(&doc, &south(false), 70 * STEP, 2);
    assert_eq!(
        values(&held),
        [
            json!({"action": 0, "repeat": 1}),
            json!({"action": 0, "repeat": 2}),
            json!({"action": 0, "repeat": 3})
        ]
    );
    assert_eq!(
        held.iter().map(|w| w.t / STEP).collect::<Vec<_>>(),
        [64, 67, 70]
    );
    assert_eq!(live.due(90 * STEP), []);
}

#[test]
fn a_toggled_sprint_releases_at_the_next_press_and_an_untoggled_one_at_its_let_go() {
    let control = |toggle: Value| {
        json!({"kind": "actions", "toggle": toggle,
            "actions": {"sprint": {"keys": ["ShiftLeft"], "release": true}}})
    };
    let run = |slot: i64, planted: Option<&str>| {
        let arrays = json!({"rules.toggle": written(1, &[(0, 0, slot)])});
        let doc = piece(control(json!("rules.toggle")), arrays);
        let mut live = Live::of(&doc).planted(planted);
        let mut out = live.key(&doc, "ShiftLeft", true, 100 * STEP, 1);
        out.extend(live.key(&doc, "ShiftLeft", false, 110 * STEP, 2));
        out.extend(live.key(&doc, "ShiftLeft", true, 300 * STEP, 3));
        out.iter()
            .map(|w| (w.t / STEP, w.value.clone()))
            .collect::<Vec<_>>()
    };
    let (press, release) = (json!({"action": 0, "repeat": 0}), json!({"release": 0}));
    assert_eq!(run(1, None), [(100, press.clone()), (300, release.clone())]);
    assert_eq!(
        run(0, None),
        [
            (100, press.clone()),
            (110, release.clone()),
            (300, press.clone())
        ]
    );
    assert_eq!(
        run(1, Some(PLANTED[3])),
        [(100, press), (110, release.clone()), (300, release)]
    );
}

#[test]
fn a_toggle_of_none_is_no_toggle_and_the_check_takes_it() {
    let control = json!({"kind": "actions", "toggle": "none",
        "actions": {"sprint": {"keys": ["ShiftLeft"], "release": true}}});
    let doc = piece(control, json!({}));
    assert_eq!(check(&doc, &[]).len(), 0);
    let mut live = Live::of(&doc);
    let mut out = live.key(&doc, "ShiftLeft", true, 100 * STEP, 1);
    out.extend(live.key(&doc, "ShiftLeft", false, 110 * STEP, 2));
    assert_eq!(out.len(), 2);
}

#[test]
fn a_rebind_moves_the_key_from_its_step_on_and_a_conflict_keeps_the_declared_chord() {
    let k = crate::keys::key_code("KeyK").unwrap_or(0);
    let arrays =
        json!({"rules.bindings": written(8, &[(100, 4, i64::from(k)), (200, 0, i64::from(k))])});
    let doc = piece(rebindable(), arrays);
    let spec = &controls(&doc)[0];
    let keys = |t: i64, action: usize| {
        spec.table(&doc, t)
            .chords(action)
            .cloned()
            .collect::<Vec<_>>()
    };
    assert_eq!(
        keys(99 * STEP, 1),
        [Bound::Key("KeyW".into()), Bound::Pad("south".into())]
    );
    assert_eq!(
        keys(100 * STEP, 1),
        [Bound::Key("KeyK".into()), Bound::Pad("south".into())]
    );
    assert_eq!(keys(300 * STEP, 0), [Bound::Key("KeyF".into())]);
    assert_eq!(spec.table(&doc, 199 * STEP).refused, []);
    let refused = spec.table(&doc, 300 * STEP).refused;
    assert_eq!(
        refused,
        [Refused {
            step: 200,
            actions: [0, 1],
            code: k
        }]
    );
    let raised = raised_at(&doc, 300 * STEP);
    assert_eq!(raised.len(), 1);
    assert_eq!(
        (&raised[0]["code"], &raised[0]["step"]),
        (&json!(BAD_BINDING), &json!(200))
    );
    assert_eq!(raised[0]["actions"], json!(["fire", "jump"]));
    let mut live = Live::of(&doc);
    assert_eq!(live.key(&doc, "KeyW", true, 150 * STEP, 1), []);
    assert_eq!(
        values(&live.key(&doc, "KeyK", true, 250 * STEP, 2)),
        [json!({"action": 1, "repeat": 0})]
    );
    assert_eq!(
        values(&live.key(&doc, "KeyF", true, 260 * STEP, 3)),
        [json!({"action": 0, "repeat": 0})]
    );
}

#[test]
fn a_context_value_that_names_no_context_resolves_nothing_and_raises_actions_context() {
    let control = json!({"kind": "actions", "context": "rules.mode",
        "actions": {"north": {"keys": ["KeyW"]}, "up": {"keys": ["KeyW"]}},
        "contexts": {"walk": ["north"], "menu": ["up"]}});
    let doc = piece(
        control,
        json!({"rules.mode": written(1, &[(150, 0, 1), (300, 0, 7)])}),
    );
    let mut live = Live::of(&doc);
    let press = |live: &mut Live, step: i64| {
        let wrote = values(&live.key(&doc, "KeyW", true, step * STEP, 1));
        live.key(&doc, "KeyW", false, step * STEP + 1, 2);
        wrote
    };
    assert_eq!(press(&mut live, 100), [json!({"action": 0, "repeat": 0})]);
    assert_eq!(press(&mut live, 150), [json!({"action": 1, "repeat": 0})]);
    assert_eq!(press(&mut live, 310), [] as [Value; 0]);
    assert_eq!(raised_at(&doc, 200 * STEP), [] as [Value; 0]);
    let raised = raised_at(&doc, 310 * STEP);
    assert_eq!(
        (&raised[0]["code"], &raised[0]["value"], &raised[0]["step"]),
        (&json!(BAD_CONTEXT), &json!(7), &json!(310))
    );
}

#[test]
fn the_check_refuses_a_chord_two_actions_of_one_context_hold_and_takes_it_across_contexts() {
    let control = |walk: Value| {
        json!({"kind": "actions",
        "actions": {"north": {"keys": ["KeyW"]}, "up": {"keys": ["KeyW"]}, "sprint": {"keys": ["KeyW"], "pad": ["south"]}},
        "contexts": {"walk": walk, "menu": ["up"]}})
    };
    assert_eq!(
        check(&piece(control(json!(["north"])), json!({})), &[]).len(),
        0
    );
    let issues = check(&piece(control(json!(["north", "sprint"])), json!({})), &[]);
    assert_eq!(issues.len(), 1);
    assert_eq!(issues[0].code, SHARED_CHORD);
    assert_eq!(issues[0].actual["actions"], json!(["north", "sprint"]));
    let unwritten = json!({"kind": "actions", "context": "rules.missing", "actions": {"north": {"keys": ["KeyW"]}}});
    let lacking = check(&piece(unwritten.clone(), json!({})), &[]);
    assert_eq!(lacking[0].code, "module_missing");
    assert_eq!(lacking[0].actual["module"], "logic");
    let logic_arrays = SealedEntry {
        name: "logic.array@1".into(),
        registry: deep_canvas::columns::REGISTRY.into(),
        origin: "first_party",
        module: "logic".into(),
        pack: String::new(),
        value: json!({"form": "<logic>.<name>"}),
        since: "R6".into(),
        digest: String::new(),
        kit: deep_canvas::registry::lists::KitResult {
            entry: "logic.array@1".into(),
            rules: Vec::new(),
        },
        twin: None,
        description: None,
    };
    assert_eq!(
        check(&piece(unwritten, json!({})), &[logic_arrays])[0].code,
        "ref_unresolved"
    );
    let narrow = json!({"kind": "actions", "sticks": {"left": {"dead_zone": 0.5, "outer": 0.5}}});
    assert_eq!(
        check(&piece(narrow, json!({})), &[])[0].code,
        "out_of_range"
    );
    let unshaped = json!({"kind": "actions", "sticks": {"left": {"shape": "round"}}});
    assert_eq!(
        check(&piece(unshaped, json!({})), &[])[0].code,
        "out_of_range"
    );
    let fine =
        json!({"kind": "actions", "sticks": {"left": {"shape": "radial", "precision": "fine"}}});
    assert_eq!(check(&piece(fine, json!({})), &[]), []);
}

#[test]
fn a_fine_radial_stick_reads_its_fields_and_writes_its_pair() {
    let doc = piece(
        json!({"kind": "actions", "sticks": {"left": {"shape": "radial", "precision": "fine"}}}),
        json!({}),
    );
    let mut live = Live::of(&doc);
    let wrote = live.pad(
        &doc,
        &Reading::Stick {
            stick: 0,
            raw: [0.3, 0.05],
        },
        0,
        1,
    );
    assert_eq!(
        values(&wrote),
        [json!({"stick": "left", "x": 9_830, "y": 1_638})]
    );
}

#[test]
fn a_prompt_reads_the_key_under_the_layout_then_the_pad_that_wrote_last_then_a_rebind() {
    let l = crate::keys::key_code("KeyL").unwrap_or(0);
    let arrays = json!({"rules.bindings": written(8, &[(500, 4, i64::from(l))])});
    let mut doc = piece(rebindable(), arrays);
    doc["items"]["hint"] = json!({"kind": "text@1", "params": {"text": {"prompt": "jump"}}});
    let azerty = Layout::from([("KeyW".to_string(), "Z".to_string())]);
    let pad = |control: &str| match control {
        "moves" => vec![(200 * STEP, Device::Pad(Some("shapes".into())))],
        _ => Vec::new(),
    };
    let at = |step: i64, layout: &Layout| label(&doc, "jump", step * STEP, layout, &pad);
    assert_eq!(at(100, &azerty).as_deref(), Some("Z"));
    assert_eq!(at(100, &Layout::new()).as_deref(), Some("W"));
    assert_eq!(at(220, &azerty).as_deref(), Some("(✕)"));
    assert_eq!(at(520, &azerty).as_deref(), Some("L"));
    let shown = |doc: &Value, t: i64| {
        let mut shown = doc.clone();
        write_prompts(&mut shown, &prompts_at(doc, t, &azerty, &pad));
        shown["items"]["hint"]["params"]["text"].clone()
    };
    assert_eq!(shown(&doc, 220 * STEP), "(✕)");
    let prompts = json!({"hint": "jump"})
        .as_object()
        .cloned()
        .unwrap_or_default();
    let texts = |doc: &Value, t: i64| Map::from_iter([("hint".to_string(), shown(doc, t))]);
    let agreed = agree(&doc, &prompts, (600, STEP), &azerty, &pad, &mut |t| {
        texts(&doc, t)
    });
    assert_eq!(agreed, [] as [Value; 0]);
    let mut fixed = doc.clone();
    fixed["items"]["hint"]["params"]["text"] = json!("W");
    let failures = agree(&doc, &prompts, (600, STEP), &azerty, &pad, &mut |t| {
        texts(&fixed, t)
    });
    assert_eq!(failures.len(), 1);
    assert_eq!(
        (
            &failures[0]["item"],
            &failures[0]["step"],
            &failures[0]["want"]
        ),
        (&json!("hint"), &json!(0), &json!("Z"))
    );
}

fn shuffled<T>(mut items: Vec<T>, seed: u64) -> Vec<T> {
    let mut state = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1);
    for i in (1..items.len()).rev() {
        state = state
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        items.swap(i, (state >> 33) as usize % (i + 1));
    }
    items
}

#[test]
fn an_action_writes_the_same_number_whatever_order_its_control_writes_the_actions_in() {
    let names = ["zoom", "fire", "jump", "aim", "wait", "Open", "b2", "b10"];
    let keys = [
        "KeyZ", "KeyF", "KeyJ", "KeyA", "KeyW", "KeyO", "KeyB", "KeyN",
    ];
    let pairs: Vec<(&str, &str)> = names.into_iter().zip(keys).collect();
    let numbers = |order: &[(&str, &str)]| {
        let actions: Map<String, Value> = order
            .iter()
            .map(|(name, key)| (name.to_string(), json!({"keys": [key]})))
            .collect();
        let doc = piece(json!({"kind": "actions", "actions": actions}), json!({}));
        let mut live = Live::of(&doc);
        keys.iter()
            .enumerate()
            .map(|(t, key)| {
                let pressed = values(&live.key(&doc, key, true, 2 * t as i64, 1));
                live.key(&doc, key, false, 2 * t as i64 + 1, 2);
                pressed
            })
            .collect::<Vec<_>>()
    };
    let as_written = numbers(&pairs);
    for seed in 0..64 {
        let order = shuffled(pairs.clone(), seed);
        assert_eq!(
            numbers(&order),
            as_written,
            "the actions written as {:?} number their presses otherwise",
            order.iter().map(|(name, _)| name).collect::<Vec<_>>()
        );
    }
}

#[test]
fn actions_are_numbered_in_code_point_order_of_their_names() {
    let control = json!({"kind": "actions", "actions": {
        "zoom": {}, "fire": {}, "jump": {}, "aim": {}, "wait": {}, "Open": {}, "b2": {}, "b10": {},
    }});
    let names: Vec<&str> = numbered(&control)
        .into_iter()
        .map(|(name, _)| name.as_str())
        .collect();
    assert_eq!(
        names,
        ["Open", "aim", "b10", "b2", "fire", "jump", "wait", "zoom"]
    );
}

#[test]
fn a_name_numbers_alike_in_either_normal_form() {
    let number_of_f = |accented: &str| {
        let mut actions = Map::new();
        actions.insert(accented.to_string(), json!({}));
        actions.insert("f".to_string(), json!({}));
        let control = json!({"kind": "actions", "actions": actions});
        numbered(&control)
            .iter()
            .position(|(name, _)| name.as_str() == "f")
    };
    assert_eq!(number_of_f("e\u{301}"), number_of_f("\u{e9}"));
    assert_eq!(number_of_f("\u{e9}"), Some(0));
}

fn shooter() -> Live {
    Live::of(&piece(
        json!({"kind": "actions", "look": {"lock_end": true}, "actions": {
            "fire": {"keys": ["KeyF"], "release": true,
                "key_repeat": {"delay": 0.1, "rate": 10}},
            "jump": {"keys": ["Space"], "release": true}}}),
        json!({}),
    ))
}

#[test]
fn input_leaving_ends_each_hold_once_with_its_press_serial_and_a_later_key_up_writes_nothing() {
    let doc = json!({});
    for causes in [["focus", "card"], ["card", "focus"]] {
        let mut live = shooter();
        assert!(live.lock_on("primary", 1));
        assert_eq!(live.key(&doc, "KeyF", true, 10 * STEP, 2).len(), 1);
        let left = live.left(causes[0], 11 * STEP);
        assert_eq!(
            values(&left),
            [json!({"release": 0}), json!({"lock_end": causes[0]})]
        );
        assert!(left.iter().all(|w| (w.t, w.serial) == (11 * STEP, 2)));
        assert_eq!(live.left(causes[1], 11 * STEP), []);
        assert_eq!(live.due(60 * STEP), []);
        assert_eq!(live.key(&doc, "KeyF", false, 61 * STEP, 3), []);
        assert_eq!(live.key(&doc, "KeyF", true, 62 * STEP, 4).len(), 1);
    }
}

#[test]
fn input_leaving_writes_nothing_when_nothing_is_held() {
    assert_eq!(shooter().left("card", 5 * STEP), []);
}

#[test]
fn a_repeat_due_before_input_left_is_never_written_after_the_release() {
    let doc = json!({});
    let mut live = shooter();
    live.key(&doc, "KeyF", true, 10 * STEP + STEP / 4, 1);
    let left = live.left("focus", 16 * STEP + STEP / 2);
    assert_eq!(values(&left), [json!({"release": 0})]);
    assert_eq!(live.due(60 * STEP), []);
}
