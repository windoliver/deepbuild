//! Shared documents' behavior past #96's acceptance tests (the issue's Patch and Writer connection
//! fields): an undo puts back only the paths its patch wrote, the marks module checks a patch as
//! it checks a whole revision, a result's issues stop at the read cap, a coalesce key keeps only
//! the latest patch, a view of the record is never patched, a check's verdict counts an error
//! admission carried (#371), and a restart stops a document whose rebuilt revision hashes other
//! than its record says (#1412).
//! Each drives `deep-show run` as the acceptance tests do.
mod common;

use std::sync::atomic::{AtomicUsize, Ordering};

use serde_json::{json, Value};

const DOC: &str = "01JB96D0000000000000000001";

fn patch_id(n: u32) -> String {
    format!("01JB96P{n:019}")
}

fn board() -> Value {
    json!({
        "format": 1, "profile": "board", "title": "Board", "description": "Shared.", "size": [640, 360],
        "layers": {
            "you-main": {"writer": "you:you", "title": "You", "order": "a0"},
            "alpha-main": {"writer": "agent:thread-alpha", "title": "Alpha", "order": "a1"}
        },
        "items": {
            "you.n1": {"id": "you.n1", "kind": "rect@1", "layer": "you-main", "name": "N1", "order": "a0",
                "params": {"box": [0, 0, 120, 48], "paint": {"fill": {"role": "muted"}}}, "at": {"pos": [40, 40, 0]}}
        }
    })
}

/// Plays `calls` (and `extra` scenario fields) on the board; one reply per call.
fn run(calls: Vec<Value>, extra: Value) -> Vec<Value> {
    run_on(board(), calls, extra)
}

static RUNS: AtomicUsize = AtomicUsize::new(0);

fn run_on(document: Value, calls: Vec<Value>, extra: Value) -> Vec<Value> {
    let n = RUNS.fetch_add(1, Ordering::Relaxed);
    let evidence = common::temp(&format!("shared-{n}"));
    let mut scenario = json!({
        "evidence": evidence,
        "sessions": common::alpha(),
        "processes": [{"pid": 3002, "ppid": 1, "start": 3000}],
        "panels": {"main": {"rect": [0, 0, 640, 360]}},
        "docs": {DOC: {"panel": "main", "document": document}},
        "calls": calls,
    });
    for (k, v) in extra.as_object().expect("an object") {
        scenario[k] = v.clone();
    }
    let answer = common::run(&scenario);
    let _ = std::fs::remove_dir_all(&evidence);
    assert_eq!(answer["ok"], json!(true), "{answer}");
    answer["replies"].as_array().expect("replies").clone()
}

fn alpha(n: u32, base: u64, ops: Value) -> Value {
    json!({"call": "deep_show", "session": "sess-alpha", "doc": DOC,
           "patch": {"patch": patch_id(n), "doc": DOC, "base": base, "reason": "test", "ops": ops}})
}

fn you(n: u32, base: u64, ops: Value) -> Value {
    json!({"call": "deep show", "peer": {"pid": 3002, "start": 3000}, "doc": DOC,
           "patch": {"patch": patch_id(n), "doc": DOC, "base": base, "reason": "test", "ops": ops}})
}

fn read() -> Value {
    json!({"call": "read", "doc": DOC})
}

fn codes(reply: &Value) -> Vec<String> {
    reply["issues"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|i| i["code"].as_str().unwrap_or_default().to_string())
        .collect()
}

#[test]
fn an_undo_puts_back_only_the_paths_its_patch_wrote() {
    let recolor = you(
        1,
        0,
        json!([{"op": "set", "id": "you.n1", "path": "items/you.n1/params/paint", "value": {"fill": {"role": "ink"}}}]),
    );
    let moved = you(
        2,
        1,
        json!([{"op": "set", "id": "you.n1", "path": "items/you.n1/at/pos", "value": [300, 40, 0]}]),
    );
    let undo = json!({"call": "deep show", "peer": {"pid": 3002, "start": 3000}, "doc": DOC,
                      "undo": {"patch": patch_id(3), "of": patch_id(1)}});
    let r = run(vec![recolor, moved, undo, read()], json!({}));
    assert_eq!(r[2]["outcome"], json!("applied"), "{}", r[2]);
    let n1 = &r[3]["document"]["items"]["you.n1"];
    assert_eq!(
        n1["params"]["paint"]["fill"]["role"],
        json!("muted"),
        "the recolor is undone"
    );
    assert_eq!(
        n1["at"]["pos"],
        json!([300, 40, 0]),
        "and the later move stays"
    );
}

#[test]
fn an_undo_hands_back_an_item_your_patch_took() {
    let made = alpha(
        1,
        0,
        json!([{"op": "create", "item": {"id": "alpha.tag", "kind": "rect@1", "name": "Tag", "order": "a2",
        "params": {"box": [0, 0, 10, 10], "paint": {"fill": {"role": "ink"}}}}}]),
    );
    let took = you(
        2,
        1,
        json!([{"op": "set", "id": "alpha.tag", "path": "items/alpha.tag/params/paint", "value": {"fill": {"role": "muted"}}}]),
    );
    let undo = json!({"call": "deep show", "peer": {"pid": 3002, "start": 3000}, "doc": DOC,
                      "undo": {"patch": patch_id(3), "of": patch_id(2)}});
    let r = run(vec![made, took, read(), undo, read()], json!({}));
    assert_eq!(
        r[2]["document"]["items"]["alpha.tag"]["layer"],
        json!("you-main")
    );
    assert_eq!(r[3]["outcome"], json!("applied"), "{}", r[3]);
    let tag = &r[4]["document"]["items"]["alpha.tag"];
    assert_eq!(
        (
            tag["layer"].clone(),
            tag["params"]["paint"]["fill"]["role"].clone()
        ),
        (json!("alpha-main"), json!("ink"))
    );
}

#[test]
fn the_marks_module_refuses_a_patch_it_cannot_draw_and_counts_what_one_costs() {
    let bad = alpha(
        1,
        0,
        json!([{"op": "create", "item": {"id": "alpha.box", "kind": "rect@1", "name": "Box", "order": "a2",
        "params": {"box": [0, 0, 10, 10], "paint": {"fill": {"role": "no-such-role"}}}}}]),
    );
    let good = alpha(
        2,
        0,
        json!([{"op": "create", "item": {"id": "alpha.box", "kind": "rect@1", "name": "Box", "order": "a2",
        "params": {"box": [0, 0, 10, 10], "paint": {"fill": {"role": "ink"}}}}}]),
    );
    let r = run(vec![bad, good], json!({}));
    assert_eq!(r[0]["outcome"], json!("refused"), "{}", r[0]);
    assert!(r[0]["issues"][0]["ids"]
        .as_array()
        .unwrap()
        .contains(&json!("alpha.box")));
    assert_eq!(r[1]["outcome"], json!("applied"));
    assert_eq!(
        r[1]["cost_delta"]["vertices"],
        json!(4),
        "one rect is one quad"
    );
}

#[test]
fn a_patchs_cost_delta_is_the_cost_models_change_in_cpu_time() {
    // #379: the rect's CPU from the build's coefficients, added by its create and taken back by
    // its delete.
    let create = alpha(
        1,
        0,
        json!([{"op": "create", "item": {"id": "alpha.box", "kind": "rect@1", "name": "Box", "order": "a2",
        "params": {"box": [0, 0, 10, 10], "paint": {"fill": {"role": "ink"}}}}}]),
    );
    let delete = alpha(2, 1, json!([{"op": "delete", "id": "alpha.box"}]));
    let r = run(vec![create, delete], json!({}));
    assert_eq!(r[0]["outcome"], json!("applied"), "{}", r[0]);
    assert_eq!(r[1]["outcome"], json!("applied"), "{}", r[1]);
    let added = r[0]["cost_delta"]["cpu_ms"].as_f64().unwrap();
    let taken = r[1]["cost_delta"]["cpu_ms"].as_f64().unwrap();
    assert!(added > 0.0, "a new rect costs CPU: {}", r[0]["cost_delta"]);
    assert!(
        (added + taken).abs() < 1e-12,
        "its delete takes back what its create added: {added} and {taken}"
    );
}

#[test]
fn a_results_issues_stop_at_the_read_cap_with_truncated() {
    let orphans: Vec<Value> = (0..300)
        .map(|i| json!({"op": "create", "item": {"id": format!("alpha.o{i}"), "kind": "rect@1", "name": "O", "order": "a2",
            "parent": "alpha.gone", "params": {"box": [0, 0, 1, 1], "paint": {"fill": {"role": "ink"}}}}}))
        .collect();
    let r = run(vec![alpha(1, 0, json!(orphans))], json!({}));
    assert_eq!(r[0]["outcome"], json!("refused"));
    let shown = r[0]["issues"].as_array().unwrap().len();
    assert_eq!(
        r[0]["truncated"]["total"],
        json!(300),
        "{}",
        r[0]["truncated"]
    );
    assert_eq!(r[0]["truncated"]["shown"], json!(shown));
    assert!(
        shown < 300
            && serde_json::to_string(&r[0]["issues"])
                .unwrap()
                .chars()
                .count()
                <= 8192
    );
}

#[test]
fn a_coalesce_key_keeps_only_the_latest_waiting_patch() {
    let drag = |n: u32, x: i64| {
        let mut call = alpha(
            n,
            0,
            json!([{"op": "create", "item": {"id": format!("alpha.d{n}"), "kind": "rect@1", "name": "D", "order": "a2",
            "params": {"box": [0, 0, 1, 1], "paint": {"fill": {"role": "ink"}}}, "at": {"pos": [x, 0, 0]}}}]),
        );
        call["patch"]["coalesce_key"] = json!("drag");
        call["at"] = json!(0);
        call
    };
    let clock = json!({"clock": {"refresh_hz": 60, "lead": 1_411_200, "check": 352_800}});
    let r = run(vec![drag(1, 1), drag(2, 2), drag(3, 3)], clock);
    let outcomes: Vec<&Value> = r.iter().map(|x| &x["outcome"]).collect();
    assert_eq!(
        outcomes,
        [
            &json!("superseded"),
            &json!("superseded"),
            &json!("applied")
        ]
    );
    assert_eq!(r[0]["superseded_by"], json!(patch_id(2)));
    assert_eq!(r[1]["superseded_by"], json!(patch_id(3)));
    assert_eq!(r[0]["current"], Value::Null);
}

#[test]
fn a_view_of_the_record_is_never_patched() {
    let mut view = board();
    view["source"] = json!({"projections": ["tasks"], "append": "none"});
    let r = run_on(
        view,
        vec![you(
            1,
            0,
            json!([{"op": "set", "id": "you.n1", "path": "items/you.n1/at/pos", "value": [0, 0, 0]}]),
        )],
        json!({}),
    );
    assert_eq!(codes(&r[0]), ["record_view"]);
}

/// A shared document that needs canvas module `test.b` is checked in the build's sealed set
/// (#305): a build with `test.b` opens it and takes a patch that adds a `test.b@1` item; one
/// without refuses that patch with `module_missing`.
#[test]
fn a_shared_document_is_checked_in_the_builds_sealed_canvas_modules() {
    let b_item = |id: &str, layer: Option<&str>| {
        let mut item = json!({"id": id, "kind": "test.b@1", "name": "B", "order": "a3", "params": {"box": [0, 0, 20, 20]}});
        if let Some(layer) = layer {
            item["layer"] = json!(layer);
        }
        item
    };
    let mut document = board();
    document["requires"] = json!({"modules": {"test.b": "^1"}});
    document["items"]["you.b1"] = b_item("you.b1", Some("you-main"));
    let made = alpha(
        1,
        0,
        json!([{"op": "create", "item": b_item("alpha.b2", None)}]),
    );
    let mut bad = b_item("alpha.b3", None);
    bad["params"]["no_such_param"] = json!(1);
    let unchecked = alpha(2, 1, json!([{"op": "create", "item": bad}]));
    let r = run_on(document, vec![read(), made, read(), unchecked], json!({}));
    // The build's kinds check what a patch writes to a module's item.
    assert_eq!(r[3]["outcome"], json!("refused"), "{}", r[3]);
    if cfg!(feature = "test-b") {
        assert!(
            !codes(&r[0]).contains(&"module_missing".to_string()),
            "{}",
            r[0]
        );
        assert_eq!(r[1]["outcome"], json!("applied"), "{}", r[1]);
        assert!(
            r[2]["document"]["items"].get("alpha.b2").is_some(),
            "{}",
            r[2]
        );
    } else {
        assert!(
            codes(&r[0]).contains(&"module_missing".to_string()),
            "{}",
            r[0]
        );
        assert_eq!(r[1]["outcome"], json!("refused"), "{}", r[1]);
        assert!(
            codes(&r[1]).contains(&"module_missing".to_string()),
            "{}",
            r[1]
        );
    }
}

/// A shared revision's hash is taken by the kinds of the build's sealed set (#305): with module
/// `test.a`, whose `value` defaults to 0, a document that says `value: 0` and one that leaves it
/// out are the same revision.
#[cfg(feature = "test-a")]
#[test]
fn a_shared_revisions_hash_reads_the_sealed_sets_kinds() {
    let hash_with = |params: Value| {
        let mut document = board();
        document["requires"] = json!({"modules": {"test.a": "^1"}});
        document["items"]["you.a1"] = json!({"id": "you.a1", "kind": "test.a@1", "layer": "you-main",
            "name": "A", "order": "a3", "params": params});
        let r = run_on(document, vec![read()], json!({}));
        assert!(codes(&r[0]).is_empty(), "{}", r[0]);
        r[0]["hash"].clone()
    };
    assert_eq!(
        hash_with(json!({"box": [0, 0, 20, 20], "value": 0})),
        hash_with(json!({"box": [0, 0, 20, 20]}))
    );
}

#[test]
fn a_checks_verdict_counts_a_carried_error_that_admission_lets_through() {
    // Your stored board holds a circle whose radius the check refuses: the last good revision
    // has that error, so alpha's revision is admitted with it carried, and its check still FAILs.
    let mut stored = board();
    stored["items"]["you.dot"] = json!({"id": "you.dot", "kind": "circle@1", "layer": "you-main",
        "name": "Dot", "order": "a1", "params": {"center": [300, 200], "r": -2, "paint": {"fill": {"role": "ink"}}}});
    let show = json!({"call": "deep_show", "session": "sess-alpha", "doc": DOC, "check": true,
        "include": ["issues", "pixels"],
        "document": {"items": {"a.box": {"id": "a.box", "kind": "rect@1", "name": "Box", "order": "a0",
            "params": {"box": [0, 0, 60, 30], "paint": {"fill": {"role": "muted"}}}, "at": {"pos": [400, 40, 0]}}}}});
    let r = run_on(stored.clone(), vec![show.clone()], json!({}));
    assert_eq!(r[0]["outcome"], json!("presented"), "{}", r[0]);
    let carried: Vec<&Value> = r[0]["issues"]
        .as_array()
        .expect("issues")
        .iter()
        .filter(|i| i["carried"] == json!(true))
        .collect();
    assert_eq!(carried.len(), 1, "{}", r[0]);
    assert_eq!(carried[0]["code"], json!("out_of_range"));
    assert_eq!(carried[0]["ids"], json!(["you.dot"]));
    assert_eq!(r[0]["result"], json!("FAIL"), "{}", r[0]);
    // Without the carried error the same revision passes its check.
    stored["items"]["you.dot"]["params"]["r"] = json!(2);
    let r = run_on(stored, vec![show], json!({}));
    assert_eq!(r[0]["result"], json!("PASS"), "{}", r[0]);
}

/// #1412: a restart whose rebuilt document hashes other than its event records stops the document
/// at the revision before, with `revision_hash_mismatch`, and refuses its patches. The record's
/// revision 2 is made to name revision 1's layer file: a file that matches its own name, so only
/// the revision hash can tell.
#[test]
fn a_restart_whose_rebuilt_revision_hashes_otherwise_stops_the_document_before_it() {
    let state = common::temp("shared-state");
    let _ = std::fs::remove_dir_all(&state);
    let extra = json!({"state": state});
    let mv = |n: u32, base: u64, x: i64| {
        you(
            n,
            base,
            json!([{"op": "set", "id": "you.n1", "path": "items/you.n1/at/pos", "value": [x, 40, 0]}]),
        )
    };
    let before = run(vec![mv(1, 0, 100), mv(2, 1, 200), read()], extra.clone());
    assert_eq!(before[2]["rev"], json!(2), "{}", before[2]);
    let record = state.join("record.jsonl");
    let mut lines: Vec<Value> = std::fs::read_to_string(&record)
        .expect("the record")
        .lines()
        .map(|l| serde_json::from_str(l).expect("a JSON line"))
        .collect();
    assert!(
        lines.iter().all(|l| l["event"]["data"]["hash"].is_string()),
        "each event carries its revision's hash"
    );
    lines[1]["event"]["evidence"] = lines[0]["event"]["evidence"].clone();
    let text: String = lines.iter().map(|l| format!("{l}\n")).collect();
    std::fs::write(&record, text).expect("the record rewritten");
    let after = run(vec![read(), mv(3, 1, 300)], extra);
    let _ = std::fs::remove_dir_all(&state);
    assert_eq!(after[0]["rev"], json!(1), "{}", after[0]);
    assert_eq!(
        after[0]["hash"], lines[0]["event"]["data"]["hash"],
        "{}",
        after[0]
    );
    assert!(
        codes(&after[0]).contains(&"revision_hash_mismatch".to_string()),
        "{}",
        after[0]
    );
    assert_eq!(after[1]["outcome"], json!("refused"), "{}", after[1]);
    assert!(
        codes(&after[1]).contains(&"revision_hash_mismatch".to_string()),
        "{}",
        after[1]
    );
}

fn restarted_whole(name: &str, document: Value, change: Value) -> [Value; 2] {
    let state = common::Store::new(&format!("shared-{name}"));
    let extra = json!({"state": state.0});
    let revisions = json!({"call": "revisions", "doc": DOC});
    let mut before = run_on(document.clone(), vec![change, revisions], extra.clone());
    let hash = &before[1]["revisions"][1]["hash"];
    assert!(hash.is_string(), "{}", before[1]);
    let after = run_on(document, vec![read()], extra).remove(0);
    assert_eq!(after["rev"], json!(1), "{after}");
    assert_eq!(&after["hash"], hash, "{after}");
    let stopped = codes(&after).iter().any(|c| c == "revision_hash_mismatch");
    assert!(!stopped, "{after}");
    [before.remove(0), after]
}

#[test]
fn a_record_hashed_before_a_field_was_kept_as_written_restarts_whole() {
    let moved = |n: u32, base: u64, x: i64| {
        let path = "items/you.n1/at/pos";
        you(
            n,
            base,
            json!([{"op": "set", "id": "you.n1", "path": path, "value": [x, 40, 0]}]),
        )
    };
    let holding = |kind: &str, params: &Value| {
        let mut document = board();
        document["items"]["you.held"] = json!({"id": "you.held", "kind": kind,
            "layer": "you-main", "name": "Held", "order": "a3", "params": params});
        document
    };
    let revised = |document: Value, state: &common::Store| {
        let revisions = json!({"call": "revisions", "doc": DOC});
        let calls = vec![moved(1, 0, 100), revisions];
        let replies = run_on(document, calls, json!({"state": state.0}));
        let hash = replies[1]["revisions"][1]["hash"].clone();
        assert!(hash.is_string(), "{replies:?}");
        hash
    };
    let camera = json!({"projection": "orthographic", "view_width": 320});
    let mut aimed = camera.clone();
    aimed["target"] = json!([0, 0, 0]);
    let code = |raw: &str| {
        json!({"font": "mono", "size": 8, "at": [10, 100], "raw": raw,
            "code": {"language": "python", "tokens": [{"from": 0, "to": 3, "class": "variable"}]}})
    };
    let (decomposed, composed) = (code("cafe\u{301} = nothing"), code("caf\u{e9} = nothing"));
    for (name, kind, written, hashed_as) in [
        ("target", "camera@1", aimed, camera),
        ("letters", "text@1", decomposed, composed),
    ] {
        let state = common::Store::new(&format!("shared-earlier-{name}"));
        let beside = common::Store::new(&format!("shared-earlier-{name}-beside"));
        let document = holding(kind, &written);
        let now = revised(document.clone(), &state);
        let earlier = revised(holding(kind, &hashed_as), &beside);
        assert_ne!(now, earlier, "{name}");
        let record = state.0.join("record.jsonl");
        let line = std::fs::read_to_string(&record).expect("the record");
        let mut line: Value = serde_json::from_str(&line).expect("one event");
        line["event"]["data"]["hash"] = earlier.clone();
        std::fs::write(&record, format!("{line}\n")).expect("the record rewritten");
        let extra = json!({"state": state.0});
        let calls = vec![read(), moved(2, 1, 200)];
        let after = run_on(document.clone(), calls, extra.clone());
        assert_eq!(after[0]["rev"], json!(1), "{name}: {}", after[0]);
        assert_eq!(after[0]["hash"], earlier, "{name}: {}", after[0]);
        let kept = &after[0]["document"]["items"]["you.held"]["params"];
        assert_eq!(kept, &written, "{name}: {}", after[0]);
        assert_eq!(after[1]["outcome"], "applied", "{name}: {}", after[1]);
        let again = run_on(document, vec![read()], extra).remove(0);
        assert_eq!(again["rev"], json!(2), "{name}: {again}");
    }
}

/// #1412: a patch that changes only a field no layer file holds, a pack pin (#1961), restarts at
/// its revision and hash, with the pin, and nothing stops.
#[test]
fn a_pack_pin_patch_restarts_whole() {
    let mut document = board();
    document["packs"] = json!(["deepbuild/scene_m@1.0.0"]);
    let pin = you(
        1,
        0,
        json!([{"op": "set", "id": "scene_m", "path": "packs/scene_m", "value": "deepbuild/scene_m@1.1.0"}]),
    );
    let [pinned, after] = restarted_whole("pin", document, pin);
    assert_eq!(pinned["outcome"], json!("applied"), "{pinned}");
    let packs = &after["document"]["packs"];
    assert_eq!(packs, &json!(["deepbuild/scene_m@1.1.0"]), "{after}");
}

/// #1412: deleting an entry the stored document holds in no writer's layer, a collection, restarts
/// at its revision and hash without the entry, and nothing stops.
#[test]
fn deleting_an_entry_no_layer_holds_restarts_whole() {
    let mut document = board();
    document["collections"] = json!({"kept": {"members": ["you.n1"]}});
    let delete = you(1, 0, json!([{"op": "delete", "id": "kept"}]));
    let [deleted, after] = restarted_whole("entry", document, delete);
    assert_eq!(deleted["outcome"], json!("applied"), "{deleted}");
    let collections = &after["document"]["collections"];
    assert!(collections.get("kept").is_none(), "{after}");
}

#[test]
fn a_second_agents_whole_revision_of_ids_another_layer_holds_adds_no_empty_layer() {
    let rect = |id: &str, order: &str, w: u32| {
        json!({"id": id, "kind": "rect@1", "name": id, "order": order,
               "params": {"box": [0, 0, w, 20], "paint": {"fill": {"role": "muted"}}}})
    };
    let shown = |w: u32| {
        json!({"format": 1, "profile": "board", "title": "Churn", "description": "Each session's.", "size": [320, 200],
               "items": {"back": rect("back", "a0", 320), "bar": rect("bar", "a1", w)}})
    };
    let show = |session: &str, w: u32| json!({"call": "deep_show", "session": session, "doc": DOC, "document": shown(w)});
    let extra = json!({
        "sessions": {
            "sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}},
            "sess-beta": {"thread": "thread-beta", "name": "Beta", "process": {"pid": 4101, "start": 1000}}
        },
        "docs": {DOC: {"panel": "main"}},
    });
    let replies = run(
        vec![show("sess-alpha", 10), show("sess-beta", 20), read()],
        extra,
    );
    assert_eq!(replies[1]["outcome"], json!("presented"), "{}", replies[1]);
    let doc = &replies[2]["document"];
    let layers: Vec<&str> = doc["layers"]
        .as_object()
        .expect("layers")
        .keys()
        .map(String::as_str)
        .collect();
    let holder = doc["items"]["back"]["layer"].as_str().expect("back");
    assert_eq!(layers, [holder], "{doc}");
}

#[test]
fn an_agent_layer_a_whole_revision_leaves_empty_is_dropped_and_restarts_whole() {
    let show = json!({"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": {"items": {}}});
    let [shown, after] = restarted_whole("empty", board(), show);
    assert_eq!(shown["rev"], json!(1), "{shown}");
    let layers = &after["document"]["layers"];
    assert!(layers.get("alpha-main").is_none(), "{after}");
    assert!(layers.get("you-main").is_some(), "{after}");
}

fn counter(evidence: &common::Store, writes: Value) -> Value {
    let program = common::put(&evidence.0, &common::unhex(common::COUNTER));
    let params = json!({"program": program, "step_rate": 60, "writes": writes});
    json!({"id": "alpha.game", "kind": "logic@1", "name": "Game", "order": "a9", "params": params})
}

fn board_beside_alphas(items: Value) -> Value {
    json!({"format": 1, "profile": "board", "title": "Board", "description": "Shared.",
        "size": [640, 360], "transport": {"span": "4s", "frame_rate": [60, 1]}, "items": items})
}

fn whole(document: &Value) -> Value {
    json!({"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document,
        "t": "1s", "include": ["issues", "pixels"]})
}

#[test]
fn a_game_whose_arrays_were_put_in_another_order_restarts_whole() {
    let evidence = common::Store::new("shared-order-evidence");
    let state = common::Store::new("shared-order");
    let extra = json!({"evidence": evidence.0, "state": state.0});
    let int = json!({"type": "i32"});
    let shown = [
        json!({"presses": int, "steps": int}),
        json!({"steps": int, "presses": int}),
    ]
    .map(|writes| {
        whole(&board_beside_alphas(
            json!({"alpha.game": counter(&evidence, writes)}),
        ))
    });
    let before = run([shown.to_vec(), vec![read()]].concat(), extra.clone());
    assert_eq!(before[2]["rev"], json!(2), "{}", before[2]);
    let _ = std::fs::create_dir_all(&evidence.0);
    let after = run(vec![read()], extra).remove(0);
    assert_eq!(after["rev"], json!(2), "{after}");
    assert_eq!(after["hash"], before[2]["hash"], "{after}");
    let writes = &after["document"]["items"]["alpha.game"]["params"]["writes"];
    let names: Vec<&String> = writes.as_object().expect("its arrays").keys().collect();
    assert_eq!(names, ["steps", "presses"], "{after}");
}

#[test]
fn a_stored_document_shows_what_a_game_or_an_animation_layer_moves_as_it_is_drawn_back() {
    let evidence = common::Store::new("shared-moved");
    let mut card = board()["items"]["you.n1"].take();
    card["id"] = json!("alpha.card");
    card.as_object_mut().expect("an item").shift_remove("layer");
    let int = json!({"type": "i32"});
    let game = counter(&evidence, json!({"steps": int, "presses": int}));
    let mut counted = board_beside_alphas(json!({"alpha.card": card, "alpha.game": game}));
    counted["drivers"] = json!({"alpha.steps": {"target": "items/alpha.card/at/pos/0",
        "expr": "n", "vars": {"n": "alpha.game.steps[0]"}}});
    let slide = json!({"clip": "alpha.slide", "slots": {"who": "alpha.card"}, "start": "0s", "extend": {"after": "hold"}});
    let layer = json!({"id": "alpha.lift", "kind": "anim.layer@1", "name": "Lift", "order": "a8",
        "params": {"target": "alpha.card", "order": "a", "placements": [slide]}});
    let mut layered = board_beside_alphas(json!({"alpha.card": card}));
    layered["clips"] = json!({"alpha.slide": {"slots": {"who": {"type": "item", "required": true}},
        "span": "1s", "channels": {"x": {"target": "slot:who/at/pos/0", "type": "f32", "keys": {
            "a": {"t": "0s", "value": 0}, "b": {"t": "1s", "value": 60}}}}}});
    let still = layered.clone();
    layered["items"]["alpha.lift"] = layer.clone();
    let back = |rev: u32| json!({"call": "render_back", "session": "sess-alpha", "doc": DOC, "t": "1s", "rev": rev});
    let added = alpha(2, 1, json!([{"op": "create", "item": layer}]));
    let picture = |reply: &Value| reply["snapshots"][0]["sha256"].clone();
    let play = |calls: Vec<Value>| {
        let _ = std::fs::create_dir_all(&evidence.0);
        counter(&evidence, json!({}));
        run(calls, json!({"evidence": evidence.0}))
    };
    for (what, document) in [("a game", &counted), ("an animation layer", &layered)] {
        let r = play(vec![whole(document), back(1)]);
        assert_eq!(r[0]["outcome"], json!("presented"), "{what}: {}", r[0]);
        assert!(picture(&r[0]).is_string(), "{what}: {}", r[0]);
        assert_eq!(picture(&r[0]), picture(&r[1]), "{what}");
    }
    let r = play(vec![whole(&still), added, back(1), back(2)]);
    assert_eq!(r[1]["outcome"], json!("applied"), "{}", r[1]);
    assert_ne!(picture(&r[2]), picture(&r[3]), "the layer moves the card");
}

#[test]
fn a_patch_that_points_a_cue_list_at_another_writers_card_is_refused() {
    let own = json!({"id": "alpha.card", "kind": "rect@1", "name": "Card", "order": "a2",
        "params": {"box": [0, 0, 40, 40], "paint": {"fill": {"role": "ink"}}}, "at": {"pos": [0, 0, 0]}});
    let go =
        json!({"id": "go", "targets": ["alpha.card"], "span": "1s", "set": {"at/pos": [60, 0, 0]}});
    let story = json!({"id": "alpha.story", "kind": "cues@1", "name": "Story", "order": "a3",
        "params": {"cues": [go]}});
    let made = json!([{"op": "create", "item": own}, {"op": "create", "item": story}]);
    let turned = json!([{"op": "set", "id": "alpha.story",
        "path": "items/alpha.story/params/cues/0/targets", "value": ["you.n1"]}]);
    let r = run(vec![alpha(1, 0, made), alpha(2, 1, turned)], json!({}));
    assert_eq!(r[0]["outcome"], json!("applied"), "{}", r[0]);
    assert_eq!(codes(&r[1]), ["not_your_layer"], "{}", r[1]);
}
