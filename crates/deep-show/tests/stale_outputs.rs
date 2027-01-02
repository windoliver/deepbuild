mod common;

use common::{Side, Store};
use serde_json::{json, Value};

const DOC: &str = "01JB1790D00000000000000011";
const CLAIM: &str = "claim:01JB1790C00000000000000011";
const LISTING: &str = "req:01JB1790Q00000000000000011";
const NUMBERS: &str = "req:01JB1790Q00000000000000012";
const FIELDS: &str = "req:01JB1790Q00000000000000013";

fn hash_of(digit: &str) -> String {
    deep_canvas::canon::sha256_hex(digit.as_bytes())
}

fn store_of_every_digit(name: &str) -> Store {
    let evidence = Store::new(name);
    for digit in ["8", "9", "a", "b", "c", "d", "e"] {
        common::put(&evidence.0, digit.as_bytes());
    }
    evidence
}

fn open(evidence: &Store, recorded: Value) -> Side {
    let checks = json!([
        {"id": LISTING, "check": {"kind": "document.closure"}},
        {"id": NUMBERS, "check": {"kind": "honest_numbers"}},
        {"id": FIELDS, "check": {"kind": "document.validate"}}
    ]);
    open_judging(evidence, recorded, checks)
}

fn open_judging(evidence: &Store, recorded: Value, requirements: Value) -> Side {
    let session =
        json!({"thread": "thread-alpha", "name": "alpha", "process": {"pid": 0, "start": 0}});
    Side::open(json!({"evidence": evidence.0, "record": {}, "packs": [],
        "sessions": {"alpha": session},
        "panels": {"main": {"rect": [0, 0, 320, 200]}},
        "docs": {DOC: {"panel": "main", "recorded": recorded}},
        "claims": {CLAIM: {"session": "alpha", "deliverables": [DOC], "requirements": requirements}}}))
}

fn assets(output: &str, source: &str, input: Value) -> Value {
    let license = json!({"id": "cc0", "terms": "CC0 1.0", "shareable": true, "credit": "a #1790 test fixture"});
    json!({"source": {"sha256": source, "license": license},
        "output": {"sha256": output, "license": license,
            "made_by": {"tool": "stub", "version": "1.0.0", "input": input}}})
}

fn board_made_from(source: &str) -> Value {
    board_naming(&hash_of("c"), source, json!("source"))
}

fn board_naming(output: &str, source: &str, input: Value) -> Value {
    json!({"format": 1, "profile": "board", "title": "Probe", "description": "A probe.", "size": [320, 200],
        "assets": assets(output, source, input),
        "items": {"card": {"id": "card", "kind": "rect@1", "name": "card", "order": "a0",
            "params": {"box": [0, 0, 40, 40], "paint": {"fill": {"role": "ink"}}}}}})
}

fn shown_as_recorded(side: &mut Side, document: Value) -> Value {
    shown_in(side, DOC, document)
}

fn shown_in(side: &mut Side, doc: &str, document: Value) -> Value {
    let call = json!({"call": "deep_show", "session": "alpha", "doc": doc, "document": document});
    let answer = side.line(json!({"call": call}));
    let (reply, presented) = (&answer["reply"], &answer["presented"]);
    assert_eq!(reply["outcome"], "presented", "{reply}");
    let writer = &presented["writer"];
    let [kind, id] = ["kind", "id"].map(|k| writer[k].as_str().expect("a writer"));
    json!({"rev": presented["rev"], "writer": format!("{kind}:{id}"), "patch": presented["patch"], "hash": presented["hash"],
        "evidence": [presented["hash"], presented["closure"]]})
}

fn listing_of(recorded: &Value) -> &str {
    recorded["evidence"][1].as_str().expect("a listing")
}

fn as_older_hubs_recorded(recorded: &Value) -> Value {
    let mut row = recorded.clone();
    row.as_object_mut().expect("a row").remove("evidence");
    row
}

fn row_of(side: &mut Side, requirement: &str) -> Value {
    row_of_claim(side, CLAIM, requirement)
}

fn row_of_claim(side: &mut Side, claim: &str, requirement: &str) -> Value {
    let judged = side.line(json!({"call": {"call": "verdict", "claim": claim}}));
    let rows = judged["reply"]["requirements"].as_array();
    let mut rows = rows.expect("the verdict's rows").iter();
    let row = rows.find(|r| r["id"] == requirement);
    row.expect("the requirement's row").clone()
}

fn stale_inputs(row: &Value) -> Vec<[String; 4]> {
    let issues = row["issues"].as_array().into_iter().flatten();
    let marks = issues.filter(|i| i["code"] == "derived_stale");
    marks
        .map(|i| ["entry", "input", "was", "now"].map(|k| i[k].as_str().unwrap_or("").to_string()))
        .collect()
}

#[test]
fn a_check_that_evaluates_a_stale_document_is_blocked_and_one_that_reads_its_fields_is_not() {
    let evidence = store_of_every_digit("1790-stale-checks");
    let mut side = open(&evidence, json!([]));
    shown_as_recorded(&mut side, board_made_from(&hash_of("a")));
    let fresh = row_of(&mut side, NUMBERS);
    assert_ne!(fresh["result"], "BLOCKED", "{fresh}");
    let fields = row_of(&mut side, FIELDS);

    shown_as_recorded(&mut side, board_made_from(&hash_of("b")));
    let stale = row_of(&mut side, NUMBERS);
    assert_eq!(stale["result"], "BLOCKED", "{stale}");
    assert_eq!(stale["blocked"][0]["code"], "derived_stale", "{stale}");
    assert_eq!(row_of(&mut side, FIELDS)["result"], fields["result"]);

    shown_as_recorded(&mut side, board_made_from(&hash_of("a")));
    assert_eq!(row_of(&mut side, NUMBERS)["result"], fresh["result"]);
}

fn judged(side: &mut Side) -> Value {
    side.line(json!({"call": {"call": "verdict", "claim": CLAIM}}))["reply"].take()
}

#[test]
fn a_verdict_names_an_output_whose_input_cannot_be_shown_and_keeps_its_result() {
    let evidence = store_of_every_digit("1790-unproven-verdict");
    let fields = json!([{"id": FIELDS, "check": {"kind": "document.validate"}}]);
    let mut side = open_judging(&evidence, json!([]), fields.clone());
    let first = shown_as_recorded(&mut side, board_made_from(&hash_of("a")));
    let known = judged(&mut side);
    assert_eq!(known["result"], "PASS", "{known}");
    assert!(known.get("unproven").is_none(), "{known}");
    drop(side);

    let recorded = json!([as_older_hubs_recorded(&first)]);
    let unknown = judged(&mut open_judging(&evidence, recorded, fields));
    assert_eq!(unknown["result"], "PASS", "{unknown}");
    let named = json!([{"doc": DOC, "entry": "output", "input": "source"}]);
    assert_eq!(unknown["unproven"], named, "{unknown}");
}

fn stale_in_the_reply(side: &mut Side, document: &Value) -> Value {
    let call = json!({"call": "deep_show", "session": "alpha", "doc": DOC, "document": document});
    side.line(json!({"call": call}))["reply"]["stale"].take()
}

#[test]
fn a_shown_revision_replies_with_each_stale_output_once_and_its_job_in_the_order_they_must_run() {
    let evidence = store_of_every_digit("1790-stale-reply");
    let mut side = open(&evidence, json!([]));
    let jobs = json!({
        "zinc": {"tool": "stub", "version": "1.0.0", "input": {"one": hash_of("a"), "two": hash_of("b")}},
        "iron": {"tool": "stub", "version": "2.0.0", "input": "zinc"},
        "gold": {"tool": "stub", "version": "3.0.0", "input": "iron"}
    });
    let made_from = |one: &str, two: &str| {
        let mut board = board_made_from(&hash_of("e"));
        let license = board["assets"]["source"]["license"].clone();
        let held = |sha: &str| json!({"sha256": hash_of(sha), "license": license});
        board["assets"] = json!({"one": held(one), "two": held(two)});
        for (name, sha) in [("zinc", "c"), ("iron", "d"), ("gold", "f")] {
            board["assets"][name] = held(sha);
            board["assets"][name]["made_by"] = jobs[name].clone();
        }
        board
    };
    let first = made_from("a", "b");
    assert_eq!(stale_in_the_reply(&mut side, &first), json!([]));

    let row = |name: &str| json!({"entry": name, "job": jobs[name]});
    let in_order = json!([row("zinc"), row("iron"), row("gold")]);
    let swapped = made_from("1", "2");
    assert_eq!(stale_in_the_reply(&mut side, &swapped), in_order);

    assert_eq!(stale_in_the_reply(&mut side, &first), json!([]));
}

fn move_the_card(mut patch: Value) -> Value {
    let op = json!({"op": "set", "id": "card", "path": "items/card/params/box", "value": [4, 4, 40, 40]});
    patch["doc"] = json!(DOC);
    patch["reason"] = json!("move the card");
    patch["ops"] = json!([op]);
    patch
}

fn moving_the_card(side: &mut Side, patch: Value) -> Value {
    let patch = move_the_card(patch);
    let call = json!({"call": "deep_show", "session": "alpha", "doc": DOC, "patch": patch});
    side.line(json!({"call": call}))["reply"].take()
}

#[test]
fn an_applied_patch_replies_with_the_stale_outputs_and_a_dry_run_with_no_list() {
    let evidence = store_of_every_digit("1790-stale-patch-reply");
    let mut side = open(&evidence, json!([]));
    shown_as_recorded(&mut side, board_made_from(&hash_of("a")));
    let swapped = board_made_from(&hash_of("b"));
    shown_as_recorded(&mut side, swapped.clone());

    let trial = json!({"patch": "01JB1790P00000000000000031", "base": 2, "dry_run": true});
    let tried = moving_the_card(&mut side, trial);
    assert_eq!(tried["dry_run"], true, "{tried}");
    assert!(tried.get("stale").is_none(), "{tried}");

    let move_it = json!({"patch": "01JB1790P00000000000000032", "base": 2});
    let moved = moving_the_card(&mut side, move_it);
    assert_eq!(moved["outcome"], "applied", "{moved}");
    let job = &swapped["assets"]["output"]["made_by"];
    assert_eq!(
        moved["stale"],
        json!([{"entry": "output", "job": job}]),
        "{moved}"
    );
    assert!(moved["closure"].is_string(), "{moved}");
}

fn sent(field: &str, value: Value) -> Value {
    let mut call = json!({"call": "deep_show", "at": 0, "session": "sess-alpha", "doc": DOC});
    call[field] = value;
    call
}

#[test]
fn a_run_lists_the_stale_outputs_of_each_revision_it_makes_though_the_panel_is_hidden() {
    let clock = json!({"refresh_hz": 60, "lead": 0, "check": 0});
    for clock in [None, Some(clock)] {
        let evidence = store_of_every_digit("1790-stale-hidden");
        let swapped = board_made_from(&hash_of("b"));
        let patch = json!({"patch": "01JB1790P00000000000000041", "base": 2});
        let calls = json!([
            sent("document", board_made_from(&hash_of("a"))),
            sent("document", swapped.clone()),
            sent("patch", move_the_card(patch))
        ]);
        let mut scenario = common::scenario(&evidence.0, &[DOC], calls);
        scenario["panels"]["main"]["visible"] = json!(false);
        if let Some(clock) = clock {
            scenario["clock"] = clock;
        }
        let replies = common::replies(&scenario);
        let outcomes: Vec<&Value> = replies.iter().map(|r| &r["outcome"]).collect();
        let expected = ["not_presented", "not_presented", "applied"];
        assert_eq!(outcomes, expected, "{replies:?}");
        let row = json!({"entry": "output", "job": swapped["assets"]["output"]["made_by"]});
        let listed: Vec<&Value> = replies.iter().map(|r| &r["stale"]).collect();
        assert_eq!(listed, [&json!([]), &json!([row]), &json!([row])]);
        assert!(
            replies.iter().all(|r| r["closure"].is_string()),
            "{replies:?}"
        );
    }
}

#[test]
fn a_patch_whose_save_failed_does_not_reply_with_the_listing_or_the_list_of_the_revision_before() {
    let evidence = store_of_every_digit("1790-stale-unsaved");
    let patch = json!({"patch": "01JB1790P00000000000000051", "base": 2});
    let calls = json!([
        sent("document", board_made_from(&hash_of("a"))),
        sent("document", board_made_from(&hash_of("b"))),
        sent("patch", move_the_card(patch))
    ]);
    let mut scenario = common::scenario(&evidence.0, &[DOC], calls);
    scenario["fault"] = json!({"layer_file_fails": "01JB1790P00000000000000051"});
    let replies = common::replies(&scenario);
    assert_eq!(replies[1]["stale"][0]["entry"], "output", "{replies:?}");
    for field in ["stale", "closure"] {
        assert!(replies[2].get(field).is_none(), "{}", replies[2]);
    }
}

fn forget(evidence: &Store, hash: &str) {
    std::fs::remove_file(evidence.0.join(&hash[..2]).join(&hash[2..])).expect("removed");
}

fn assert_blocked_as_unknown(side: &mut Side, input: &str) {
    let row = row_of(side, LISTING);
    assert_eq!(row["result"], "BLOCKED", "{row}");
    assert_eq!(row["blocked"][0]["code"], "made_from_unknown", "{row}");
    assert_eq!(row["blocked"][0]["entry"], "output", "{row}");
    assert_eq!(row["blocked"][0]["input"], input, "{row}");
    assert!(stale_inputs(&row).is_empty(), "{row}");
    for requirement in [NUMBERS, FIELDS] {
        let row = row_of(side, requirement);
        assert_ne!(row["result"], "BLOCKED", "{row}");
    }
}

fn run_with_a_state_folder(evidence: &Store, documents: &[&Value], last: Value) -> Value {
    let shows = documents.iter().map(|document| {
        json!({"call": "deep_show", "at": 0, "session": "sess-alpha", "doc": DOC, "document": document})
    });
    let calls: Vec<Value> = shows.chain([last]).collect();
    let mut scenario = common::scenario(&evidence.0, &[DOC], json!(calls));
    scenario["state"] = json!(evidence.0.join("state"));
    scenario["clock"] = json!({"refresh_hz": 60, "lead": 0, "check": 0});
    let mut replies = common::replies(&scenario);
    let last = replies.pop().expect("a reply");
    for shown in &replies {
        assert_eq!(shown["outcome"], "presented", "{shown}");
    }
    last
}

fn record_the_output_with_no_input(evidence: &Store, output: &str) {
    let entry = json!({"role": "job_output", "name": "output", "sha256": output, "bytes": 9});
    let listing = json!({"doc": DOC, "rev": 1, "entries": [entry], "count": 1, "bytes": 9});
    let event = json!({"kind": "doc.patched", "data": {"doc": format!("doc:{DOC}"), "rev": 1},
        "evidence": [evidence.keep(&listing)]});
    let state = evidence.0.join("state");
    std::fs::create_dir_all(&state).expect("the state folder");
    let line = format!("{}\n", json!({"event": event}));
    std::fs::write(state.join("record.jsonl"), line).expect("written");
}

fn exported(evidence: &Store, documents: &[&Value]) -> Value {
    let out = evidence.0.join("exported");
    let call =
        json!({"call": "export", "at": 0, "doc": DOC, "out": out, "video": {"codec": "web"}});
    let reply = run_with_a_state_folder(evidence, documents, call);
    let written = out.join("index.html").is_file();
    assert_eq!(written, reply["outcome"] == "exported", "{reply}");
    let _ = std::fs::remove_dir_all(&out);
    reply
}

fn unproven_in(reply: &Value) -> Vec<Value> {
    let warnings = reply["receipt"]["warnings"].as_array();
    let warnings = warnings.into_iter().flatten();
    let unproven = warnings.filter(|w| w["code"] == "made_from_unknown");
    unproven
        .map(|w| json!([w["severity"], w["entry"], w["input"]]))
        .collect()
}

#[test]
fn an_export_names_an_output_whose_input_cannot_be_shown_and_a_stale_one_blocks_it() {
    let evidence = store_of_every_digit("1790-stale-exports");
    let [source, output, later, before, after] =
        ["a source", "an output", "a later output", "before", "after"]
            .map(|text| common::put(&evidence.0, text.as_bytes()));
    let fresh = common::put(&evidence.0, b"a fresh output");
    let mut board = board_naming(&output, &source, json!("source"));
    board["assets"]["fresh"] = board["assets"]["output"].clone();
    board["assets"]["fresh"]["sha256"] = json!(fresh);
    let shown = exported(&evidence, &[&board]);
    assert_eq!(shown["outcome"], "exported", "{shown}");
    assert!(unproven_in(&shown).is_empty(), "{shown}");

    record_the_output_with_no_input(&evidence, &output);
    let unknown = exported(&evidence, &[&board]);
    assert_eq!(unknown["outcome"], "exported", "{unknown}");
    let named = json!(["warning", "output", "source"]);
    assert_eq!(unproven_in(&unknown), [named], "{unknown}");

    let beside = |other: &str| {
        let mut board = board.clone();
        board["assets"]["later"] = board["assets"]["output"].clone();
        board["assets"]["later"]["sha256"] = json!(later);
        board["assets"]["later"]["made_by"]["input"] = json!("other");
        board["assets"]["other"] = board["assets"]["source"].clone();
        board["assets"]["other"]["sha256"] = json!(other);
        board
    };
    let stale = exported(&evidence, &[&beside(&before), &beside(&after)]);
    assert_eq!(stale["outcome"], "blocked", "{stale}");
    let issues = stale["issues"].as_array().expect("what blocks it");
    let entries: Vec<&Value> = issues.iter().map(|i| &i["entry"]).collect();
    assert_eq!(entries, ["later"], "{stale}");
}

#[test]
fn an_export_names_each_output_made_from_one_whose_input_cannot_be_shown() {
    let evidence = store_of_every_digit("1790-stale-exports-after-unknown");
    let [source, output, second, third] = ["a source", "an output", "a second", "a third"]
        .map(|text| common::put(&evidence.0, text.as_bytes()));
    let mut board = board_naming(&output, &source, json!("source"));
    for (name, sha, input) in [
        ("second", &second, json!("output")),
        ("third", &third, json!({"file": second})),
    ] {
        board["assets"][name] = board["assets"]["output"].clone();
        board["assets"][name]["sha256"] = json!(sha);
        board["assets"][name]["made_by"]["input"] = input;
    }
    record_the_output_with_no_input(&evidence, &output);
    let reply = exported(&evidence, &[&board]);
    assert_eq!(reply["outcome"], "exported", "{reply}");
    let named = [
        json!(["warning", "output", "source"]),
        json!(["warning", "second", "output"]),
        json!(["warning", "third", "second"]),
    ];
    assert_eq!(unproven_in(&reply), named, "{reply}");
}

#[test]
fn a_saved_still_names_an_output_whose_input_cannot_be_shown() {
    let evidence = store_of_every_digit("1790-stale-still");
    let [source, output] =
        ["a source", "an output"].map(|text| common::put(&evidence.0, text.as_bytes()));
    let board = board_naming(&output, &source, json!("source"));
    let saved = || {
        let press = json!({"call": "input", "at": 705_600_000, "panel": "main",
            "event": {"type": "action", "action": "save_still"}});
        let mut reply = run_with_a_state_folder(&evidence, &[&board], press);
        let card = reply["clip"].take();
        assert_eq!(card["outcome"], "written", "{card}");
        card
    };
    assert_eq!(saved()["warnings"], Value::Null);

    record_the_output_with_no_input(&evidence, &output);
    let warned = saved();
    let first = &warned["warnings"][0];
    assert_eq!(first["code"], "made_from_unknown", "{warned}");
    assert_eq!(first["entry"], "output", "{warned}");
}

#[test]
fn an_output_is_stale_after_a_restart_though_the_revision_that_first_held_it_is_gone() {
    let evidence = store_of_every_digit("1790-stale-forgotten");
    let mut side = open(&evidence, json!([]));
    let first = shown_as_recorded(&mut side, board_made_from(&hash_of("a")));
    let swapped = shown_as_recorded(&mut side, board_made_from(&hash_of("b")));
    let before = stale_inputs(&row_of(&mut side, LISTING));
    assert_eq!(before.len(), 1, "before the restart: {before:?}");
    drop(side);
    forget(&evidence, first["hash"].as_str().expect("a hash"));

    let mut again = open(&evidence, json!([first, swapped]));
    let after = row_of(&mut again, LISTING);
    assert_eq!(stale_inputs(&after), before, "after the restart: {after}");
}

#[test]
fn an_output_whose_revisions_name_no_one_readable_listing_is_blocked_until_its_job_runs_again() {
    let by_id = (json!("source"), "source".to_string());
    let by_hash = (json!({"file": hash_of("a")}), hash_of("a"));
    for (input, said) in [by_id, by_hash] {
        let evidence = store_of_every_digit("1790-stale-unlisted");
        let board = |output: &str, source: &str, input: &Value| {
            board_naming(&hash_of(output), &hash_of(source), input.clone())
        };
        let mut side = open(&evidence, json!([]));
        let first = shown_as_recorded(&mut side, board("c", "a", &input));
        let swapped = shown_as_recorded(&mut side, board("c", "b", &input));
        drop(side);

        let older = [&first, &swapped].map(as_older_hubs_recorded);
        let two_listings = [&first, &swapped].map(|row| {
            let mut row = row.clone();
            row["evidence"] = json!([row["hash"], listing_of(&first), listing_of(&swapped)]);
            row
        });
        assert_blocked_as_unknown(&mut open(&evidence, json!(two_listings)), &said);

        let mut side = open(&evidence, json!(older));
        assert_blocked_as_unknown(&mut side, &said);
        let mut retitled = board("c", "b", &input);
        retitled["title"] = json!("Probe again");
        let retitled = shown_as_recorded(&mut side, retitled);
        drop(side);
        let [oldest, old] = older;
        let mut side = open(&evidence, json!([oldest, old, retitled]));
        assert_blocked_as_unknown(&mut side, &said);

        let made_again = match input.is_string() {
            true => input.clone(),
            false => json!({"file": hash_of("b")}),
        };
        shown_as_recorded(&mut side, board("d", "b", &made_again));
        let row = row_of(&mut side, LISTING);
        assert_eq!(row["result"], "PASS", "{row}");
        drop(side);

        forget(&evidence, listing_of(&first));
        forget(&evidence, listing_of(&swapped));
        assert_blocked_as_unknown(&mut open(&evidence, json!([first, swapped])), &said);
    }
}

fn assert_only_unknown(side: &mut Side, output: &str, input: &str) {
    let row = row_of(side, LISTING);
    assert_eq!(row["result"], "BLOCKED", "{row}");
    let blocked = row["blocked"].as_array().expect("what blocks it");
    let named = blocked
        .iter()
        .map(|b| [&b["code"], &b["entry"], &b["input"]]);
    let named: Vec<_> = named.collect();
    assert_eq!(named, [["made_from_unknown", output, input]], "{row}");
}

fn with_a_second_output_of_the_same_bytes(mut board: Value, input: Value) -> Value {
    let mut second = board["assets"]["output"].clone();
    second["made_by"]["input"] = input;
    board["assets"]["second"] = second;
    board
}

#[test]
fn an_output_added_beside_an_unknown_one_of_the_same_bytes_is_never_fresh_once_its_input_changes() {
    let given = hash_of("9");
    let with_other = |output: &str, other: &str| {
        let board = board_made_from(&hash_of("a"));
        let mut board = with_a_second_output_of_the_same_bytes(board, json!(given));
        board["assets"]["output"]["sha256"] = json!(hash_of(output));
        board["assets"]["other"] = board["assets"]["source"].clone();
        board["assets"]["other"]["sha256"] = json!(hash_of(other));
        board
    };
    let evidence = store_of_every_digit("1790-stale-beside-unknown");
    let mut side = open(&evidence, json!([]));
    let first = shown_as_recorded(&mut side, board_made_from(&hash_of("a")));
    drop(side);

    let mut side = open(&evidence, json!([as_older_hubs_recorded(&first)]));
    shown_as_recorded(&mut side, with_other("c", "9"));
    shown_as_recorded(&mut side, with_other("c", "8"));
    shown_as_recorded(&mut side, with_other("d", "8"));
    assert_only_unknown(&mut side, "second", &given);
}

fn beside_one_made_again_from_a(output: &str) -> Value {
    let made_again = json!({"file": hash_of("a")});
    let board = board_made_from(&hash_of("a"));
    let mut board = with_a_second_output_of_the_same_bytes(board, made_again);
    board["assets"]["output"]["sha256"] = json!(hash_of(output));
    board
}

#[test]
fn an_output_put_back_after_a_restart_never_takes_the_input_of_another_of_the_same_bytes() {
    for loses_its_revision in [false, true] {
        let evidence = store_of_every_digit("1790-stale-put-back-later");
        let mut side = open(&evidence, json!([]));
        let first = shown_as_recorded(&mut side, board_made_from(&hash_of("b")));
        let replaced = shown_as_recorded(&mut side, beside_one_made_again_from_a("d"));
        drop(side);
        forget(&evidence, listing_of(&first));
        if loses_its_revision {
            forget(&evidence, first["hash"].as_str().expect("a hash"));
        }

        let mut side = open(&evidence, json!([first, replaced]));
        let put_back = shown_as_recorded(&mut side, beside_one_made_again_from_a("c"));
        assert_only_unknown(&mut side, "output", "source");
        drop(side);
        let mut again = open(&evidence, json!([first, replaced, put_back]));
        assert_only_unknown(&mut again, "output", "source");
    }
}

#[test]
fn an_output_is_blocked_after_a_lost_revision_whatever_later_listings_say_of_its_bytes() {
    let evidence = store_of_every_digit("1790-stale-listed-later");
    let mut side = open(&evidence, json!([]));
    let first = shown_as_recorded(&mut side, board_made_from(&hash_of("b")));
    let replaced = board_naming(&hash_of("d"), &hash_of("a"), json!("source"));
    let replaced = shown_as_recorded(&mut side, replaced);
    let put_back = shown_as_recorded(&mut side, beside_one_made_again_from_a("c"));
    let before = stale_inputs(&row_of(&mut side, LISTING));
    assert_eq!(before.len(), 1, "before the restart: {before:?}");
    drop(side);
    forget(&evidence, listing_of(&first));
    forget(&evidence, first["hash"].as_str().expect("a hash"));

    let mut again = open(&evidence, json!([first, replaced, put_back]));
    assert_only_unknown(&mut again, "output", "source");
}

#[test]
fn an_output_named_in_capitals_is_still_stale_after_a_restart() {
    let evidence = store_of_every_digit("1790-stale-capitals");
    let output = hash_of("c").to_ascii_uppercase();
    let made_from = |source: &str| board_naming(&output, &hash_of(source), json!("source"));
    let mut side = open(&evidence, json!([]));
    let first = shown_as_recorded(&mut side, made_from("a"));
    let swapped = shown_as_recorded(&mut side, made_from("b"));
    let before = stale_inputs(&row_of(&mut side, LISTING));
    assert_eq!(before.len(), 1, "before the restart: {before:?}");
    drop(side);

    let mut again = open(&evidence, json!([first, swapped]));
    assert_eq!(stale_inputs(&row_of(&mut again, LISTING)), before);
}

#[test]
fn an_input_an_older_listing_spells_in_capitals_is_not_taken_for_a_changed_one() {
    let evidence = store_of_every_digit("1790-stale-older-capitals");
    let source = hash_of("a").to_ascii_uppercase();
    let mut side = open(&evidence, json!([]));
    let mut first = shown_as_recorded(&mut side, board_made_from(&source));
    drop(side);
    let listing = common::kept(&evidence.0, listing_of(&first));
    let mut listing: Value = serde_json::from_slice(&listing).expect("a listing");
    let rows = listing["entries"].as_array_mut().expect("its entries");
    let output = rows.iter_mut().find(|row| row["role"] == "job_output");
    output.expect("the output")["made_from"][0]["sha256"] = json!(source);
    first["evidence"][1] = json!(evidence.keep(&listing));

    let row = row_of(&mut open(&evidence, json!([first])), LISTING);
    assert_eq!(row["result"], "PASS", "{row}");
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Kept {
    Whole,
    DocumentAlone,
    Nothing,
}

#[derive(Debug)]
struct History {
    named_by_hash: Option<char>,
    source: [char; 3],
    output_in: [bool; 3],
    kept: [Kept; 3],
}

impl History {
    fn every_one(named_by_hash: Option<char>) -> Vec<History> {
        use Kept::{DocumentAlone, Nothing, Whole};
        let mut every = Vec::new();
        for source in ["aaa", "aab", "abb", "aba"] {
            let digits: Vec<char> = source.chars().collect();
            for output_in in [[true; 3], [false, true, true], [true, true, false]] {
                for first in [Whole, DocumentAlone, Nothing] {
                    for second in [Whole, DocumentAlone, Nothing] {
                        for third in [Whole, DocumentAlone] {
                            every.push(History {
                                named_by_hash,
                                source: [digits[0], digits[1], digits[2]],
                                output_in,
                                kept: [first, second, third],
                            });
                        }
                    }
                }
            }
        }
        every
    }

    fn board(&self, title: &str, rev: usize, has_the_output: bool) -> Value {
        let input = match self.named_by_hash {
            Some(digit) => json!({"files": [hash_of(&digit.to_string())]}),
            None => json!("source"),
        };
        let output = if has_the_output { "c" } else { "d" };
        let source = hash_of(&self.source[rev].to_string());
        let mut board = board_naming(&hash_of(output), &source, input);
        board["title"] = json!(title);
        board
    }

    fn entered(&self) -> usize {
        let first = self.output_in.iter().position(|held| *held);
        first.expect("a revision that holds the output")
    }

    fn shows_the_output(&self) -> bool {
        (0..3).any(|rev| self.output_in[rev] && self.kept[rev] != Kept::Nothing)
    }

    fn shows_the_first_input(&self) -> bool {
        let is_listed = |rev: usize| !self.output_in[rev] || self.kept[rev] == Kept::Whole;
        (0..3).all(is_listed) && !self.kept.contains(&Kept::Nothing)
    }

    fn expected(&self) -> &'static str {
        if !self.shows_the_output() {
            return "PASS";
        }
        let now = self.source[2];
        let shown = self.shows_the_first_input();
        let Some(made_from) = self.named_by_hash else {
            return match (shown, self.source[self.entered()] == now) {
                (false, _) => "BLOCKED",
                (true, true) => "PASS",
                (true, false) => "FAIL",
            };
        };
        let was_ever_an_input = self.source[self.entered()..].contains(&made_from);
        let may_have_been_held =
            self.source.contains(&made_from) || self.kept.contains(&Kept::Nothing);
        match (made_from == now, shown) {
            (true, _) => "PASS",
            (false, true) if was_ever_an_input => "FAIL",
            (false, true) => "PASS",
            (false, false) if may_have_been_held => "BLOCKED",
            (false, false) => "PASS",
        }
    }
}

fn assert_a_restart_reads_only_what_the_history_shows(name: &str, named_by_hash: Option<char>) {
    let every = History::every_one(named_by_hash);
    let doc = |n: usize| format!("01JB1790D{n:017}");
    let claim = |n: usize| format!("claim:01JB1790C{n:017}");
    let evidence = store_of_every_digit(name);
    let world = |recorded: &[Vec<Value>]| {
        let session =
            json!({"thread": "thread-alpha", "name": "alpha", "process": {"pid": 0, "start": 0}});
        let (mut docs, mut claims) = (json!({}), json!({}));
        for (n, rows) in recorded.iter().enumerate() {
            docs[doc(n)] = json!({"panel": "main", "recorded": rows});
            claims[claim(n)] = json!({"session": "alpha", "deliverables": [doc(n)],
                "requirements": [{"id": LISTING, "check": {"kind": "document.closure"}}]});
        }
        json!({"evidence": evidence.0, "record": {}, "packs": [], "sessions": {"alpha": session},
            "panels": {"main": {"rect": [0, 0, 320, 200]}}, "docs": docs, "claims": claims})
    };

    let mut side = Side::open(world(&vec![Vec::new(); every.len()]));
    let mut recorded = Vec::new();
    for (n, history) in every.iter().enumerate() {
        let rows = (0..3).map(|rev| {
            let title = format!("Probe {n} at {rev}");
            let board = history.board(&title, rev, history.output_in[rev]);
            let row = shown_in(&mut side, &doc(n), board);
            match history.kept[rev] {
                Kept::Whole => row,
                Kept::DocumentAlone | Kept::Nothing => as_older_hubs_recorded(&row),
            }
        });
        recorded.push(rows.collect::<Vec<_>>());
    }
    drop(side);
    for (history, rows) in every.iter().zip(&recorded) {
        for (kept, row) in history.kept.iter().zip(rows) {
            if *kept == Kept::Nothing {
                forget(&evidence, row["hash"].as_str().expect("a hash"));
            }
        }
    }

    let mut again = Side::open(world(&recorded));
    let mut wrong = Vec::new();
    for (n, history) in every.iter().enumerate() {
        if !history.output_in[2] {
            let title = format!("Probe {n} put back");
            shown_in(&mut again, &doc(n), history.board(&title, 2, true));
        }
        let read = row_of_claim(&mut again, &claim(n), LISTING);
        if read["result"] != history.expected() {
            let (read, expected) = (&read["result"], history.expected());
            wrong.push(format!("{read}, not {expected}: {history:?}"));
        }
    }
    let of = every.len();
    assert!(
        wrong.is_empty(),
        "{} of {of} wrong:\n{}",
        wrong.len(),
        wrong.join("\n")
    );
}

#[test]
fn an_output_naming_its_input_by_id_is_fresh_after_a_restart_only_where_the_history_shows_it() {
    assert_a_restart_reads_only_what_the_history_shows("1790-stale-table-id", None);
}

#[test]
fn an_output_naming_the_first_content_is_fresh_after_a_restart_only_where_the_history_shows_it() {
    assert_a_restart_reads_only_what_the_history_shows("1790-stale-table-first", Some('a'));
}

#[test]
fn an_output_naming_a_later_content_is_fresh_after_a_restart_only_where_the_history_shows_it() {
    assert_a_restart_reads_only_what_the_history_shows("1790-stale-table-later", Some('b'));
}

#[test]
fn a_question_an_audit_would_ask_waits_until_the_document_is_no_longer_stale() {
    let vase_excused_by_its_own_document = |source: &str| {
        let block = |id: &str, size: Value, y: f64| {
            json!({"id": id, "kind": "mark.box@1", "name": id, "order": "a0",
                "params": {"size": size}, "at": {"pos": [0, y, 0]}})
        };
        json!({"format": 1, "profile": "scene", "title": "Vase", "description": "A vase.", "size": [480, 360],
            "transport": {"span": "1s"}, "requires": {"modules": {"scene3d": "^1"}},
            "checks": [{"kind": "geometry.audit", "scope": "scene", "support": {"floating": ["floor", "vase"]}}],
            "assets": assets(&hash_of("c"), &hash_of(source), json!("source")),
            "items": {"floor": block("floor", json!([4, 0.2, 4]), 0.0), "vase": block("vase", json!([0.2, 0.4, 0.2]), 1.0)}})
    };
    let audit =
        json!({"kind": "geometry.audit", "scope": "scene", "support": {"floating": ["floor"]}});
    let evidence = store_of_every_digit("1790-stale-question");
    let requirements = json!([{"id": LISTING, "check": audit}]);
    let mut side = open_judging(&evidence, json!([]), requirements);
    shown_as_recorded(&mut side, vase_excused_by_its_own_document("a"));
    shown_as_recorded(&mut side, vase_excused_by_its_own_document("b"));
    let stale = row_of(&mut side, LISTING);
    assert_eq!(stale["result"], "BLOCKED", "{stale}");
    assert!(stale["asks"].is_null(), "{stale}");

    shown_as_recorded(&mut side, vase_excused_by_its_own_document("a"));
    let fresh = row_of(&mut side, LISTING);
    let asked = fresh["asks"][0]["exception"]["floating"].as_str();
    assert_eq!(asked, Some("vase"), "the question is asked now: {fresh}");
}

fn a_film_that_speaks_and_cuts_one_take(evidence: &Store, source: &str) -> Value {
    let (wav, pcm) = common::tone(0.2);
    let [take, pcm] = [wav, pcm].map(|bytes| common::put(&evidence.0, &bytes));
    let word = |text: &str, start: i64, end: i64| {
        let [start, end] = [start, end].map(|hundredths| hundredths * 7_056_000);
        json!({"text": text, "start": start, "end": end, "phonemes": []})
    };
    let words = json!({"kind": "bake.words", "analyzer": "charsiu-aligner@1.0.0", "weights": [],
        "pcm_sha256": pcm, "frame": 7_056_000, "words": [word("one", 5, 20), word("two", 25, 40)]});
    let words = evidence.keep(&words);
    let mut assets = assets(&hash_of("c"), source, json!("source"));
    let license = assets["source"]["license"].clone();
    assets["take"] = json!({"sha256": take, "license": license, "attached": [words]});
    json!({"format": 1, "profile": "film", "title": "A take", "description": "A take spoken, and cut by its words.",
        "size": [320, 180], "camera": "cam", "requires": {"modules": {"media": "^1"}},
        "transport": {"frame_rate": [24, 1], "span": "1s", "sample_rate": 48_000},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
                "params": {"projection": "orthographic", "target": [160, 90, 0], "view_width": 320}},
            "cut": {"id": "cut", "kind": "cut.words@1", "name": "Cut", "order": "a1", "params": {"recording": "take", "keep": [0]}}},
        "assets": assets,
        "script": {"narrator": {"name": "A tone", "license": license},
            "lines": {"line": {"t": "0.2s", "text": "one two", "recording": {"asset": "take"}}},
            "captions": {"profile": "netflix-en-adult"}}})
}

#[test]
fn the_rows_a_claim_gets_for_its_brief_its_speech_and_its_cuts_are_blocked_while_it_is_stale() {
    let evidence = store_of_every_digit("1790-stale-default-rows");
    let calls = ["a", "b"].map(|source| {
        let film = a_film_that_speaks_and_cuts_one_take(&evidence, &hash_of(source));
        let show = json!({"call": "deep_show", "session": "sess-alpha", "doc": DOC,
            "document": film, "include": ["issues"]});
        [show, json!({"call": "verdict", "claim": CLAIM})]
    });
    let mut scenario = common::scenario(&evidence.0, &[DOC], json!(calls.concat()));
    scenario["claims"] = json!({CLAIM: {"session": "sess-alpha", "deliverables": [DOC],
        "requirements": [], "brief": {}}});
    let replies = common::replies(&scenario);
    for shown in [&replies[0], &replies[2]] {
        assert_eq!(shown["outcome"], "presented", "{shown}");
    }

    let blocked_as_stale = |judged: &Value| {
        let rows = judged["requirements"].as_array().expect("rows").iter();
        let blocked = rows.filter(|r| r["blocked"][0]["code"] == "derived_stale");
        let mut kinds: Vec<String> = blocked.map(|r| r["kind"].to_string()).collect();
        kinds.sort();
        kinds
    };
    assert!(blocked_as_stale(&replies[1]).is_empty(), "{}", replies[1]);
    let withheld = [
        "cut.heard",
        "film.audit",
        "mix.speech_ratio",
        "narration.transcript@1",
    ];
    let withheld = withheld.map(|kind| json!(kind).to_string());
    assert_eq!(blocked_as_stale(&replies[3]), withheld, "{}", replies[3]);
}

#[test]
fn a_still_saved_on_an_indexed_look_is_refused_while_its_document_is_stale() {
    let mut look = deep_canvas_marks::look::shipped("clean").expect("the clean look");
    look["basis"] = json!({"indexed": {"size": [160, 100], "scale": 2, "palette": ["ground", "ink"],
        "tables": {}, "protected": [], "snap": "integer"}});
    let saved = |name: &str, sources: &[&str]| {
        let evidence = store_of_every_digit(name);
        let look = evidence.keep(&look);
        let boards = sources.iter().map(|source| {
            let mut board = board_made_from(&hash_of(source));
            let license = board["assets"]["source"]["license"].clone();
            board["assets"]["inks"] = json!({"sha256": look, "license": license});
            board["look"] = json!({"asset": "inks@1"});
            board
        });
        let boards: Vec<Value> = boards.collect();
        let press = json!({"call": "input", "at": 705_600_000, "panel": "main",
            "event": {"type": "action", "action": "save_still"}});
        let boards: Vec<&Value> = boards.iter().collect();
        let card = run_with_a_state_folder(&evidence, &boards, press)["clip"].take();
        let files = common::walk(&evidence.0.join("state/exports")).len();
        (card, files)
    };
    let (fresh, files) = saved("1790-stale-indexed-fresh", &["a"]);
    assert_eq!(fresh["outcome"], "written", "{fresh}");
    assert_eq!(files, 1, "{fresh}");

    let (stale, files) = saved("1790-stale-indexed", &["a", "b"]);
    assert_eq!(stale["outcome"], "blocked", "{stale}");
    assert_eq!(stale["code"], "derived_stale", "{stale}");
    assert_eq!(files, 0, "{stale}");
}
