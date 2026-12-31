mod common;

use common::{Side, Store};
use serde_json::{json, Value};

const DOC: &str = "01JB1790D00000000000000011";
const CLAIM: &str = "claim:01JB1790C00000000000000011";
const LISTING: &str = "req:01JB1790Q00000000000000011";
const NUMBERS: &str = "req:01JB1790Q00000000000000012";
const FIELDS: &str = "req:01JB1790Q00000000000000013";

fn hash_of(digit: &str) -> String {
    digit.repeat(64)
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
    let call = json!({"call": "deep_show", "session": "alpha", "doc": DOC, "document": document});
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
    let judged = side.line(json!({"call": {"call": "verdict", "claim": CLAIM}}));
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
fn an_output_that_was_stale_is_stale_after_the_hub_restarts() {
    let evidence = Store::new("1790-stale-restart");
    let mut side = open(&evidence, json!([]));
    let first = shown_as_recorded(&mut side, board_made_from(&hash_of("a")));
    let swapped = shown_as_recorded(&mut side, board_made_from(&hash_of("b")));
    let mark = [
        "output".to_string(),
        "source".to_string(),
        hash_of("a"),
        hash_of("b"),
    ];
    let before = row_of(&mut side, LISTING);
    assert_eq!(
        stale_inputs(&before),
        std::slice::from_ref(&mark),
        "before the restart: {before}"
    );
    drop(side);

    let mut again = open(&evidence, json!([first, swapped]));
    let after = row_of(&mut again, LISTING);
    assert_eq!(stale_inputs(&after), [mark], "after the restart: {after}");
}

#[test]
fn a_check_that_evaluates_a_stale_document_is_blocked_and_one_that_reads_its_fields_is_not() {
    let evidence = Store::new("1790-stale-checks");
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

fn forget(evidence: &Store, hash: &str) {
    std::fs::remove_file(evidence.0.join(&hash[..2]).join(&hash[2..])).expect("removed");
}

fn assert_blocked_as_unknown(side: &mut Side, input: &str) {
    for requirement in [LISTING, NUMBERS] {
        let row = row_of(side, requirement);
        assert_eq!(row["result"], "BLOCKED", "{row}");
        assert_eq!(row["blocked"][0]["code"], "made_from_unknown", "{row}");
        assert_eq!(row["blocked"][0]["entry"], "output", "{row}");
        assert_eq!(row["blocked"][0]["input"], input, "{row}");
        assert!(stale_inputs(&row).is_empty(), "{row}");
    }
    assert_ne!(row_of(side, FIELDS)["result"], "BLOCKED");
}

#[test]
fn an_output_is_stale_after_a_restart_though_the_revision_that_first_held_it_is_gone() {
    let evidence = Store::new("1790-stale-forgotten");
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
        let evidence = Store::new("1790-stale-unlisted");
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
fn an_output_is_blocked_when_only_a_later_revision_naming_the_same_lost_listing_can_be_read() {
    let evidence = Store::new("1790-stale-lost-twice");
    let mut side = open(&evidence, json!([]));
    let first = shown_as_recorded(&mut side, board_made_from(&hash_of("a")));
    let swapped = shown_as_recorded(&mut side, board_made_from(&hash_of("b")));
    let mut retitled = board_made_from(&hash_of("b"));
    retitled["title"] = json!("Probe again");
    let retitled = shown_as_recorded(&mut side, retitled);
    assert_eq!(listing_of(&swapped), listing_of(&retitled));
    drop(side);
    for row in [&first, &swapped] {
        forget(&evidence, row["hash"].as_str().expect("a hash"));
        forget(&evidence, listing_of(row));
    }

    let mut again = open(&evidence, json!([first, swapped, retitled]));
    assert_only_unknown(&mut again, "output", "source");
}

#[test]
fn an_output_no_listing_holds_is_blocked_though_one_of_the_same_bytes_is_listed() {
    let with_both = |other: &str| {
        let board = board_made_from(&hash_of("a"));
        let mut board = with_a_second_output_of_the_same_bytes(board, json!("other"));
        board["assets"]["other"] = board["assets"]["source"].clone();
        board["assets"]["other"]["sha256"] = json!(hash_of(other));
        board
    };
    let evidence = Store::new("1790-stale-same-bytes");
    let mut side = open(&evidence, json!([]));
    let first = shown_as_recorded(&mut side, board_made_from(&hash_of("a")));
    let added = shown_as_recorded(&mut side, with_both("e"));
    let swapped = shown_as_recorded(&mut side, with_both("f"));
    let before = stale_inputs(&row_of(&mut side, LISTING));
    assert_eq!(before.len(), 1, "before the restart: {before:?}");
    drop(side);

    let [added, swapped] = [&added, &swapped].map(as_older_hubs_recorded);
    let mut again = open(&evidence, json!([first, added, swapped]));
    assert_only_unknown(&mut again, "second", "other");
}

#[test]
fn an_output_is_blocked_when_its_listing_gives_its_input_two_contents() {
    let evidence = Store::new("1790-stale-two-contents");
    let mut side = open(&evidence, json!([]));
    let first = shown_as_recorded(&mut side, board_made_from(&hash_of("b")));
    let made_again = json!({"file": hash_of("a")});
    let swapped = board_made_from(&hash_of("a"));
    let swapped = with_a_second_output_of_the_same_bytes(swapped, made_again);
    let swapped = shown_as_recorded(&mut side, swapped);
    let before = stale_inputs(&row_of(&mut side, LISTING));
    assert_eq!(before.len(), 1, "before the restart: {before:?}");
    drop(side);
    forget(&evidence, listing_of(&first));

    let mut again = open(&evidence, json!([first, swapped]));
    assert_only_unknown(&mut again, "output", "source");
}

#[test]
fn an_output_added_beside_an_unknown_one_of_the_same_bytes_is_never_fresh_once_its_input_changes() {
    let given = hash_of("9");
    let with_other = |output: &str, other: &str| {
        let board = board_made_from(&hash_of("a"));
        let mut board = with_a_second_output_of_the_same_bytes(board, json!({"file": given}));
        board["assets"]["output"]["sha256"] = json!(hash_of(output));
        board["assets"]["other"] = board["assets"]["source"].clone();
        board["assets"]["other"]["sha256"] = json!(hash_of(other));
        board
    };
    let evidence = Store::new("1790-stale-beside-unknown");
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
fn an_output_is_blocked_when_a_later_listing_speaks_only_for_another_of_the_same_bytes() {
    let evidence = Store::new("1790-stale-put-back");
    let mut side = open(&evidence, json!([]));
    let first = shown_as_recorded(&mut side, board_made_from(&hash_of("b")));
    let replaced = shown_as_recorded(&mut side, beside_one_made_again_from_a("d"));
    let put_back = shown_as_recorded(&mut side, beside_one_made_again_from_a("c"));
    let before = stale_inputs(&row_of(&mut side, LISTING));
    assert_eq!(before.len(), 1, "before the restart: {before:?}");
    drop(side);
    forget(&evidence, listing_of(&first));

    let mut again = open(&evidence, json!([first, replaced, put_back]));
    assert_only_unknown(&mut again, "output", "source");
}

#[test]
fn an_output_put_back_after_a_restart_never_takes_the_input_of_another_of_the_same_bytes() {
    for loses_its_revision in [false, true] {
        let evidence = Store::new("1790-stale-put-back-later");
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
fn an_output_whose_first_listing_is_lost_is_stale_when_a_later_revision_and_its_listing_speak_for_it()
{
    let evidence = Store::new("1790-stale-later-listing");
    let mut side = open(&evidence, json!([]));
    let first = shown_as_recorded(&mut side, board_made_from(&hash_of("a")));
    let swapped = shown_as_recorded(&mut side, board_made_from(&hash_of("b")));
    let before = stale_inputs(&row_of(&mut side, LISTING));
    assert_eq!(before.len(), 1, "before the restart: {before:?}");
    drop(side);
    forget(&evidence, listing_of(&first));

    let mut again = open(&evidence, json!([first, swapped]));
    let after = row_of(&mut again, LISTING);
    assert_eq!(stale_inputs(&after), before, "after the restart: {after}");
}

fn forget_whole(evidence: &Store, recorded: &Value) {
    forget(evidence, listing_of(recorded));
    forget(evidence, recorded["hash"].as_str().expect("a hash"));
}

#[test]
fn an_output_listed_with_no_input_stays_fresh_though_an_older_revision_is_lost() {
    let evidence = Store::new("1790-stale-imported");
    let mut side = open(&evidence, json!([]));
    let made_first = board_naming(&hash_of("d"), &hash_of("a"), json!("source"));
    let first = shown_as_recorded(&mut side, made_first);
    let from_no_asset = board_naming(&hash_of("c"), &hash_of("a"), json!(hash_of("9")));
    let imported = shown_as_recorded(&mut side, from_no_asset);
    assert_eq!(row_of(&mut side, LISTING)["result"], "PASS");
    drop(side);
    forget_whole(&evidence, &first);

    let mut again = open(&evidence, json!([first, imported]));
    let row = row_of(&mut again, LISTING);
    assert_eq!(row["result"], "PASS", "{row}");
}

#[test]
fn an_output_put_back_is_blocked_though_another_of_its_bytes_is_listed_with_no_input() {
    let evidence = Store::new("1790-stale-put-back-imported");
    let mut side = open(&evidence, json!([]));
    let first = shown_as_recorded(&mut side, board_made_from(&hash_of("b")));
    let beside_an_import = |output: &str| {
        let board = board_made_from(&hash_of("a"));
        let mut board = with_a_second_output_of_the_same_bytes(board, json!(hash_of("9")));
        board["assets"]["output"]["sha256"] = json!(hash_of(output));
        board
    };
    let replaced = shown_as_recorded(&mut side, beside_an_import("d"));
    drop(side);
    forget_whole(&evidence, &first);

    let mut again = open(&evidence, json!([first, replaced]));
    shown_as_recorded(&mut again, beside_an_import("c"));
    assert_only_unknown(&mut again, "output", "source");
}

#[test]
fn a_stale_output_that_names_its_input_by_hash_is_blocked_once_its_first_revision_is_lost() {
    let evidence = Store::new("1790-stale-by-hash-lost");
    let mut side = open(&evidence, json!([]));
    let made_from_a = json!({"file": hash_of("a")});
    let made = board_naming(&hash_of("c"), &hash_of("a"), made_from_a.clone());
    let first = shown_as_recorded(&mut side, made);
    let swapped = board_naming(&hash_of("c"), &hash_of("b"), made_from_a);
    let swapped = shown_as_recorded(&mut side, swapped);
    let before = stale_inputs(&row_of(&mut side, LISTING));
    assert_eq!(before.len(), 1, "before the restart: {before:?}");
    drop(side);
    forget_whole(&evidence, &first);

    let mut again = open(&evidence, json!([first, swapped]));
    assert_only_unknown(&mut again, "output", &hash_of("a"));
}

#[test]
fn an_output_listed_with_no_input_is_blocked_once_a_later_revision_is_lost() {
    let evidence = Store::new("1790-stale-imported-then-lost");
    let mut side = open(&evidence, json!([]));
    let made_first = board_naming(&hash_of("d"), &hash_of("a"), json!("source"));
    let first = shown_as_recorded(&mut side, made_first);
    let imported = board_naming(&hash_of("c"), &hash_of("a"), json!(hash_of("9")));
    let holding = |other: &str| {
        let mut board = imported.clone();
        board["assets"]["other"] = board["assets"]["source"].clone();
        board["assets"]["other"]["sha256"] = json!(hash_of(other));
        board
    };
    let listed = shown_as_recorded(&mut side, imported.clone());
    let held = shown_as_recorded(&mut side, holding("9"));
    let swapped = shown_as_recorded(&mut side, holding("8"));
    let before = stale_inputs(&row_of(&mut side, LISTING));
    assert_eq!(before.len(), 1, "before the restart: {before:?}");
    drop(side);
    forget_whole(&evidence, &first);
    forget_whole(&evidence, &held);
    forget(&evidence, listing_of(&swapped));

    let mut again = open(&evidence, json!([first, listed, held, swapped]));
    assert_only_unknown(&mut again, "output", &hash_of("9"));
}

#[test]
fn a_hub_jobs_output_that_was_stale_is_stale_after_the_hub_restarts() {
    let given_to_the_job = json!({"file": hash_of("a"), "side": [hash_of("e")]});
    let made = |source: &str| {
        let input = given_to_the_job.clone();
        board_naming(&hash_of("c"), &hash_of(source), input)
    };
    let evidence = Store::new("1790-stale-job");
    let mut side = open(&evidence, json!([]));
    let first = shown_as_recorded(&mut side, made("a"));
    let swapped = shown_as_recorded(&mut side, made("b"));
    let before = stale_inputs(&row_of(&mut side, LISTING));
    assert_eq!(before.len(), 1, "before the restart: {before:?}");
    drop(side);

    let mut again = open(&evidence, json!([first, swapped]));
    let after = row_of(&mut again, LISTING);
    assert_eq!(stale_inputs(&after), before, "after the restart: {after}");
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
    let evidence = Store::new("1790-stale-question");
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
