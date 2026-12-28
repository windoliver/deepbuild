use std::rc::Rc;

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use serde_json::{json, Value};

use super::READING;
use crate::track::Entry;
use crate::world::{Record, World};
use crate::{Logic, Planted, F};

const STEP: i64 = F / 60;

pub(crate) fn reader(params: Value) -> Value {
    let bytes = wat::parse_str(include_str!("tests.wat")).expect("the program assembles");
    let sha = crate::rewrite::hash(&bytes);
    let mut item = json!({"kind": "logic@1", "params": {
        "program": sha, "step_rate": 60, "reads": [READING],
        "writes": {"now": {"type": "f64"}, "save": {"type": "i32"}, "stop": {"type": "i32"}}}});
    let given = params.as_object().expect("params").clone();
    item["params"]
        .as_object_mut()
        .expect("params")
        .extend(given);
    json!({"seed": 833, "assets": {sha: B64.encode(&bytes)}, "items": {"r": item}})
}

fn recorded() -> Value {
    json!({"t": 0, "reading": READING, "value": [7.0, 330.0], "as_of": 7_000_000, "writer": "clock"})
}

fn values(track: &Value) -> Vec<(i64, Value)> {
    let entries = track.as_array().into_iter().flatten();
    entries
        .filter(|e| e["reading"] == READING)
        .map(|e| (e["t"].as_i64().expect("a time"), e["value"].clone()))
        .collect()
}

fn now_at(reply: &Value, k: i64) -> f64 {
    let steps = reply["steps"].as_array().expect("steps");
    let step = steps.iter().rfind(|s| s["step"] == k).expect("the step");
    let now = &step["arrays"]["r.now"];
    now.as_f64().or_else(|| now[0].as_f64()).expect("a number")
}

fn call(line: Value) -> Value {
    Logic::default().handle(&line)
}

fn saves_dir(name: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("deep-logic-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("a saves folder");
    dir
}

fn saved(dir: &std::path::Path) -> (Value, Value) {
    let piece = reader(json!({"saves": {"slots": 1, "request": "save"}}));
    let reply = call(
        json!({"call": "bake", "piece": piece, "steps": 100, "track": [],
        "saves_dir": dir, "clock": {"start": 1000, "rate": 0}}),
    );
    assert_eq!(reply["saves"][0]["step"], 100, "{reply}");
    (piece, reply)
}

#[test]
fn a_script_runs_at_its_rate_from_where_the_tracks_own_readings_end() {
    let baked = call(
        json!({"call": "bake", "piece": reader(json!({})), "steps": 3,
        "track": [recorded()], "clock": {"start": 100, "rate": 3600}}),
    );
    let wanted = vec![
        (0, json!([7.0, 330.0])),
        (STEP, json!([160.0, 0.0])),
        (2 * STEP, json!([220.0, 0.0])),
    ];
    assert_eq!(values(&baked["track"]), wanted, "{baked}");
}

#[test]
fn a_script_covers_the_slowest_reader_of_a_piece_with_two_step_rates() {
    let mut piece = reader(json!({}));
    piece["items"]["slow"] = piece["items"]["r"].clone();
    piece["items"]["slow"]["params"]["step_rate"] = json!(15);
    let baked = call(
        json!({"call": "bake", "piece": piece, "steps": 8, "track": [],
        "clock": {"start": 0, "rate": 60}}),
    );
    let last = values(&baked["track"]).pop();
    assert_eq!(last, Some((31 * STEP, json!([31.0, 0.0]))), "{baked}");
}

#[test]
fn a_reader_with_no_first_reading_a_misspelt_script_or_a_misshapen_reading_is_refused() {
    let bake = |clock: Value, track: Value| {
        let got = call(
            json!({"call": "bake", "piece": reader(json!({})), "steps": 3, "track": track, "clock": clock}),
        );
        (got["ok"].clone(), got["source"].clone())
    };
    let refused = (json!(false), json!("clock"));
    assert_eq!(bake(Value::Null, json!([])), refused);
    assert_eq!(bake(json!({"start": 100, "jump": []}), json!([])), refused);
    assert_eq!(bake(json!({"start": 100}), json!([])).0, json!(true));
    let misshapen = json!([{"t": 0, "reading": READING, "value": [], "as_of": 0}]);
    assert_eq!(bake(json!({"start": 100}), misshapen), refused);
}

#[test]
fn a_document_check_reads_its_inputs_script_and_is_blocked_without_one() {
    let piece = reader(json!({}));
    let doc = json!({"items": piece["items"], "transport": {"span": "1s"}});
    let mut input = json!({"assets": piece["assets"]});
    let blocked = crate::module::baked(&doc, &input).map(|_| ());
    assert_eq!(blocked.expect_err("no clock")["source"], "clock");
    input["clock"] = json!({"start": 100, "rate": 0});
    let (_, entries, _) = crate::module::baked(&doc, &input).expect("a clock");
    assert!(entries.iter().any(|e| e.control == READING));
}

#[test]
fn a_save_opened_on_a_later_script_reads_it_at_the_saves_own_step() {
    let dir = saves_dir("clock-later");
    let (piece, reply) = saved(&dir);
    let opened = call(
        json!({"call": "open_save", "piece": piece, "saves_dir": dir, "slot": 1,
        "track": reply["track"], "steps": 103, "clock": {"start": 5000, "rate": 0}}),
    );
    std::fs::remove_dir_all(&dir).expect("the folder goes");
    assert_eq!(now_at(&opened, 100), 5000.0, "{opened}");
}

#[test]
fn a_layout_check_of_a_clock_reader_passes_only_with_a_script() {
    let dir = saves_dir("clock-layout");
    let (mut piece, reply) = saved(&dir);
    let sha = reply["saves"][0]["hash"].as_str().expect("a hash");
    let bytes = std::fs::read(dir.join(format!("{sha}.save"))).expect("the save");
    std::fs::remove_dir_all(&dir).expect("the folder goes");
    piece["assets"][sha] = json!(B64.encode(bytes));
    let verdict = |clock: Value| {
        call(json!({"call": "layout", "piece": piece, "saves": [sha], "clock": clock}))["verdict"]
            .clone()
    };
    assert_eq!(verdict(Value::Null), "FAIL");
    assert_eq!(verdict(json!({"start": 5000})), "PASS");

    let stored = |sha: &str| B64.decode(piece["assets"][sha].as_str()?).ok();
    let away = json!({"seed": 1, "span": {"steps": 2}, "from": {"save": sha},
        "values": ["r.now"], "clock": {"start": 5000, "rate": 0}});
    let played = crate::play::play(&piece, &stored, &away, Default::default(), &mut |_, _| None)
        .expect("a play from the save on the script");
    assert_eq!(
        played["values"]["r.now"],
        json!([[5000.0], [5000.0]]),
        "{played}"
    );
}

#[test]
fn a_probe_reads_its_calls_script_and_is_refused_without_one() {
    let piece = reader(json!({}));
    let stored = |sha: &str| B64.decode(piece["assets"][sha].as_str()?).ok();
    let mut line = json!({"seed": 1, "track": [], "play": {"values": {"now": "r.now"}},
        "probe": {"at": [{"step": 3, "tests": [{"entries": []}]}], "settle": 9,
            "ranges": {"r.now": [0, 1200]}}});
    let probe = |line: &Value| {
        crate::probe::probe(&piece, &stored, line, &|_| Vec::new(), Default::default())
    };
    let refused = probe(&line).expect_err("no script");
    assert_eq!(refused["source"], "clock", "{refused}");
    line["clock"] = json!({"start": 1000, "rate": 0, "jumps": [{"at": 10, "by": 500}]});
    let answer = probe(&line).expect("a probe on the script");
    let first = &answer["tests"][0]["out_of_range"][0];
    let jumped = json!([10, 1500.0]);
    assert_eq!(json!([first["step"], first["value"]]), jumped, "{answer}");
}

#[test]
fn a_piece_that_rewinds_and_reads_the_clock_is_deterministic() {
    let mut piece = reader(json!({"checkpoint": {"every": 60}}));
    piece["rewind"] = json!({"stops": "r.stop", "depth": 4});
    let checked = call(json!({"call": "determinism", "piece": piece, "steps": 130,
        "at_times": [1.25], "clock": {"start": 1000, "rate": 60},
        "track": [{"t": 40 * STEP, "rewind": {"to": {"step": 10}}}]}));
    assert_eq!(checked["verdict"], "PASS", "{checked}");
}

#[test]
fn a_forked_run_and_a_rewound_one_keep_the_clocks_later_readings() {
    let jump = json!({"start": 1000, "rate": 0, "jumps": [{"at": 15, "by": 500}]});
    let mut piece = reader(json!({}));
    piece["rewind"] = json!({"stops": "r.stop", "depth": 4});
    let rewound = call(
        json!({"call": "bake", "piece": piece, "steps": 50, "clock": jump,
        "track": [{"t": 40 * STEP, "rewind": {"to": {"step": 10}}}]}),
    );
    assert_eq!(rewound["closed"][0]["stop"], 10, "{rewound}");
    assert_eq!(now_at(&rewound, 49), 1500.0, "{rewound}");

    let checked = Rc::new(
        Logic::default()
            .check(&json!({"piece": reader(json!({}))}))
            .expect("the piece"),
    );
    let mut later = recorded();
    later["t"] = json!(15 * STEP);
    let entries: Vec<Entry> = [recorded(), later]
        .iter()
        .filter_map(Entry::parse)
        .collect();
    let mut rec = Record::default();
    let mut world = World::fresh(&checked, &entries, false, Planted::default(), &mut rec)
        .expect("the piece starts");
    world.run_through(10 * STEP, &mut rec);
    let times = |w: &World| w.entries().iter().map(|e| e.t).collect::<Vec<_>>();
    let forked = world.fork(&[]).expect("a fork");
    world.fork_track(11, &[]);
    assert_eq!([times(&forked), times(&world)], [[0, 15 * STEP]; 2]);
}

#[test]
fn a_session_opened_on_a_recorded_clock_reads_no_wall_clock() {
    let mut logic = Logic::default();
    let opened =
        logic.handle(&json!({"call": "open", "piece": reader(json!({})), "track": [recorded()]}));
    let ran = logic.handle(&json!({"call": "step", "session": opened["session"], "to": 3}));
    assert_eq!(
        values(&ran["track"]),
        vec![(0, json!([7.0, 330.0]))],
        "{ran}"
    );
}

#[test]
fn a_session_that_seeks_back_and_steps_on_records_nothing_in_the_steps_it_already_ran() {
    let mut logic = Logic::default();
    let opened = logic.handle(&json!({"call": "open", "piece": reader(json!({}))}));
    let session = opened["session"].as_str().expect("a session").to_string();
    let step = json!({"call": "step", "session": session, "to": 119});
    logic.handle(&step);
    logic.handle(&json!({"call": "seek", "session": session, "to": 30}));
    let world = logic.sessions.get_mut(&session).expect("the session");
    let first = Entry::parse(&recorded()).expect("a reading");
    world.track.insert(READING.into(), vec![first]);
    let again = logic.handle(&step);
    assert_eq!(
        values(&again["track"]),
        vec![(0, json!([7.0, 330.0]))],
        "{again}"
    );
    let idle = logic.handle(&step);
    assert_eq!(values(&idle["track"]), values(&again["track"]), "{idle}");
}
