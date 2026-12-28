use deep_app::record::View;
use serde_json::{json, Value};

const ID: &str = "01KB2135000000000000000001";
const CREATED: u64 = 1_800_000_000_000;
const UNTIL: u64 = CREATED + 3_600_000;

fn ask() -> String {
    format!("ask:{ID}")
}

fn created() -> Value {
    json!({
        "v": 1, "id": ID, "kind": "ask.created", "writer": "core", "actor": "you", "scope": "you",
        "session": "s2135", "ts": CREATED, "log_pos": 1,
        "data": {
            "kind": "taste", "question": "Which border for the status card?", "owner": "you",
            "options": [{"id": "thin", "label": "Thin"}, {"id": "none", "label": "None"}],
            "recommended": "thin", "default": "thin", "deadline": CREATED + 86_400_000,
        },
    })
}

fn later() -> Value {
    json!({
        "v": 1, "id": "01KB2135000000000000000002", "kind": "ask.later", "writer": "core", "actor": "you",
        "scope": "you", "subject": ask(), "ts": CREATED + 1_000, "log_pos": 2, "data": {"until": UNTIL},
    })
}

fn batched() -> Value {
    json!({
        "v": 1, "id": "01KB2135000000000000000003", "kind": "ask.batched", "writer": "core", "actor": "you",
        "scope": "you", "ts": UNTIL, "log_pos": 3,
        "data": {"batch": "b2135", "asks": [{"ask": ask(), "plan_hash": null}]},
    })
}

fn status(view: &View) -> Value {
    view.inbox
        .iter()
        .find(|row| row["ask"] == ask().as_str())
        .map_or(Value::Null, |row| row["status"].clone())
}

#[test]
fn ac1_eaa170aa_an_ask_whose_later_ended_is_back_in_needs_you() {
    let mut view = View::default();
    view.apply(created());
    view.apply(later());
    assert_eq!(
        status(&view),
        json!("later"),
        "set-up: after a core ask.created and a core ask.later the app's row reads later; inbox {:?}",
        view.inbox
    );
    view.apply(batched());
    assert_eq!(
        status(&view),
        json!("shown"),
        "after a core ask.batched naming the ask its Later has ended, the app's row status; inbox {:?}",
        view.inbox
    );
    let needs_you: Vec<Value> = view.needs_you().into_iter().map(|row| row["ask"].clone()).collect();
    assert!(
        needs_you.contains(&json!(ask())),
        "the ask is back in Needs you as a row in sight; Needs you holds {needs_you:?}"
    );
}
