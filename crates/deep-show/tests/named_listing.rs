mod common;

use common::{Side, Store};
use serde_json::{json, Value};

const DOC: &str = "01JB1790D00000000000000021";
const OTHER: &str = "01JB1790D00000000000000022";

fn world(evidence: &Store, recorded: Value, width: u32) -> Value {
    let session =
        json!({"thread": "thread-alpha", "name": "alpha", "process": {"pid": 0, "start": 0}});
    json!({"evidence": evidence.0, "record": {}, "packs": [],
        "sessions": {"alpha": session},
        "panels": {"main": {"rect": [0, 0, width, 200]}},
        "docs": {DOC: {"panel": "main", "recorded": recorded}, OTHER: {"panel": "main"}}})
}

fn board(image: &str) -> Value {
    let license = json!({"id": "cc0", "terms": "CC0 1.0", "shareable": true, "credit": "a #1790 test fixture"});
    json!({"format": 1, "profile": "board", "title": "Probe", "description": "A probe.", "size": [320, 200],
        "assets": {"image": {"sha256": image.repeat(64), "license": license}},
        "items": {"card": {"id": "card", "kind": "rect@1", "name": "card", "order": "a0",
            "params": {"box": [0, 0, 40, 40], "paint": {"fill": {"role": "ink"}}}}}})
}

fn shown(side: &mut Side, doc: &str, image: &str) -> Value {
    let call =
        json!({"call": "deep_show", "session": "alpha", "doc": doc, "document": board(image)});
    let answer = side.line(json!({"call": call}));
    let (reply, presented) = (&answer["reply"], &answer["presented"]);
    assert_eq!(reply["outcome"], "presented", "{reply}");
    assert_eq!(presented["closure"], reply["closure"], "the show's listing");
    presented.clone()
}

fn widened(side: &mut Side, patch: &str, base: &Value, width: u32) -> Value {
    let ops = json!([{"op": "set", "id": "card", "path": "items/card/params/box", "value": [0, 0, width, 40]}]);
    let patch =
        json!({"patch": patch, "doc": DOC, "base": base["rev"], "reason": "a test", "ops": ops});
    let call = json!({"call": "deep_show", "session": "alpha", "doc": DOC, "patch": patch});
    let answer = side.line(json!({"call": call}));
    assert_eq!(answer["reply"]["outcome"], "applied", "{}", answer["reply"]);
    answer["presented"].clone()
}

fn recorded(presented: &Value, beside_the_document: &[&Value]) -> Value {
    let writer = &presented["writer"];
    let [kind, id] = ["kind", "id"].map(|k| writer[k].as_str().expect("a writer"));
    let mut evidence = vec![&presented["hash"]];
    evidence.extend(beside_the_document);
    json!({"rev": presented["rev"], "writer": format!("{kind}:{id}"), "patch": presented["patch"],
        "hash": presented["hash"], "evidence": evidence})
}

#[test]
fn a_revision_that_changes_no_reference_names_the_listing_of_the_one_before_it() {
    let evidence = Store::new("1790-named");
    let mut side = Side::open(world(&evidence, json!([]), 320));
    let first = shown(&mut side, DOC, "a");
    assert!(first["closure"].is_string(), "{first}");
    let wider = widened(&mut side, "01JB1790P00000000000000021", &first, 50);
    assert_eq!(wider["closure"], first["closure"], "a value alone changed");
    let swapped = shown(&mut side, DOC, "b");
    assert_ne!(swapped["closure"], first["closure"], "an asset changed");

    side.line(json!({"world": world(&evidence, json!([]), 400)}));
    let replayed = widened(&mut side, "01JB1790P00000000000000022", &swapped, 60);
    assert_eq!(
        replayed["closure"], swapped["closure"],
        "after the kept calls were played again"
    );
    drop(side);

    let rows = [first, wider, swapped, replayed.clone()];
    let rows: Vec<Value> = rows.iter().map(|p| recorded(p, &[&p["closure"]])).collect();
    let mut again = Side::open(world(&evidence, json!(rows), 320));
    let after = widened(&mut again, "01JB1790P00000000000000023", &replayed, 70);
    assert_eq!(after["closure"], replayed["closure"], "after a restart");
}

#[test]
fn a_restarted_hub_takes_no_listing_it_cannot_tell_for_the_revisions_own() {
    let evidence = Store::new("1790-untold");
    let mut side = Side::open(world(&evidence, json!([]), 320));
    let other = shown(&mut side, OTHER, "a");
    let first = shown(&mut side, DOC, "a");
    let second = shown(&mut side, DOC, "b");
    let third = shown(&mut side, DOC, "a");
    drop(side);
    assert_ne!(first["closure"], third["closure"]);

    let gone = json!("0".repeat(64));
    let own = &third["closure"];
    let untold: [(&str, Vec<&Value>); 4] = [
        ("none", vec![]),
        ("another document's", vec![&other["closure"]]),
        ("one that is gone", vec![&gone]),
        ("two", vec![&first["closure"], own]),
    ];
    for (named, beside) in untold {
        let rows = json!([
            recorded(&second, &[&second["closure"]]),
            recorded(&third, &beside)
        ]);
        let mut again = Side::open(world(&evidence, rows, 320));
        let next = widened(&mut again, "01JB1790P00000000000000024", &third, 50);
        let taken: Vec<&Value> = [&first, &third, &other]
            .iter()
            .map(|p| &p["closure"])
            .collect();
        assert!(next["closure"].is_string(), "{named}: {next}");
        assert!(!taken.contains(&&next["closure"]), "{named}: {next}");
    }
}
