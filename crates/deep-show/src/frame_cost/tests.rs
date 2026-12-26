use std::path::Path;

use super::*;
use deep_canvas::cost::{Estimate, ItemCost};
use deep_logic::track::Entry;

const DOC: &str = "01JC5876W00000000000000001";

fn on_a_hub<T>(root: &Path, calls: Vec<Value>, then: impl FnOnce(&mut Hub<'_>) -> T) -> T {
    let full = crate::BuildSet::Full;
    let sealed = crate::assemble(full, crate::modules(full))
        .seal()
        .expect("the shipped set seals");
    let startup = crate::tests::startup_of(sealed);
    let line = json!({
        "evidence": root,
        "sessions": {"s": {"thread": "t", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 1200, 800]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": calls,
    });
    let (_, scenario) = crate::read_line(&line.to_string()).expect("a scenario");
    let mut hub = Hub::new(&scenario, &startup);
    for reply in hub.run_calls() {
        assert_eq!(reply["outcome"], "presented", "{reply}");
    }
    then(&mut hub)
}

#[test]
fn a_world_and_the_logic_beside_it_end_as_the_bake_and_the_won_game_do() {
    let root = std::env::temp_dir().join(format!("deep-5876-fires-{}", std::process::id()));
    let program = include_bytes!("../../gallery/physics_04_breakout.wasm");
    crate::evidence::put(&root, program).expect("the program");
    let bricks: Value =
        serde_json::from_str(include_str!("../../gallery/physics_04_breakout.json"))
            .expect("the example");
    let track = [
        json!({"t": 87 * STEP, "control": "move", "value": 1.46, "writer": "you", "player": 1, "seq": 0}),
    ];
    let show = json!({"call": "deep_show", "session": "s", "doc": DOC, "document": bricks});
    let (baked, hash, arrays) = on_a_hub(&root, vec![show], |hub| {
        let baked = hub.physics_bake(&crate::physics::Bake {
            doc: DOC.into(),
            world: "court".into(),
            track: track.to_vec(),
        });
        let (_, doc) = hub.query_doc(DOC, None).expect("the shown revision");
        let play = hub
            .cost_play(&doc, &track, 3_600 * STEP, 3_600 * STEP)
            .expect("the game plays to its end");
        let (piece, game, _) = play.logic.expect("the game's logic");
        let arrays = crate::picks::arrays_of(&game, &piece);
        (baked, play.worlds[0].live.hash(), arrays)
    });
    std::fs::remove_dir_all(&root).ok();
    let inputs = baked["inputs"].as_array().expect("the bake's inputs");
    assert!(
        inputs.iter().any(|i| i["from"] == "logic:game"),
        "the game fires into the court: {inputs:?}"
    );
    let hashes = baked["step_hashes"].as_array().expect("the step hashes");
    assert_eq!(hashes.last(), Some(&json!(hash)));
    assert_eq!(
        (&arrays["game.bricks"], &arrays["game.won"]),
        (&json!([0]), &json!([1])),
        "the game reads the contacts that clear its wall"
    );
}

fn falling() -> Value {
    let item = |id: &str, order: &str, kind: &str, params: Value| json!({"id": id, "name": id, "order": order, "kind": kind, "params": params});
    let mut ball = item(
        "ball",
        "a1",
        "mark.sphere@1",
        json!({"size": [0.2, 0.2, 0.2], "paint": {"fill": {"role": "ink"}}}),
    );
    ball["at"] = json!({"pos": [0, 2, 0]});
    json!({"format": 1, "profile": "scene", "title": "Falling", "description": "A ball that falls.",
        "size": [320, 180], "camera": "cam", "transport": {"span": "1s", "frame_rate": [60, 1]},
        "requires": {"modules": {"scene3d": "^1"}},
        "items": {"ball": ball, "cam": item("cam", "a0", "camera@1",
            json!({"projection": "perspective", "position": [0, 1, 8], "target": [0, 1, 0], "fov": 40}))},
        "worlds": {"drop": {"kind": "physics.world@1", "dimensions": 3, "step_rate": 60,
            "backend": {"name": "rapier3d", "version": "=0.36.1"},
            "capacity": {"bodies": 1, "shapes": 1, "joints": 0, "contacts": 0, "particles": 0},
            "contact_materials": {"m": {"density": 100}}, "shapes": {"ball": {"kind": "sphere", "radius": 0.1}},
            "bodies": {"ball": {"kind": "dynamic", "shapes": [{"shape": "ball", "contact_material": "m"}], "pose": {"pos": [0, 2, 0]}}},
            "outputs": {"fell": {"from": "ball", "read": "pose", "to": "items/ball/at"}}}}})
}

#[test]
fn a_frame_draws_a_body_where_its_worlds_steps_leave_it() {
    let root = std::env::temp_dir().join(format!("deep-5876-moved-{}", std::process::id()));
    let at = 30 * STEP;
    let (doc, motion) = on_a_hub(&root, Vec::new(), |hub| {
        let play = hub
            .cost_play(&falling(), &[], at - STEP, at)
            .expect("the ball falls");
        let (doc, motion) = hub.frame_of(&play, at).expect("the frame is posed");
        (
            doc.into_owned(),
            motion.expect("the scene's motion compiles"),
        )
    });
    std::fs::remove_dir_all(&root).ok();
    let mut state = motion.state();
    motion.evaluate(at, eval::Validity::Full, &mut state);
    let items = eval::items(doc.as_object().expect("the frame's form"), &motion, &state);
    let drawn = items["ball"]["at"]["pos"][1].as_f64().expect("a height");
    let fallen = 9.81 * 0.5 * 0.5 / 2.0;
    assert!(
        (drawn - (2.0 - fallen)).abs() < 0.06,
        "half a second down from 2 m: {drawn}"
    );
}

#[test]
fn a_frame_shows_the_tracks_toggle_and_leaves_out_an_entry_of_no_control() {
    let root = std::env::temp_dir().join(format!("deep-5876-toggle-{}", std::process::id()));
    let mut lidded = falling();
    lidded["controls"] = json!({"lid": {"kind": "toggle", "class": "document", "label": "Lid", "role": "switch",
        "default": true, "binds": ["items/ball/visible"]}});
    let entry = |t: i64, control: &str, value: Value| json!({"t": t, "control": control, "value": value, "writer": "you", "player": 1, "seq": 0});
    let track = [
        json!({"t": 0, "profile": {"best": 3}}),
        entry(10 * STEP, "lid", json!(false)),
    ];
    let [before, after] = on_a_hub(&root, Vec::new(), |hub| {
        let play = hub
            .cost_play(&lidded, &track, 0, 10 * STEP)
            .expect("the entry nothing reads is left out");
        [9 * STEP, 10 * STEP].map(|at| {
            let (doc, _) = hub.frame_of(&play, at).expect("the frame is posed");
            doc["items"]["ball"].clone()
        })
    });
    std::fs::remove_dir_all(&root).ok();
    assert_eq!(before["visible"], true, "before the entry: {before}");
    assert_eq!(after["visible"], false, "from the entry on: {after}");
}

#[test]
fn a_frame_shows_an_arranged_item_where_its_arrangement_puts_it() {
    let root = std::env::temp_dir().join(format!("deep-6311-arranged-{}", std::process::id()));
    let mut doc = falling();
    doc.as_object_mut().expect("a document").remove("worlds");
    let slab = |id: &str, order: &str, size: [f64; 3], pos: [f64; 3]| {
        json!({"id": id, "name": id, "order": order, "kind": "mark.box@1",
            "params": {"size": size, "paint": {"fill": {"role": "ink"}}}, "at": {"pos": pos}})
    };
    doc["items"]["table"] = slab("table", "a2", [1.2, 0.75, 0.8], [-0.6, 0.375, 0.0]);
    doc["items"]["lamp"] = slab("lamp", "a3", [0.2, 0.45, 0.2], [1.0, 0.225, 0.0]);
    doc["items"]["set"] = json!({"id": "set", "name": "set", "order": "a4", "kind": "arrange@1",
        "params": {"items": ["table", "lamp"], "relations": [{"a": "lamp", "rel": "on", "b": "table"}]}});
    let lamp = on_a_hub(&root, Vec::new(), |hub| {
        let play = hub.cost_play(&doc, &[], 0, STEP).expect("the scene plays");
        let (frame, _) = hub.frame_of(&play, 0).expect("the frame is posed");
        frame["items"]["lamp"]["at"]["pos"].clone()
    });
    std::fs::remove_dir_all(&root).ok();
    let height = lamp[1].as_f64().expect("a height");
    assert!((height - 0.975).abs() < 1e-3, "on the table: {lamp}");
}

fn following(path: &str) -> Value {
    json!({"kind": "physics.world@1", "dimensions": 3, "step_rate": 60,
        "backend": {"name": "rapier3d", "version": "=0.36.1"},
        "capacity": {"bodies": 1, "shapes": 1, "joints": 0, "contacts": 0, "particles": 0},
        "contact_materials": {"m": {"density": 100}}, "shapes": {"slab": {"kind": "box", "half": [1, 0.1, 1]}},
        "bodies": {"paddle": {"kind": "kinematic", "shapes": [{"shape": "slab", "contact_material": "m"}],
            "pose": {"pos": [0, 2, 0]}, "follow": path}}})
}

#[test]
fn a_world_that_follows_what_another_world_moves_is_refused_by_name() {
    let root = std::env::temp_dir().join(format!("deep-5876-follows-{}", std::process::id()));
    let followed = |item: &str| {
        let mut doc = falling();
        doc["items"]["handle"] = json!({"id": "handle", "name": "handle", "order": "a2", "kind": "mark.box@1",
            "params": {"size": [0.1, 0.1, 0.1], "paint": {"fill": {"role": "ink"}}}, "parent": "ball"});
        doc["worlds"]["hall"] = following(&format!("items/{item}/at/pos"));
        doc
    };
    let mut still = followed("handle");
    still["items"]["ball"]["at"] = json!({"pos": [0, 2.1, 0]});
    still["worlds"]["drop"]["bodies"]["ball"]["kind"] = json!("static");
    still["worlds"]["drop"]["bodies"]["ball"]["pose"] = json!({"pos": [0, 2.1, 0]});
    let [moved, ridden, still] = on_a_hub(&root, Vec::new(), |hub| {
        [followed("ball"), followed("handle"), still]
            .map(|doc| hub.cost_play(&doc, &[], STEP, 30 * STEP).err())
    });
    std::fs::remove_dir_all(&root).ok();
    for why in [moved, ridden] {
        let why = why.expect("a follower isn't stepped");
        assert!(why.starts_with("world hall reads other values"), "{why}");
    }
    assert_eq!(still, None, "the ball the paddle follows never moves");
}

#[test]
fn a_followed_pose_is_the_same_however_its_turn_is_written() {
    let pose =
        |x: f64, turn: [f64; 3]| json!({"values": [[[x, 2.0, 0.0, turn[0], turn[1], turn[2]]]]});
    let still = pose(0.0, [0.0, 120.0, 0.0]);
    assert!(alike(&still, &pose(0.0, [180.0, 60.0, 180.0])));
    assert!(!alike(&still, &pose(0.0, [0.0, 121.0, 0.0])), "a degree on");
    assert!(!alike(&still, &pose(0.01, [180.0, 60.0, 180.0])), "1 cm on");
    let motor = |turn: f64| json!({"values": [[[turn]]]});
    assert!(
        !alike(&motor(120.0), &motor(60.0)),
        "one angle a motor reads"
    );
}

const COUNTS_PRESSES: &str = "0061736d0100000001050160017e0003030200000504010101010617047f004180080b7f004180100b7f0141000b7f0141000b072f05066d656d6f727902000872656164735f61740300097772697465735f6174030104696e69740000047374657000010a290202000b2400230241016a240223034180082802006a2403418010230236020041881023033602000b0028046e616d65020e020001000473656564010100016b07110202057374657073030770726573736573";

const EMITS_ITS_PRESSES: &str = "0061736d0100000001050160017e0003030200000504010101010618047f004180080b7f004180100b7f004180180b7f0141000b073a06066d656d6f727902000872656164735f61740300097772697465735f6174030108656d6974735f6174030204696e69740000047374657000010a220202000b1d00230341016a240341801023033602004180184180082802003602000b";

fn counting(root: &Path) -> Value {
    running(root, COUNTS_PRESSES)
}

fn running(root: &Path, program: &str) -> Value {
    let program: Vec<u8> = (0..program.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&program[i..i + 2], 16).expect("hex"))
        .collect();
    let program = crate::evidence::put(root, &program).expect("the program");
    json!({"format": 1, "profile": "board", "title": "Presses", "description": "A press counter.",
        "size": [64, 36], "transport": {"span": "2s", "frame_rate": [60, 1]}, "seed": 533,
        "markers": {"start": {"kind": "stage", "name": "Start", "t": "0s"}},
        "controls": {"press": {"kind": "press", "class": "document", "label": "Press", "role": "button"}},
        "rewind": {"stops": "counter.steps", "depth": 8},
        "items": {"counter": {"id": "counter", "kind": "logic@1", "name": "Counter", "order": "a1", "params": {
            "program": program, "step_rate": 60, "clock": "on_input", "reads": ["press"],
            "writes": {"steps": {"type": "i32"}, "presses": {"type": "i32"}}}}}})
}

fn pressed(frame: i64) -> Value {
    json!({"t": frame * STEP, "seq": 0, "control": "press", "value": 1, "writer": "you", "player": 1})
}

fn back_two(frame: i64) -> Value {
    json!({"t": frame * STEP, "seq": 0, "rewind": {"to": {"stop": 2}}, "writer": "you", "player": 1})
}

fn led(mut doc: Value, driver: Value) -> Value {
    doc["items"]["lead"] = json!({"id": "lead", "name": "lead", "order": "a2", "kind": "mark.box@1",
        "params": {"size": [0.1, 0.1, 0.1], "paint": {"fill": {"role": "ink"}}}, "at": {"pos": [0, 0, 0]}});
    doc["drivers"] = json!({"up": driver});
    doc["items"]["counter"]["params"]["reads"] = json!(["press", "lab.walker.grounded"]);
    doc["worlds"] = json!({"lab": {"kind": "physics.world@1", "dimensions": 3, "step_rate": 60,
        "backend": {"name": "rapier3d", "version": "=0.36.1"},
        "capacity": {"bodies": 2, "shapes": 2, "joints": 0, "contacts": 8, "particles": 0},
        "contact_materials": {"m": {"density": 100}},
        "shapes": {"capsule": {"kind": "capsule", "half_height": 0.6, "radius": 0.3}, "slab": {"kind": "box", "half": [1, 0.1, 1]}},
        "bodies": {
            "paddle": {"kind": "kinematic", "shapes": [{"shape": "slab", "contact_material": "m"}],
                "pose": {"pos": [0, 0, 0]}, "follow": "items/lead/at/pos"},
            "walker": {"kind": "character", "shapes": [{"shape": "capsule", "contact_material": "m"}],
                "pose": {"pos": [0, 1.01, 0]}, "character": {"platform": {"carry": false}}}},
        "outputs": {"stands": {"from": "walker", "read": "grounded"}}}});
    doc
}

fn last_standing(entries: &[Entry]) -> (i64, Option<f64>) {
    let stands = |e: &&Entry| e.control == "lab.walker.grounded";
    let last = entries.iter().rev().find(stands).expect("a reading");
    (last.t, last.to_json()["value"].as_f64())
}

#[test]
fn logic_reads_worlds_that_its_own_events_have_not_moved_as_its_bake_does() {
    let root = std::env::temp_dir().join(format!("deep-5876-emits-{}", std::process::id()));
    let drops = json!({"target": "items/lead/at/pos/1", "expr": "-10 * min(1, count(h))",
        "vars": {"h": {"list": "counter.occurrences"}}, "fallback": 0});
    let mut doc = led(running(&root, EMITS_ITS_PRESSES), drops);
    doc["items"]["counter"]["params"]["emits"] = json!({"hit": {}});
    doc["controls"]["hop"] = doc["controls"]["press"].clone();
    doc["worlds"]["lab"]["inputs"] =
        json!({"hop": {"kind": "jump", "targets": ["walker"], "on": {"control": "hop"}}});
    let play = on_a_hub(&root, Vec::new(), |hub| {
        hub.cost_play(&doc, &[pressed(40)], 0, 10 * STEP)
            .expect("the window ends before the press")
    });
    std::fs::remove_dir_all(&root).ok();
    let hits = play.doc["occurrences"]["counter.occurrences"].as_array();
    assert_eq!(hits.map(Vec::len), Some(1), "the press emits one event");
    let (t, stands) = last_standing(&play.logic.expect("the counter").2);
    assert_eq!(stands, Some(1.0), "still on its floor, read last at {t}");
}

#[test]
fn a_window_plays_the_branch_its_frames_ran_on_and_none_a_rewind_falls_inside() {
    let root = std::env::temp_dir().join(format!("deep-5876-rewind-{}", std::process::id()));
    let doc = counting(&root);
    let mut track = [24, 36, 48, 60, 72].map(pressed);
    track[3] = back_two(60);
    let show = json!({"call": "deep_show", "session": "s", "doc": DOC, "document": doc});
    let [before, inside, after] = on_a_hub(&root, vec![show], |hub| {
        hub.track_call(DOC, Some(&track));
        let track = hub.played_track(DOC);
        [[50, 59], [58, 65], [80, 90]].map(|[until, end]| {
            let play = hub.cost_play(&doc, &track, until * STEP, end * STEP)?;
            let (piece, world, _) = play.logic.expect("the counter");
            let arrays = crate::picks::arrays_of(&world, &piece);
            let drawn = play.doc["track"].as_array().map_or(0, Vec::len);
            Ok::<_, String>((arrays["counter.presses"].clone(), drawn))
        })
    });
    std::fs::remove_dir_all(&root).ok();
    assert_eq!(before, Ok((json!([3]), 4)), "three presses had run");
    assert_eq!(
        after,
        Ok((json!([2]), 2)),
        "back to one press, and one more"
    );
    let why = inside.expect_err("no one play shows both sides of a rewind");
    assert!(why.starts_with("the rewind at flick"), "{why}");
}

#[test]
fn a_rewind_no_step_has_taken_before_the_window_blocks_it_where_logic_steps() {
    let root = std::env::temp_dir().join(format!("deep-5876-untaken-{}", std::process::id()));
    let mut slow = counting(&root);
    let mut plain = slow.clone();
    slow["items"]["counter"]["params"]["step_rate"] = json!(10);
    plain["items"] = json!({});
    plain["rewind"].take();
    let track = [pressed(24), pressed(36), pressed(48), back_two(61)];
    let [slow, plain] = on_a_hub(&root, Vec::new(), |hub| {
        [slow, plain].map(|doc| hub.cost_play(&doc, &track, 62 * STEP, 65 * STEP).err())
    });
    std::fs::remove_dir_all(&root).ok();
    let why = slow.expect("the rewind is still to come");
    assert!(why.starts_with("the rewind at flick"), "{why}");
    assert_eq!(plain, None, "with no logic item nothing is rewound");
}

#[test]
fn a_play_that_waits_steps_as_far_past_its_span_as_its_last_entry() {
    let root = std::env::temp_dir().join(format!("deep-5876-waits-{}", std::process::id()));
    let doc = counting(&root);
    let ends = on_a_hub(&root, Vec::new(), |hub| {
        [pressed(24), pressed(180)].map(|entry| {
            let play = hub.cost_play(&doc, &[entry], 150 * STEP, 160 * STEP);
            play.expect("the counter plays").logic_end
        })
    });
    std::fs::remove_dir_all(&root).ok();
    assert_eq!(ends, [120 * STEP - 1, 300 * STEP - 1]);
}

#[test]
fn a_rewind_still_to_come_moves_no_end_and_refuses_the_frames_that_wait_for_it() {
    let root = std::env::temp_dir().join(format!("deep-5876-later-{}", std::process::id()));
    let mut doc = counting(&root);
    doc["items"]["counter"]["params"]["clock"] = json!("fixed");
    let track = [pressed(60), back_two(180)];
    let [within, past] = on_a_hub(&root, Vec::new(), |hub| {
        [[100, 119], [125, 155]].map(|[until, end]| {
            let play = hub.cost_play(&doc, &track, until * STEP, end * STEP);
            play.map(|play| play.logic_end)
        })
    });
    std::fs::remove_dir_all(&root).ok();
    assert_eq!(within, Ok(120 * STEP - 1), "the document's own end");
    let why = past.expect_err("a play that waits for the rewind steps on to it");
    assert!(why.starts_with("the frames after flick"), "{why}");
}

fn lifted(root: &Path, height: &str) -> Value {
    let mut doc = counting(root);
    doc["controls"]["lift"] = json!({"kind": "slider", "class": "document", "label": "Lift", "range": [0, 1], "default": 0});
    let driver = json!({"target": "items/lead/at/pos/1", "expr": height, "vars": {"v": "controls/lift/value"}});
    led(doc, driver)
}

fn lifted_then_back() -> [Value; 2] {
    let mut lift = pressed(40);
    lift["control"] = json!("lift");
    let mut back = back_two(60);
    back["rewind"] = json!({"to": {"step": 0}});
    [lift, back]
}

#[test]
fn after_a_rewind_logic_reads_the_worlds_its_bake_stepped() {
    let root = std::env::temp_dir().join(format!("deep-5876-dropped-{}", std::process::id()));
    let doc = lifted(&root, "-10 * v");
    let entries = on_a_hub(&root, Vec::new(), |hub| {
        let play = hub.cost_play(&doc, &lifted_then_back(), 70 * STEP, 80 * STEP);
        play.expect("the counter plays").logic.expect("its logic").2
    });
    std::fs::remove_dir_all(&root).ok();
    let (t, stands) = last_standing(&entries);
    assert!(
        t > 40 * STEP && stands == Some(0.0),
        "the floor it stood on dropped at 40: {stands:?} at {t}"
    );
}

#[test]
fn logic_steps_as_far_as_its_bake_where_a_worlds_last_reading_is_past_the_span() {
    let root = std::env::temp_dir().join(format!("deep-5876-reading-{}", std::process::id()));
    let mut doc = counting(&root);
    doc["transport"]["span"] = json!("1.01s");
    doc["items"]["counter"]["params"]["clock"] = json!("fixed");
    doc["items"]["counter"]["params"]["reads"] = json!(["lab.walker.yaw"]);
    doc["worlds"] = json!({"lab": {"kind": "physics.world@1", "dimensions": 3, "step_rate": 60,
        "backend": {"name": "rapier3d", "version": "=0.36.1"},
        "capacity": {"bodies": 1, "shapes": 1, "joints": 0, "contacts": 8, "particles": 0},
        "contact_materials": {"m": {"density": 100}},
        "shapes": {"capsule": {"kind": "capsule", "half_height": 0.6, "radius": 0.3}},
        "bodies": {"walker": {"kind": "character", "shapes": [{"shape": "capsule", "contact_material": "m"}],
            "pose": {"pos": [0, 1, 0]}, "character": {}}},
        "outputs": {"turn": {"from": "walker", "read": "yaw"}}}});
    let play = on_a_hub(&root, Vec::new(), |hub| {
        hub.cost_play(&doc, &[], 0, STEP).expect("the walk plays")
    });
    std::fs::remove_dir_all(&root).ok();
    assert_eq!(play.logic_end, 712_656_000 - 1, "the document's own end");
    let steps = play.doc["arrays"]["counter.steps"]["steps"].as_array();
    let baked = steps.and_then(|s| s.last()).expect("a baked step");
    assert_eq!(baked["step"], play.logic_end / STEP, "{baked}");
}

#[test]
fn a_world_that_follows_what_a_rewound_control_moved_is_timed_as_its_bake_ran() {
    let root = std::env::temp_dir().join(format!("deep-5876-lifted-{}", std::process::id()));
    let mut doc = lifted(&root, "v");
    doc["items"]["counter"]["params"]["reads"] = json!(["press"]);
    doc["worlds"] = json!({"hall": following("items/lead/at/pos")});
    let play = on_a_hub(&root, Vec::new(), |hub| {
        hub.cost_play(&doc, &lifted_then_back(), 70 * STEP, 80 * STEP)
    });
    std::fs::remove_dir_all(&root).ok();
    let play = play.expect("its bake read the move the rewind closed");
    assert_eq!(
        play.doc["track"],
        json!([]),
        "and its frames draw none of it"
    );
}

#[test]
fn a_world_of_a_document_with_no_end_is_refused_by_name() {
    let root = std::env::temp_dir().join(format!("deep-5876-open-{}", std::process::id()));
    let spans = [json!("open"), json!("auto"), json!(0), Value::Null];
    let refused = on_a_hub(&root, Vec::new(), |hub| {
        spans.map(|span| {
            let mut doc = falling();
            match span {
                Value::Null => doc["transport"] = json!({"frame_rate": [60, 1]}),
                span => doc["transport"]["span"] = span,
            }
            hub.cost_play(&doc, &[], STEP, 30 * STEP).err()
        })
    });
    std::fs::remove_dir_all(&root).ok();
    for why in refused {
        let why = why.expect("its bake steps no world");
        assert!(why.starts_with("world drop has no end"), "{why}");
    }
}

#[test]
fn a_world_that_steps_at_a_logic_items_rate_is_refused_by_name() {
    let root = std::env::temp_dir().join(format!("deep-5876-slowed-{}", std::process::id()));
    let doc = json!({
        "transport": {"span": "4s", "frame_rate": [60, 1]}, "items": {},
        "worlds": {"lab": {"kind": "physics.world@1",
            "capacity": {"bodies": 1, "shapes": 1, "joints": 0, "contacts": 0, "particles": 0},
            "shapes": {"ball": {"kind": "sphere", "radius": 0.5}}, "contact_materials": {"m": {"density": 100}},
            "bodies": {"ball": {"kind": "dynamic", "shapes": [{"shape": "ball", "contact_material": "m"}]}}}},
        "time_remaps": {"slow": {"target": "lab", "map": {"logic": {"rate": "rules.rate"}}}}});
    let mut settled = doc.clone();
    settled["arrays"] = json!({"rules.rate": {"type": "f64", "count": 1, "every": STEP, "linear": false,
        "steps": [{"step": 0, "changed": [[0, 1]], "values": [[0, [0.25]]]}]}});
    let refused = on_a_hub(&root, Vec::new(), |hub| {
        hub.worlds_played(&doc, &settled, &[], [STEP; 2]).err()
    });
    std::fs::remove_dir_all(&root).ok();
    let why = refused.expect("a slowed world isn't timed");
    assert!(
        why.contains("world lab steps at a logic item's rate"),
        "{why}"
    );
}

fn window() -> Window {
    Window {
        passes: BTreeMap::from([
            ("cheap.but.slow".to_string(), vec![6.0, 5.0, 7.0]),
            ("dear.but.fast".to_string(), vec![1.0, 1.0, 1.0]),
        ]),
        cpu: vec![2.0, 2.0, 2.0],
        gpu: vec![7.0, 6.0, 8.0],
        ..Window::default()
    }
}

fn estimate() -> Estimate {
    let pass = |id: &str, ns: f64| ItemCost {
        id: id.into(),
        cpu_ns: 0.0,
        gpu_ns: ns,
        bytes: 0.0,
    };
    Estimate {
        passes: vec![pass("cheap.but.slow", 0.5e6), pass("dear.but.fast", 4e6)],
        by_pass: vec![
            (
                "cheap.but.slow".into(),
                vec![("plane".into(), 0.25e6), ("box".into(), 0.1e6)],
            ),
            ("dear.but.fast".into(), vec![]),
        ],
        ..Estimate::default()
    }
}

#[test]
fn passes_rank_by_measured_time_with_the_estimate_beside_them() {
    let r = rows(&window(), &estimate(), false);
    let ids: Vec<&str> = r.iter().map(|r| r["id"].as_str().unwrap()).collect();
    assert_eq!(ids, ["cheap.but.slow", "dear.but.fast", "plane", "box"]);
    assert_eq!(r[0]["gpu_ms"], 6.0);
    assert_eq!(r[0]["saves_ms"], 0.85);
    assert_eq!(r[0]["share"], 0.857);
    assert_eq!(
        r[2],
        json!({"kind": "item", "id": "plane", "pass": "cheap.but.slow", "share": 0.036, "saves_ms": 0.25})
    );
}

#[test]
fn the_planted_read_ranks_by_the_estimate_and_puts_the_slow_pass_second() {
    let r = rows(&window(), &estimate(), true);
    assert_eq!(r[0]["id"], "dear.but.fast");
    assert_eq!(r[1]["id"], "cheap.but.slow");
}

#[test]
fn a_pass_the_cost_model_does_not_price_has_no_saving() {
    let mut w = window();
    w.passes.insert("scene3d.glass".into(), vec![9.0]);
    let r = rows(&w, &estimate(), false);
    assert_eq!(r[0]["id"], "scene3d.glass");
    assert_eq!(r[0]["saves_ms"], Value::Null);
}

#[test]
fn two_modules_charging_one_pass_add_up() {
    let mut e = estimate();
    e.passes.push(ItemCost {
        id: "cheap.but.slow".into(),
        cpu_ns: 0.0,
        gpu_ns: 0.15e6,
        bytes: 0.0,
    });
    e.by_pass
        .push(("cheap.but.slow".into(), vec![("glass".into(), 0.5e6)]));
    let r = rows(&window(), &e, false);
    assert_eq!(r[0]["saves_ms"], 1.5);
    assert_eq!(r[2]["id"], "glass");
}

fn played() -> Window {
    let mut w = window();
    w.cpu = vec![12.0, 12.0, 12.0];
    w.cpu_rows = BTreeMap::from([
        (("logic", "sorter".to_string()), vec![9.0, 8.0, 10.0]),
        (("logic", "ticker".to_string()), vec![0.5, 0.5, 0.5]),
        (("module", "scene3d".to_string()), vec![2.0, 2.0, 2.0]),
    ]);
    w.fuel = BTreeMap::from([
        ("sorter".to_string(), vec![900.0, 900.0, 900.0]),
        ("ticker".to_string(), vec![4.0, 4.0, 4.0]),
    ]);
    w
}

#[test]
fn the_cpu_rows_rank_by_cpu_time_after_the_passes_with_the_logic_items_fuel() {
    let mut e = estimate();
    e.items.push(ItemCost {
        id: "sorter".into(),
        cpu_ns: 0.4e6,
        gpu_ns: 0.0,
        bytes: 0.0,
    });
    e.by_op.push(("scene3d.mesh".into(), 1.25));
    let r = rows(&played(), &e, false);
    let ids: Vec<&str> = r.iter().map(|r| r["id"].as_str().unwrap()).collect();
    assert_eq!(
        ids,
        [
            "cheap.but.slow",
            "dear.but.fast",
            "sorter",
            "scene3d",
            "ticker",
            "plane",
            "box"
        ]
    );
    assert_eq!(
        r[2],
        json!({"kind": "logic", "id": "sorter", "cpu_ms": 9.0, "share": 0.75, "saves_ms": 0.4, "fuel": 900.0})
    );
    assert_eq!(r[3]["saves_ms"], 1.25);
    assert_eq!(r[4]["saves_ms"], Value::Null);
}

#[test]
fn a_module_row_carries_no_fuel() {
    let r = rows(&played(), &estimate(), false);
    let scene = r.iter().find(|r| r["id"] == "scene3d").unwrap();
    assert_eq!(scene["kind"], "module");
    assert!(scene.get("fuel").is_none(), "{scene}");
}

#[test]
fn against_a_revision_without_a_pass_reads_it_outside_the_spread_and_the_rest_inside() {
    let mut before = played();
    before.passes.insert("veil".into(), vec![3.0, 3.2, 2.9]);
    let mut after = played();
    after.passes.get_mut("cheap.but.slow").unwrap().reverse();
    let rows = compared(&before, &after);
    let veil = rows.iter().find(|r| r["id"] == "veil").unwrap();
    assert_eq!(
        veil,
        &json!({"kind": "pass", "id": "veil", "before_ms": 3.0, "after_ms": 0.0, "outside_spread": true})
    );
    let moved: Vec<&Value> = rows
        .iter()
        .filter(|r| r["outside_spread"] == true)
        .collect();
    assert_eq!(moved, [veil]);
    assert_eq!(rows[0]["id"], "sorter");
}

#[test]
fn a_window_against_itself_reads_nothing_outside_the_spread() {
    let rows = compared(&played(), &played());
    assert_eq!(rows.len(), 5);
    assert!(
        rows.iter().all(|r| r["outside_spread"] == false),
        "{rows:?}"
    );
}

#[test]
fn a_step_that_slows_beyond_both_runs_spread_reads_outside_it() {
    let mut after = played();
    after
        .cpu_rows
        .insert(("logic", "sorter".into()), vec![10.5, 11.0, 12.0]);
    let rows = compared(&played(), &after);
    let sorter = rows.iter().find(|r| r["id"] == "sorter").unwrap();
    assert_eq!(sorter["outside_spread"], true, "{sorter}");
    assert_eq!(sorter["after_ms"], 11.0);
}

#[test]
fn two_tracks_hash_apart_and_one_track_hashes_the_same() {
    let press = json!({"t": 0, "control": "jump", "value": 1});
    assert_eq!(
        track_hash(std::slice::from_ref(&press)),
        track_hash(std::slice::from_ref(&press))
    );
    assert_ne!(track_hash(&[press]), track_hash(&[]));
    assert_eq!(track_hash(&[]).len(), 64);
}

fn many(n: usize) -> Value {
    let row = |i: usize| json!({"kind": "logic", "id": format!("item{i:03}"), "cpu_ms": 0.123_456_789, "share": 0.012_345_678, "saves_ms": 0.0, "fuel": 1234.0});
    json!({"rev": 1, "status": "MEASURED", "rows": (0..n).map(row).collect::<Vec<_>>(),
           "against": (0..n).map(row).collect::<Vec<_>>()})
}

#[test]
fn a_reply_past_a_page_keeps_its_first_rows_under_the_page_and_names_the_next() {
    let mut out = many(120);
    paged(&mut out, 0);
    assert!(
        out.to_string().len() <= PAGE_BYTES,
        "{} bytes",
        out.to_string().len()
    );
    let n = out["rows"].as_array().unwrap().len();
    assert!(n > 0 && n < 120, "{n} rows");
    assert_eq!(out["against"].as_array().unwrap().len(), n);
    assert_eq!(out["rows"][0]["id"], "item000");
    assert_eq!(out["next"], n.to_string());
}

#[test]
fn following_next_reads_every_row_once_and_the_last_page_names_none() {
    let mut seen = Vec::new();
    let mut cursor = 0;
    loop {
        let mut out = many(120);
        paged(&mut out, cursor);
        assert!(out.to_string().len() <= PAGE_BYTES);
        seen.extend(
            out["rows"]
                .as_array()
                .unwrap()
                .iter()
                .map(|r| r["id"].clone()),
        );
        match out["next"].as_str() {
            Some(next) => cursor = next.parse().unwrap(),
            None => break,
        }
    }
    let all: Vec<Value> = (0..120).map(|i| json!(format!("item{i:03}"))).collect();
    assert_eq!(seen, all);
}

#[test]
fn a_reply_that_fits_a_page_names_no_next() {
    let mut out = many(3);
    paged(&mut out, 0);
    assert_eq!(out["rows"].as_array().unwrap().len(), 3);
    assert!(out.get("next").is_none(), "{out}");
}

#[test]
fn a_frames_mean_is_what_the_rows_of_an_item_that_rests_add_up_to() {
    let row = |kind, id: &str, ms: [f64; 4]| ((kind, id.to_string()), ms.to_vec());
    let rests = Window {
        cpu_rows: BTreeMap::from([
            row("logic", "tick", [1.0, 1.0, 0.0, 0.0]),
            row("module", "scene3d", [0.2; 4]),
        ]),
        cpu: vec![1.2, 1.2, 0.2, 0.2],
        ..Window::default()
    };
    let rows = cpu_rows(&rests, &Estimate::default());
    let sum: f64 = rows.iter().map(|(ms, ..)| ms).sum();
    let frame = frame_ms(&rests.cpu);
    assert!((sum - 0.7).abs() < 1e-9, "{sum}");
    assert_eq!(frame, json!({"p50": 1.2, "p95": 1.2, "mean": 0.7}));
}

#[test]
fn a_window_no_clock_can_reach_is_no_request() {
    let asked = |window: u64| {
        let c = json!({"of": {"t": "0s"}, "at": "step", "window": window});
        request(c.as_object().expect("a call"))
    };
    assert_eq!(asked(120).expect("two seconds")["window"], 120);
    assert_eq!(asked(1 << 63), None, "past a signed count of frames");
    assert_eq!(asked(1 << 50), None, "past the last flick");
}

#[test]
fn percentiles_read_the_median_and_the_ninety_fifth() {
    let v: Vec<f64> = (1..=100).map(f64::from).collect();
    assert_eq!(percentiles(&v), json!({"p50": 51.0, "p95": 95.0}));
}
