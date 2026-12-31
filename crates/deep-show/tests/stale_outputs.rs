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
    board_with_output(&hash_of("c"), source)
}

fn board_with_output(output: &str, source: &str) -> Value {
    board_naming(output, source, json!("source"))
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
    json!({"rev": presented["rev"], "writer": format!("{kind}:{id}"), "patch": presented["patch"], "hash": presented["hash"]})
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
        [mark.clone()],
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

fn forget(evidence: &Store, recorded: &Value) {
    let hash = recorded["hash"].as_str().expect("a hash");
    std::fs::remove_file(evidence.0.join(&hash[..2]).join(&hash[2..])).expect("removed");
}

#[test]
fn an_output_older_than_the_history_a_restarted_hub_can_read_is_blocked_and_a_later_one_is_not() {
    let evidence = Store::new("1790-stale-forgotten");
    let mut side = open(&evidence, json!([]));
    let first = shown_as_recorded(&mut side, board_made_from(&hash_of("a")));
    let swapped = shown_as_recorded(&mut side, board_made_from(&hash_of("b")));
    let made_again = board_with_output(&hash_of("d"), &hash_of("b"));
    let made_again = shown_as_recorded(&mut side, made_again);
    drop(side);
    forget(&evidence, &first);

    let mut unknown = open(&evidence, json!([first, swapped]));
    for requirement in [LISTING, NUMBERS] {
        let row = row_of(&mut unknown, requirement);
        assert_eq!(row["result"], "BLOCKED", "{row}");
        assert_eq!(row["blocked"][0]["code"], "made_from_unknown", "{row}");
        assert_eq!(row["blocked"][0]["entry"], "output", "{row}");
        assert_eq!(row["blocked"][0]["input"], "source", "{row}");
        assert!(stale_inputs(&row).is_empty(), "{row}");
    }
    assert_ne!(row_of(&mut unknown, FIELDS)["result"], "BLOCKED");
    drop(unknown);

    let mut known = open(&evidence, json!([first, swapped, made_again]));
    let row = row_of(&mut known, LISTING);
    assert_eq!(row["result"], "PASS", "{row}");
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
