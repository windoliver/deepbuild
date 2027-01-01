mod common;

use common::Store;
use serde_json::{json, Value};

const DOC: &str = "01JC5876P3000000000000000001";
const COUNTS_TO_A_MILLION: &str = "0061736d0100000001050160017e000303020000050401010101060d027f004180080b7f004180100b072f05066d656d6f727902000872656164735f61740300097772697465735f6174030104696e69740000047374657000010a220202000b1d01017f0340200141016a220141c0843d490d000b41801020013602000b";
const COUNTS_TO_A_THOUSAND: &str = "0061736d0100000001050160017e000303020000050401010101060d027f004180080b7f004180100b072f05066d656d6f727902000872656164735f61740300097772697465735f6174030104696e69740000047374657000010a210202000b1c01017f0340200141016a220141e807490d000b41801020013602000b";

fn stored(root: &Store, program: &str) -> String {
    common::put(&root.0, &common::unhex(program))
}

fn counter(id: &str, order: &str, program: &str, fuel: u64) -> Value {
    json!({"id": id, "name": id, "order": order, "kind": "logic@1", "params": {
        "program": program, "step_rate": 60, "writes": {"n": {"type": "i32"}}, "budget": {"fuel": fuel}}})
}

fn game(root: &Store, busy_too: bool) -> Value {
    let (busy, tick) = (
        stored(root, COUNTS_TO_A_MILLION),
        stored(root, COUNTS_TO_A_THOUSAND),
    );
    let mut items = json!({
        "cam": {"id": "cam", "name": "cam", "order": "a0", "kind": "camera@1",
                "params": {"projection": "perspective", "position": [0, 3, 8], "target": [0, 0.5, 0], "fov": 40}},
        "ground": {"id": "ground", "name": "ground", "order": "a1", "kind": "mark.box@1",
                   "params": {"size": [10, 0.2, 10], "paint": {"fill": {"role": "muted"}}}, "at": {"pos": [0, -0.1, 0]}},
        "tick": counter("tick", "a3", &tick, 1_000_000)});
    if busy_too {
        items["busy"] = counter("busy", "a2", &busy, 10_000_000);
    }
    json!({"format": 1, "profile": "scene", "title": "Counting", "description": "A box on a floor beside counting logic items.",
           "size": [320, 180], "camera": "cam", "transport": {"span": "2s", "frame_rate": [60, 1]},
           "requires": {"modules": {"scene3d": "^1"}}, "items": items})
}

fn frame_cost(against: Option<u64>) -> Value {
    let mut read = json!({"call": "deep_query", "session": "sess-alpha", "doc": DOC, "what": "frame_cost",
                          "of": {"t": "0s"}, "at": "step", "window": 30});
    if let Some(rev) = against {
        read["against"] = json!(rev);
    }
    read
}

fn replies(root: &Store, documents: &[Value], reads: Vec<Value>) -> Vec<Value> {
    let mut calls: Vec<Value> = documents
        .iter()
        .map(|d| json!({"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": d, "include": ["issues"]}))
        .collect();
    calls.extend(reads);
    let mut scenario = common::scenario(&root.0, &[DOC], json!(calls));
    scenario["planted"] = json!("frame_cost_any_machine");
    common::replies(&scenario)
}

fn row<'a>(rows: &'a [Value], kind: &str, id: &str) -> &'a Value {
    rows.iter()
        .find(|r| r["kind"] == kind && r["id"] == id)
        .unwrap_or_else(|| panic!("a {kind} row {id} in {rows:?}"))
}

#[test]
fn each_logic_item_reads_its_step_time_and_fuel_and_the_cpu_rows_add_up_to_the_frame() {
    let root = Store::new("frame-cost-cpu");
    let all = replies(&root, &[game(&root, true)], vec![frame_cost(None)]);
    let (shown, reply) = (&all[0], &all[1]);
    assert_eq!(shown["outcome"], "presented", "{shown}");
    assert_eq!(reply["status"], "MEASURED", "{reply}");
    let rows = reply["rows"].as_array().expect("rows").clone();
    let (busy, tick) = (row(&rows, "logic", "busy"), row(&rows, "logic", "tick"));
    let ms = |r: &Value| r["cpu_ms"].as_f64().expect("cpu_ms");
    let fuel = |r: &Value| r["fuel"].as_f64().expect("fuel");
    assert!(
        ms(busy) > ms(tick),
        "busy steps longer than tick: {busy} {tick}"
    );
    assert!(
        fuel(busy) > 100.0 * fuel(tick),
        "busy burns more fuel: {busy} {tick}"
    );
    let cpu: Vec<&Value> = rows
        .iter()
        .filter(|r| r["kind"] == "logic" || r["kind"] == "module")
        .collect();
    let sum: f64 = cpu.iter().map(|r| ms(r)).sum();
    let frame = reply["frame"]["cpu_ms"]["mean"]
        .as_f64()
        .expect("frame cpu mean");
    assert!(
        (sum - frame).abs() <= 0.05 * frame,
        "CPU rows sum to {sum} ms, the frame to {frame} ms: {rows:?}"
    );
    let first_cpu = cpu
        .iter()
        .max_by(|a, b| ms(a).total_cmp(&ms(b)))
        .expect("a CPU row");
    let at = |r: &Value| rows.iter().position(|x| x == r).expect("listed");
    assert!(
        cpu.iter().all(|r| at(r) >= at(first_cpu)),
        "the slowest CPU row comes first of them: {rows:?}"
    );
}

#[test]
fn an_item_stepping_twice_a_frame_reads_the_fuel_of_one_step() {
    let root = Store::new("frame-cost-fuel-of-a-step");
    let mut document = game(&root, true);
    document["items"]["twice"] = document["items"]["busy"].clone();
    document["items"]["twice"]["id"] = json!("twice");
    document["items"]["twice"]["name"] = json!("twice");
    document["items"]["twice"]["order"] = json!("a4");
    document["items"]["twice"]["params"]["step_rate"] = json!(120);
    let all = replies(&root, &[document], vec![frame_cost(None)]);
    let (shown, reply) = (&all[0], &all[1]);
    assert_eq!(shown["outcome"], "presented", "{shown}");
    assert_eq!(reply["status"], "MEASURED", "{reply}");
    let rows = reply["rows"].as_array().expect("rows");
    let fuel = |id: &str| row(rows, "logic", id)["fuel"].as_f64().expect("fuel");
    assert_eq!(
        fuel("twice"),
        fuel("busy"),
        "the same program burns the same fuel a step at 120 Hz as at 60 Hz: {rows:?}"
    );
}

#[test]
fn against_the_revision_without_the_busy_item_its_row_drops_outside_the_spread() {
    let root = Store::new("frame-cost-against");
    let documents = [game(&root, false), game(&root, true)];
    let all = replies(
        &root,
        &documents,
        vec![frame_cost(Some(1)), frame_cost(Some(2))],
    );
    assert_eq!(all[0]["outcome"], "presented", "{}", all[0]);
    assert_eq!(all[1]["outcome"], "presented", "{}", all[1]);
    let (fixed, itself) = (&all[2], &all[3]);
    assert_eq!(fixed["status"], "MEASURED", "{fixed}");
    let against = fixed["against"].as_array().expect("against rows");
    let busy = against
        .iter()
        .find(|r| r["id"] == "busy")
        .expect("the busy row");
    assert!(
        busy["after_ms"].as_f64() < busy["before_ms"].as_f64(),
        "{busy}"
    );
    assert_eq!(busy["outside_spread"], true, "{busy}");
    let rows = itself["against"]
        .as_array()
        .expect("against rows of itself");
    assert!(!rows.is_empty(), "{itself}");
    let apart: Vec<&Value> = rows
        .iter()
        .filter(|r| r["outside_spread"] != false)
        .collect();
    assert!(
        apart.is_empty(),
        "every row of the same revision stays inside the spread: {apart:?}"
    );
}

#[test]
fn the_trace_holds_a_span_for_each_pass_and_step_whose_times_equal_the_rows() {
    let root = Store::new("frame-cost-trace");
    let mut read = frame_cost(None);
    read["trace"] = json!(true);
    let all = replies(&root, &[game(&root, true)], vec![read]);
    let reply = &all[1];
    let sha = reply["trace"]
        .as_str()
        .unwrap_or_else(|| panic!("a trace hash: {reply}"));
    let text = common::kept(&root.0, sha);
    let trace: Value = serde_json::from_slice(&text).expect("trace-event JSON");
    let events = trace["traceEvents"].as_array().expect("traceEvents");
    let spans = |cat: &str, name: Option<&str>| -> Vec<f64> {
        events
            .iter()
            .filter(|e| e["ph"] == "X" && e["cat"] == cat && name.is_none_or(|n| e["name"] == n))
            .map(|e| e["dur"].as_f64().expect("dur") / 1e3)
            .collect()
    };
    let rows = reply["rows"].as_array().expect("rows");
    let passes: Vec<&Value> = rows.iter().filter(|r| r["kind"] == "pass").collect();
    assert!(!passes.is_empty(), "{reply}");
    for pass in passes {
        let mine = spans("pass", pass["id"].as_str());
        assert_eq!(mine.len(), 30, "one span of {} a frame", pass["id"]);
        let mean = mine.iter().sum::<f64>() / mine.len() as f64;
        let row = pass["gpu_ms"].as_f64().expect("gpu_ms");
        assert!(
            (mean - row).abs() <= 0.01,
            "{}'s spans average {mean} ms, its row {row} ms",
            pass["id"]
        );
    }
    assert_eq!(
        spans("step", None).len(),
        60,
        "a span for each of busy's and tick's 30 steps"
    );
    assert_eq!(spans("frame", None).len(), 30);
    for item in rows.iter().filter(|r| r["kind"] == "logic") {
        let mine = spans("step", item["id"].as_str());
        assert_eq!(mine.len(), 30, "one step span of {} a frame", item["id"]);
        let mean = mine.iter().sum::<f64>() / mine.len() as f64;
        let row = item["cpu_ms"].as_f64().expect("cpu_ms");
        assert!(
            (mean - row).abs() <= 0.01,
            "{}'s step spans average {mean} ms, its row {row} ms",
            item["id"]
        );
    }
}

#[test]
fn a_game_with_many_logic_items_reads_its_first_page_under_three_thousand_bytes_with_a_next() {
    let root = Store::new("frame-cost-pages");
    let mut crowd = game(&root, false);
    let tick = stored(&root, COUNTS_TO_A_THOUSAND);
    for i in 0..60 {
        let id = format!("tick{i:02}");
        crowd["items"][&id] = counter(&id, &format!("b{i:02}"), &tick, 1_000_000);
    }
    let mut second = frame_cost(None);
    second["cursor"] = json!("1");
    let all = replies(&root, &[crowd], vec![frame_cost(None), second]);
    let (first, later) = (&all[1], &all[2]);
    assert_eq!(first["status"], "MEASURED", "{first}");
    assert!(
        first.to_string().len() <= 3_000,
        "{} bytes: {first}",
        first.to_string().len()
    );
    let shown = first["rows"].as_array().expect("rows").len();
    let next: usize = first["next"]
        .as_str()
        .expect("a next cursor")
        .parse()
        .expect("a row number");
    assert_eq!(next, shown);
    assert!(shown > 0 && shown < 61, "{shown} rows on the first page");
    assert_eq!(later["status"], "MEASURED", "{later}");
    assert!(later.to_string().len() <= 3_000);
}

#[test]
fn a_board_with_no_camera_reads_its_logic_rows_and_its_marks_pass() {
    let root = Store::new("frame-cost-board");
    let (busy, tick) = (
        stored(&root, COUNTS_TO_A_MILLION),
        stored(&root, COUNTS_TO_A_THOUSAND),
    );
    let board = json!({"format": 1, "profile": "board", "title": "Counting board",
        "description": "A floor beside counting logic items, with no camera.", "size": [320, 180],
        "transport": {"span": "2s", "frame_rate": [60, 1]},
        "items": {
            "floor": {"id": "floor", "name": "floor", "order": "a0", "kind": "rect@1",
                      "params": {"box": [0, 0, 320, 180], "paint": {"fill": {"role": "ground"}}}},
            "tick": counter("tick", "a1", &tick, 1_000_000),
            "busy": counter("busy", "a2", &busy, 10_000_000)}});
    let mut read = frame_cost(None);
    read["trace"] = json!(true);
    let all = replies(&root, &[board], vec![read]);
    let (shown, reply) = (&all[0], &all[1]);
    assert_eq!(shown["outcome"], "presented", "{shown}");
    assert_eq!(reply["status"], "MEASURED", "{reply}");
    let rows = reply["rows"].as_array().expect("rows").clone();
    let ms = |r: &Value, k: &str| r[k].as_f64().unwrap_or_else(|| panic!("{k} in {r}"));
    let pass = row(&rows, "pass", "marks2d.frame");
    assert!(ms(pass, "gpu_ms") > 0.0, "{pass}");
    assert!(
        ms(row(&rows, "logic", "busy"), "cpu_ms") > ms(row(&rows, "logic", "tick"), "cpu_ms"),
        "{rows:?}"
    );
    assert!(
        row(&rows, "logic", "busy")["fuel"].as_f64().is_some(),
        "{rows:?}"
    );
    assert!(ms(&reply["frame"]["gpu_ms"], "p50") > 0.0, "{reply}");
    let sha = reply["trace"].as_str().expect("a trace hash");
    let trace: Value = serde_json::from_slice(&common::kept(&root.0, sha)).expect("trace JSON");
    let passes = trace["traceEvents"]
        .as_array()
        .expect("events")
        .iter()
        .filter(|e| e["cat"] == "pass" && e["name"] == "marks2d.frame")
        .count();
    assert_eq!(passes, 30, "one marks pass span a frame of the window");
}

#[test]
fn a_figure_with_no_3d_mark_that_requires_scene3d_reads_its_particles_pass_as_a_row_of_its_own() {
    let root = Store::new("frame-cost-puffs");
    let figure = json!({"format": 1, "profile": "scene", "title": "Puffs",
        "description": "Full-frame puffs before an orthographic camera, with no 3D mark.", "size": [320, 180],
        "camera": "cam", "requires": {"modules": {"scene3d": "^1", "effects": "^1"}},
        "transport": {"span": "2s", "frame_rate": [60, 1]},
        "items": {
            "cam": {"id": "cam", "name": "cam", "order": "a0", "kind": "camera@1",
                    "params": {"projection": "orthographic", "target": [0, 0, 0],
                               "orbit": {"azimuth": 0, "elevation": 0, "distance": 20}, "view_width": 8}},
            "puffs": {"id": "puffs", "name": "puffs", "order": "b0", "kind": "particles@1", "at": {"pos": [0, 0, 0]},
                      "params": {"count": 4, "emit": {"shape": "point", "bursts": [{"t": 0, "count": 4}]},
                                 "life": [100, 100], "size": 600, "opacity": 0.1, "color": [{"at": 0, "role": "accent"}],
                                 "motion": {"ballistic": {"velocity": [0, 0, 0], "gravity": [0, 0, 0], "drag": 0}},
                                 "draw": "puff", "resolution": "full", "seed": 5876}}}});
    let mut read = frame_cost(None);
    read["trace"] = json!(true);
    let all = replies(&root, &[figure], vec![read]);
    let (shown, reply) = (&all[0], &all[1]);
    assert_eq!(shown["outcome"], "presented", "{shown}");
    assert_eq!(reply["status"], "MEASURED", "{reply}");
    let rows = reply["rows"].as_array().expect("rows").clone();
    let pass = row(&rows, "pass", "effects.particles");
    assert!(pass["gpu_ms"].as_f64().is_some_and(|ms| ms > 0.0), "{pass}");
    let sha = reply["trace"].as_str().expect("a trace hash");
    let trace: Value = serde_json::from_slice(&common::kept(&root.0, sha)).expect("trace JSON");
    let spans = trace["traceEvents"]
        .as_array()
        .expect("events")
        .iter()
        .filter(|e| e["cat"] == "pass" && e["name"] == "effects.particles")
        .count();
    assert_eq!(spans, 30, "one particles pass span a frame of the window");
}

#[test]
fn a_read_of_the_held_tracks_hash_measures_it_and_another_hash_is_blocked_naming_it() {
    let root = Store::new("frame-cost-track");
    let load = json!({"call": "track", "doc": DOC, "load": []});
    let held = replies(&root, &[game(&root, false)], vec![load.clone()])[1]["hash"]
        .as_str()
        .expect("the track call answers the held track's hash")
        .to_string();
    let of = |track: &str| {
        let mut read = frame_cost(None);
        read["of"] = json!(track);
        read
    };
    let other = "0".repeat(64);
    let all = replies(
        &root,
        &[game(&root, false)],
        vec![load, of(&held), of(&other)],
    );
    let (read, refused) = (&all[2], &all[3]);
    assert_eq!(read["status"], "MEASURED", "{read}");
    assert_eq!(read["read"]["of"]["track"], held.as_str(), "{read}");
    let rows = read["rows"].as_array().expect("rows");
    assert!(row(rows, "logic", "tick")["cpu_ms"].as_f64() > Some(0.0));
    assert_eq!(refused["status"], "BLOCKED", "{refused}");
    assert!(refused["rows"].is_null(), "{refused}");
    let why = refused["why"].as_str().expect("why");
    assert!(
        why.contains(&held),
        "the refusal names the held track: {why}"
    );
}

#[test]
fn a_frames_mean_covers_its_rows_and_is_what_a_rows_share_is_of() {
    let root = Store::new("frame-cost-mean");
    let mut rests = game(&root, true);
    rests["items"]["busy"]["params"]["step_rate"] = json!(30);
    let all = replies(&root, &[rests], vec![frame_cost(None)]);
    let reply = &all[1];
    assert_eq!(reply["status"], "MEASURED", "{reply}");
    let rows = reply["rows"].as_array().expect("rows");
    let of = |r: &Value, k: &str| r[k].as_f64().unwrap_or_else(|| panic!("{k} in {r}"));
    let mean = of(&reply["frame"]["cpu_ms"], "mean");
    let timed: Vec<&Value> = rows.iter().filter(|r| r["cpu_ms"].is_f64()).collect();
    let sum: f64 = timed.iter().map(|r| of(r, "cpu_ms")).sum();
    assert!(
        sum <= mean + 0.0005 * (timed.len() + 1) as f64,
        "rows of {sum} ms in a frame of {mean} ms"
    );
    let busy = row(rows, "logic", "busy");
    let (ms, share) = (of(busy, "cpu_ms"), of(busy, "share"));
    assert!(
        (share * mean - ms).abs() <= 0.0005 * (2.0 + mean),
        "a share of {share} of {mean} ms is the row's {ms} ms"
    );
}

#[test]
fn a_window_that_runs_past_the_last_flick_is_blocked() {
    let root = Store::new("frame-cost-last");
    let mut still = game(&root, false);
    let items = still["items"].as_object_mut().expect("items");
    items.remove("tick");
    let mut read = frame_cost(None);
    read["of"] = json!({"t": "13071672387s"});
    read["window"] = json!(120);
    let all = replies(&root, &[still], vec![read]);
    assert_eq!(all[1]["status"], "BLOCKED", "{}", all[1]);
    let why = all[1]["why"].as_str().expect("why");
    assert!(why.contains("past the last flick"), "{why}");
}

fn traced(root: &Store, document: Value, of: &str, window: u64) -> (Value, Vec<Value>) {
    let mut read = frame_cost(None);
    read["of"] = json!({"t": of});
    read["window"] = json!(window);
    read["trace"] = json!(true);
    let all = replies(root, &[document], vec![read]);
    let (shown, reply) = (&all[0], &all[1]);
    assert_eq!(shown["outcome"], "presented", "{shown}");
    assert_eq!(reply["status"], "MEASURED", "{reply}");
    let sha = reply["trace"].as_str().expect("a trace hash");
    let trace: Value = serde_json::from_slice(&common::kept(&root.0, sha)).expect("trace JSON");
    let events = trace["traceEvents"].as_array().expect("events").iter();
    let steps = events.filter(|e| e["cat"] == "step").cloned().collect();
    (reply.clone(), steps)
}

#[test]
fn a_logic_item_at_twice_the_frame_rate_runs_two_steps_in_the_first_frame_too() {
    let root = Store::new("frame-cost-rate");
    let mut quick = game(&root, false);
    quick["items"]["tick"]["params"]["step_rate"] = json!(120);
    let (_, steps) = traced(&root, quick, "1s", 30);
    assert_eq!(steps.len(), 60, "two steps in each of 30 frames");
}

#[test]
fn a_logic_item_steps_no_further_than_its_document() {
    let root = Store::new("frame-cost-end");
    let (_, steps) = traced(&root, game(&root, false), "1.9s", 30);
    assert_eq!(steps.len(), 6, "the steps from 1.9 s to the end at 2 s");
}

fn dropping(root: &Store, id: &str) -> Value {
    let mut falling = game(root, false);
    falling["worlds"] = json!({id: {"kind": "physics.world@1", "dimensions": 3, "step_rate": 60,
        "backend": {"name": "rapier3d", "version": "=0.36.1"},
        "capacity": {"bodies": 4, "shapes": 4, "joints": 0, "contacts": 8, "particles": 0},
        "contact_materials": {"m": {"restitution": 0, "density": 1000}},
        "shapes": {"ball": {"kind": "sphere", "radius": 0.1}, "slab": {"kind": "box", "half": [5, 0.5, 5]}},
        "bodies": {"floor": {"kind": "static", "shapes": [{"shape": "slab", "contact_material": "m"}], "pose": {"pos": [0, -0.5, 0]}},
                   "ball": {"kind": "dynamic", "shapes": [{"shape": "ball", "contact_material": "m"}], "pose": {"pos": [0, 2, 0]}}}}});
    falling
}

#[test]
fn a_world_reads_its_step_time_as_a_world_row_with_a_span_for_each_step_it_ran() {
    let root = Store::new("frame-cost-world");
    let mut falling = dropping(&root, "drop");
    falling["worlds"]["drop"]["step_rate"] = json!(120);
    let (reply, steps) = traced(&root, falling, "1s", 30);
    let rows = reply["rows"].as_array().expect("rows");
    let world = row(rows, "world", "drop");
    let cpu_ms = world["cpu_ms"].as_f64().expect("the world's step time");
    assert!(
        cpu_ms >= 0.002,
        "a halved row would round to within its last place of this one: {world}"
    );
    assert_eq!(world["saves_ms"], Value::Null, "{world}");
    let steps: Vec<f64> = steps
        .iter()
        .filter(|e| e["name"] == "drop")
        .map(|e| e["dur"].as_f64().expect("a span's time") / 1e3)
        .collect();
    assert_eq!(
        steps.len(),
        60,
        "one span a step the world ran, two to reach each of the window's frames"
    );
    let mean = steps.iter().sum::<f64>() / 30.0;
    assert!(
        (mean - cpu_ms).abs() <= 0.000_501,
        "the row {cpu_ms} is its spans' time a frame, {mean} ms, to its last place"
    );
}

#[test]
fn a_world_steps_no_further_than_its_own_span() {
    let root = Store::new("frame-cost-span");
    let mut falling = dropping(&root, "drop");
    falling["worlds"]["drop"]["span"] = json!("0.5s");
    let (_, steps) = traced(&root, falling, "0s", 60);
    let ran = steps.iter().filter(|e| e["name"] == "drop").count();
    assert_eq!(ran, 30, "half a second at 60 steps a second");
}

#[test]
fn a_world_that_ended_before_the_window_reads_a_plain_zero() {
    let root = Store::new("frame-cost-ended");
    let mut falling = dropping(&root, "drop");
    falling["worlds"]["drop"]["span"] = json!("0.5s");
    let (reply, steps) = traced(&root, falling, "1s", 2);
    assert!(steps.iter().all(|e| e["name"] != "drop"), "{steps:?}");
    let ms = &row(reply["rows"].as_array().expect("rows"), "world", "drop")["cpu_ms"];
    assert_eq!(ms.to_string(), "0.0");
}

#[test]
fn a_world_and_a_logic_item_of_one_id_keep_their_spans_apart_by_kind() {
    let root = Store::new("frame-cost-twins");
    let (reply, steps) = traced(&root, dropping(&root, "tick"), "1s", 30);
    let rows = reply["rows"].as_array().expect("rows");
    for kind in ["world", "logic"] {
        row(rows, kind, "tick");
        let own = steps
            .iter()
            .filter(|e| e["args"] == json!({"id": "tick", "kind": kind}));
        assert_eq!(own.count(), 30, "a span for each {kind} step: {steps:?}");
    }
}

fn led_from_half_a_second(root: &Store) -> Value {
    let mut led = dropping(root, "drop");
    for (id, order) in [("lead", "b0"), ("ball", "b1")] {
        led["items"][id] = json!({"id": id, "name": id, "order": order, "kind": "mark.box@1",
            "params": {"size": [0.2, 0.2, 0.2], "paint": {"fill": {"role": "ink"}}}, "at": {"pos": [0, 2, 0]}});
    }
    led["channels"] = json!({"lead": {"target": "items/lead/at/pos", "type": "vec3", "keys": {
        "k0": {"t": "0.5s", "value": [0, 2, 0], "interp": "linear"},
        "k1": {"t": "1s", "value": [0, 3, 0], "interp": "linear"}}}});
    let drop = &mut led["worlds"]["drop"];
    drop["bodies"]["ball"] = json!({"kind": "kinematic", "shapes": [{"shape": "ball", "contact_material": "m"}],
        "pose": {"pos": [0, 2, 0]}, "follow": "items/lead/at/pos"});
    drop["outputs"] = json!({"led": {"from": "ball", "read": "pose", "to": "items/ball/at"}});
    let mut hall = drop.clone();
    hall["bodies"]["ball"]["follow"] = json!("items/ball/at/pos");
    hall["outputs"] = json!({});
    led["worlds"]["hall"] = hall;
    led
}

#[test]
fn a_follower_is_timed_up_to_the_frame_before_what_it_follows_moves() {
    let root = Store::new("frame-cost-led");
    let reads = [31, 32].map(|window| {
        let mut read = frame_cost(None);
        read["window"] = json!(window);
        read
    });
    let all = replies(&root, &[led_from_half_a_second(&root)], reads.to_vec());
    let (shown, still, moved) = (&all[0], &all[1], &all[2]);
    assert_eq!(shown["outcome"], "presented", "{shown}");
    assert_eq!(
        still["status"], "MEASURED",
        "its last frame is at 0.5 s: {still}"
    );
    assert_eq!(moved["status"], "BLOCKED", "{moved}");
    let why = moved["why"].as_str().expect("why");
    assert!(why.contains("world hall reads other values"), "{why}");
}

#[test]
fn a_blocked_read_against_another_revision_names_the_revision_it_could_not_time() {
    let root = Store::new("frame-cost-named");
    let mut held = dropping(&root, "drop");
    held["items"]["ball"] = json!({"id": "ball", "name": "ball", "order": "b0", "kind": "mark.box@1",
        "params": {"size": [0.2, 0.2, 0.2], "paint": {"fill": {"role": "ink"}}}, "at": {"pos": [0, 2, 0]}});
    let mut hall = held["worlds"]["drop"].clone();
    hall["bodies"]["ball"]["kind"] = json!("kinematic");
    hall["bodies"]["ball"]["follow"] = json!("items/ball/at/pos");
    held["worlds"]["drop"]["outputs"] =
        json!({"fell": {"from": "ball", "read": "pose", "to": "items/ball/at"}});
    let mut freed = held.clone();
    freed["worlds"]["hall"] = held["worlds"]["drop"].clone();
    freed["worlds"]["hall"]["outputs"] = json!({});
    held["worlds"]["hall"] = hall;
    let documents = [held, freed];
    let mut before = frame_cost(Some(2));
    before["rev"] = json!(1);
    let reads = vec![frame_cost(Some(1)), before, frame_cost(None)];
    let all = replies(&root, &documents, reads);
    for shown in &all[..2] {
        assert_eq!(shown["outcome"], "presented", "{shown}");
    }
    let alone = &all[4];
    for refused in &all[2..4] {
        assert_eq!(refused["status"], "BLOCKED", "{refused}");
        let why = refused["why"].as_str().expect("why");
        assert!(why.starts_with("revision 1: world hall"), "{why}");
    }
    assert_eq!(alone["status"], "MEASURED", "{alone}");
}
