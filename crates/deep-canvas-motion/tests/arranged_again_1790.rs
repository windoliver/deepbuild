use deep_canvas_motion::arrange::carry_break_outs;
use serde_json::{json, Value};

fn broken_out(was: Option<Value>, now: Option<Value>) -> Value {
    let scene = |at: Option<Value>| {
        let mut stool = json!({"kind": "mark.box@1"});
        if let Some(at) = at {
            stool["at"] = at;
        }
        json!({"items": {
            "stool": stool,
            "set": {"kind": "arrange@1", "params": {"items": ["stool"], "relations": []}},
        }})
    };
    let mut next = scene(now);
    carry_break_outs(Some(&scene(was)), &mut next);
    next["items"]["set"]["params"]["broken_out"].clone()
}

fn placed(x: f64) -> Option<Value> {
    Some(json!({"pos": [x, 0, 0]}))
}

#[test]
fn a_stool_sent_again_where_it_stands_stays_arranged() {
    let sent = json!({"pos": [0.1234567891, 0.0, 0.0], "rot": [0, 0, 0]});
    assert_eq!(broken_out(placed(0.12345679), Some(sent)), Value::Null);
    assert_eq!(broken_out(None, placed(0.0)), Value::Null);
}

#[test]
fn a_stool_moved_from_where_it_stood_breaks_out() {
    for was in [placed(0.12345679), Some(json!({})), None] {
        assert_eq!(broken_out(was, placed(0.5)), json!(["stool"]));
    }
}
