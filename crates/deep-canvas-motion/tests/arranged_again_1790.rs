use deep_canvas_motion::arrange::carry_break_outs;
use serde_json::{json, Value};

fn broken_out(was: Value, now: Value) -> Value {
    let scene = |at: Value| {
        json!({"items": {
            "stool": {"kind": "mark.box@1", "at": at},
            "set": {"kind": "arrange@1", "params": {"items": ["stool"], "relations": []}},
        }})
    };
    let mut next = scene(now);
    carry_break_outs(Some(&scene(was)), &mut next);
    next["items"]["set"]["params"]["broken_out"].clone()
}

#[test]
fn a_stool_sent_again_where_it_stands_stays_arranged() {
    let kept = json!({"pos": [0.12345679, 0, 0]});
    let sent = json!({"pos": [0.1234567891, 0.0, 0.0], "rot": [0, 0, 0]});
    assert_eq!(broken_out(kept, sent), Value::Null);
}

#[test]
fn a_stool_moved_from_where_it_stood_breaks_out() {
    for was in [json!({"pos": [0.12345679, 0, 0]}), json!({})] {
        let moved = json!({"pos": [0.5, 0, 0]});
        assert_eq!(broken_out(was, moved), json!(["stool"]));
    }
}
