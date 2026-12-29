use super::*;

const STEP: i64 = FLICKS_PER_SECOND / 60;

fn piece(max: u8) -> Value {
    json!({
        "local": {"players": {"min": 1, "max": max}, "join": "join", "views": "split"},
        "controls": {"moves": {
            "kind": "actions", "class": "document",
            "actions": {
                "join": {"keys": ["Enter"], "pad": ["start"]},
                "move": {"keys": ["KeyD"], "pad": ["south"]}
            },
            "contexts": {"play": ["join", "move"]}
        }},
        "items": {"level": {"kind": "logic@1", "params": {"step_rate": 60, "reads": ["moves", "local.seats"]}}}
    })
}

fn pressed(button: &'static str) -> Reading {
    Reading::Button { button, down: true }
}

fn told(wrote: &[Wrote]) -> Vec<(i64, Option<u8>, String)> {
    let word = |w: &Wrote| match w.value.get("state").and_then(Value::as_str) {
        Some(state) => state.to_string(),
        None => format!("action {}", w.value["action"]),
    };
    wrote
        .iter()
        .map(|w| (w.t / STEP, w.player, word(w)))
        .collect()
}

fn line(step: i64, player: u8, word: &str) -> (i64, Option<u8>, String) {
    (step, Some(player), word.to_string())
}

fn seated(doc: &Value, planted: Option<&str>) -> Players {
    let mut players = Players::of(doc, planted);
    players.by_pad(doc, 0, &pressed("start"), 0, 1);
    players.by_pad(doc, 1, &pressed("start"), 0, 2);
    players
}

#[test]
fn a_press_of_join_seats_the_device_at_a_step_and_then_writes_the_press() {
    let doc = piece(2);
    let mut players = Players::of(&doc, None);
    let early = players.by_pad(&doc, 0, &pressed("south"), 2 * STEP, 1);
    assert_eq!(told(&early), []);
    let joined = players.by_pad(&doc, 0, &pressed("start"), 4 * STEP + 1, 2);
    assert_eq!(
        told(&joined),
        [line(5, 1, "joined"), line(5, 1, "action 0")]
    );
    assert!(joined.iter().all(|w| w.t % STEP == 0));
}

#[test]
fn two_pads_each_write_their_own_players_entries_and_a_merged_pair_does_not() {
    let doc = piece(2);
    let presses = |planted| {
        let mut players = seated(&doc, planted);
        let second = players.by_pad(&doc, 1, &pressed("south"), 9 * STEP, 3);
        let first = players.by_pad(&doc, 0, &pressed("south"), 9 * STEP, 4);
        [told(&second), told(&first)].concat()
    };
    let apart = [line(9, 2, "action 1"), line(9, 1, "action 1")];
    assert_eq!(presses(None), apart);
    assert_ne!(presses(Some(PLANTED[0])), apart);
}

#[test]
fn the_keyboard_and_the_pointer_are_one_player() {
    let doc = piece(2);
    let mut players = Players::of(&doc, None);
    assert_eq!(players.pointer_at(STEP), None);
    players.by_pad(&doc, 0, &pressed("start"), 0, 1);
    let keyed = players.by_keys(&doc, STEP, 2, |live, at| {
        live.key(&doc, "Enter", true, at, 2)
    });
    assert_eq!(told(&keyed), [line(1, 2, "joined"), line(1, 2, "action 0")]);
    assert_eq!(players.pointer_at(3 * STEP - 1), Some((3 * STEP, Some(2))));
}

#[test]
fn a_device_past_the_most_gets_no_seat_and_writes_nothing() {
    let doc = piece(2);
    let mut players = seated(&doc, None);
    for button in ["start", "south"] {
        let third = players.by_pad(&doc, 2, &pressed(button), STEP, 3);
        assert_eq!(told(&third), []);
    }
}

#[test]
fn a_pad_gone_reads_absent_and_is_the_same_player_when_it_is_back_in_time() {
    let doc = piece(2);
    let mut players = seated(&doc, None);
    let gone = players.gone(1, 6 * STEP, 0);
    assert_eq!(told(&gone).last(), Some(&line(6, 2, "absent")));
    assert_eq!(told(&players.gone(1, 7 * STEP, 0)), []);
    assert_eq!(told(&players.due(6 * STEP + KEPT - 1)), []);
    let back = players.back(&doc, 1, KEPT, 0);
    assert_eq!(told(&back), [line(600, 2, "back")]);
    assert_eq!(told(&players.due(2 * KEPT)), []);
}

#[test]
fn a_seat_kept_ten_seconds_is_left_and_free_for_the_next_device() {
    let doc = piece(2);
    let mut players = seated(&doc, None);
    players.gone(0, 6 * STEP, 0);
    assert_eq!(told(&players.due(6 * STEP + KEPT)), [line(606, 1, "left")]);
    let next = players.by_pad(&doc, 7, &pressed("start"), 700 * STEP, 5);
    assert_eq!(
        told(&next),
        [line(700, 1, "joined"), line(700, 1, "action 0")]
    );
}

#[test]
fn a_piece_with_no_local_players_writes_as_one_device_with_no_player() {
    let mut doc = piece(2);
    doc.as_object_mut().expect("a document").remove(FIELD);
    let mut players = Players::of(&doc, None);
    let wrote = players.by_pad(&doc, 3, &pressed("south"), STEP + 1, 1);
    assert_eq!(told(&wrote).len(), 1);
    assert_eq!(wrote[0].player, None);
    assert_eq!(players.pointer_at(STEP + 1), Some((STEP + 1, None)));
}

#[test]
fn the_check_names_what_is_wrong_with_the_field() {
    let paths = |change: &dyn Fn(&mut Value)| -> Vec<(String, String)> {
        let mut doc = piece(2);
        change(&mut doc);
        let issues = check(&doc);
        issues
            .iter()
            .map(|i| (i.code.to_string(), i.path.clone()))
            .collect()
    };
    let one = |code: &str, path: &str| vec![(code.to_string(), path.to_string())];
    assert_eq!(paths(&|_| ()), []);
    assert_eq!(
        paths(&|d| d["local"]["players"]["max"] = json!(5)),
        one("out_of_range", "local/players")
    );
    assert_eq!(
        paths(&|d| d["local"]["join"] = json!("enter")),
        one("ref_unresolved", "local/join")
    );
    assert_eq!(
        paths(&|d| d["local"]["views"] = json!("stacked")),
        one("out_of_range", "local/views")
    );
    let unseated = paths(&|d| {
        d.as_object_mut().expect("a document").remove(FIELD);
    });
    assert_eq!(
        unseated,
        one("ref_unresolved", "items/level/params/reads/1")
    );
}

#[test]
fn a_stick_that_logic_reads_is_put_back_to_rest_when_its_page_is_left() {
    let tilted = |x: i32| json!({"stick": "left", "x": x, "y": 0});
    let mut seated = piece(2);
    seated["controls"]["moves"]["sticks"] = json!({"left": {"dead_zone": 0}});
    let mut alone = seated.clone();
    alone.as_object_mut().expect("a document").remove(FIELD);
    let moments = [5 * STEP, 20 * STEP + 1];
    let cases = [&seated, &alone]
        .into_iter()
        .flat_map(|doc| moments.map(|left| (doc, left)));
    for (doc, left) in cases {
        let mut players = Players::of(doc, None);
        players.by_pad(doc, 0, &pressed("start"), 0, 1);
        let tilt = Reading::Stick {
            stick: 0,
            raw: [1.0, 0.0],
        };
        let mut wrote = players.by_pad(doc, 0, &tilt, 5 * STEP, 2);
        wrote.extend(players.let_go(left));
        let sticks: Vec<Value> = (wrote.into_iter().map(|w| w.value))
            .filter(|value| value["stick"].is_string())
            .collect();
        assert_eq!(sticks, [tilted(64), tilted(0)], "left at {left}");
    }
}
