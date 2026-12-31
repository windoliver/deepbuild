use super::{code, Routed};
use serde_json::{json, Value};

fn piece() -> Value {
    json!({
        "items": {"rules": {"kind": "logic@1", "params": {"step_rate": 60, "reads": ["moves"]}}},
        "controls": {"moves": {"kind": "actions", "actions": {"dash": {"keys": ["ShiftLeft+KeyJ"]}}}},
    })
}

fn shown() -> Routed {
    Routed {
        card: false,
        page: Some("s".to_string()),
        keys: true,
        locked: false,
        holder: Value::Null,
        docs: vec![("s".to_string(), piece())],
        t: 0,
    }
}

#[test]
fn a_key_held_with_shift_is_the_key_its_plain_press_is() {
    let read = |stroke: &str| code(stroke).unwrap_or_default();
    assert_eq!(
        ["i", "shift-i", "shift-space"].map(read),
        ["KeyI", "KeyI", "Space"]
    );
}

#[test]
fn a_key_routed_to_the_shown_piece_that_its_core_never_got_still_writes_a_row() {
    let rows = shown().key("KeyK", &json!("canvas"), None);
    assert_eq!(rows.len(), 1, "one row for the one actions control");
    let why = &rows[0]["why"];
    assert_eq!(
        why["kind"], "no_action",
        "a key the core never got reads no_action, as on main"
    );
    assert_eq!(
        rows[0]["dropped"], "control",
        "it is dropped at the control"
    );
}
