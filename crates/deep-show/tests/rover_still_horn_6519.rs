mod common;

use common::Store;
use serde_json::{json, Value};

const DOC: &str = "01JB6519R0VER0000000000001";
const F: i64 = 705_600_000;
const MS: i64 = F / 1000;
const STEP: i64 = F / 60;
const DISPLAY: &str = "37D8832A-2D66-02CA-B9F7-8F30A301B230";

fn rover(store: &Store) -> Value {
    let program = include_bytes!("../gallery/input_03_rover.wasm");
    let sha = common::put(&store.0, program);
    let text = include_str!("../gallery/input_03_rover.json");
    let document: Value = serde_json::from_str(text).expect("the rover page");
    assert_eq!(document["items"]["game"]["params"]["program"], json!(sha));
    document
}

fn room(store: &Store, latched: bool, calls: &[Value]) -> Vec<Value> {
    let mut scenario = common::scenario(&store.0, &[DOC], json!(calls));
    if latched {
        scenario["clock"] = json!({"lead": 2 * MS, "check": MS / 2});
        scenario["displays"] = json!([{"uuid": DISPLAY, "bounds": [0, 0, 1512, 982], "scale": 2,
            "refresh_hz": 120, "next_vsync": F / 120, "color_space": "p3"}]);
        scenario["window"] = json!([1200, 700]);
    }
    let answer = common::run(&scenario);
    let replies = answer["replies"].as_array().cloned();
    replies.unwrap_or_else(|| panic!("deep-show run answered no replies: {answer}"))
}

fn input(ms: i64, event: Value) -> Value {
    json!({"call": "input", "at": ms * MS, "panel": "main", "doc": DOC, "event": event, "hid": true})
}

fn as_the_app_sends(document: &Value) -> Vec<Value> {
    let space = |phase: &str| json!({"type": "key", "code": "Space", "key": " ", "phase": phase});
    vec![
        json!({"call": "deep_show", "at": 2 * MS, "session": "sess-alpha", "doc": DOC, "document": document}),
        input(1017, json!({"type": "down", "pos": [400, 300]})),
        input(1050, json!({"type": "up", "pos": [400, 300]})),
        input(2017, space("down")),
        input(2116, space("up")),
    ]
}

fn picture(reply: &Value) -> Value {
    let layers = reply["presented"]["layers"].as_array().into_iter().flatten();
    let own = layers.filter(|l| l["doc"] == DOC).collect::<Vec<_>>();
    json!(own.iter().map(|l| json!({"picture": l["picture"], "keys": l["keys"], "from": l["from"],
        "page": !l["page"].is_null()})).collect::<Vec<_>>())
}

fn honks(store: &Store, latched: bool, calls: &[Value], t: i64) -> Value {
    let mut all = calls.to_vec();
    all.push(json!({"call": "eval", "at": 4000 * MS, "doc": DOC, "t": t, "arrays": ["game.honks"]}));
    room(store, latched, &all).last().expect("the eval's reply")["arrays"]["game.honks"].clone()
}

fn reading(latched: bool) -> Value {
    let store = Store::new(&format!("rover-horn-{latched}"));
    let calls = as_the_app_sends(&rover(&store));
    let replies = room(&store, latched, &calls);
    assert_eq!(replies[0]["outcome"], "presented", "{}", replies[0]);
    let calls_read: Vec<Value> = (1..calls.len())
        .map(|k| json!({"event": calls[k]["event"], "at_ms": calls[k]["at"].as_i64().unwrap_or(0) / MS,
            "appended": replies[k]["appended"], "refused": replies[k]["refused"],
            "outcome": replies[k]["outcome"], "picture": picture(&replies[k])}))
        .collect();
    let entries: Vec<i64> = (1..calls.len())
        .flat_map(|k| replies[k]["appended"].as_array().cloned().unwrap_or_default())
        .filter_map(|e| e["t"].as_i64())
        .collect();
    let last = entries.iter().max().copied();
    let at = |t: i64| json!({"t": t, "seconds": t as f64 / F as f64, "honks": honks(&store, latched, &calls, t)});
    let times = last.map(|t| json!([at(t), at(t + STEP), at(3508 * MS)]));
    json!({"latched": latched, "shown": picture(&replies[0]), "calls": calls_read,
        "entry_times": entries, "honks": times})
}

#[test]
fn the_rover_page_after_space_as_the_app_sends_it_reads_its_replies_its_pictures_and_honks() {
    for latched in [false, true] {
        let read = reading(latched);
        println!("HORN {read}");
        assert!(
            read["calls"].as_array().is_some_and(|c| c.len() == 4),
            "each of the four inputs has a reply: {read}"
        );
    }
}
