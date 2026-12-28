use deep_logic::shell::Shell;
use serde_json::{json, Map, Value};

const SIX: [&str; 6] = [
    "title",
    "settings",
    "levels",
    "pause",
    "game_over",
    "credits",
];

fn game(replays: Vec<Value>) -> Result<Shell, Value> {
    let doc = |items: Value| json!({"size": [1280, 720], "items": items});
    let mut screens: Map<String, Value> = (SIX.iter())
        .map(|name| (name.to_string(), json!({"doc": doc(json!({}))})))
        .collect();
    screens.insert(
        "replay".into(),
        json!({"doc": doc(json!({})), "modal": true}),
    );
    let level = doc(json!({
        "match": {"kind": "logic@1", "params": {"emits": {"goal": {"fields": {"speed": "f64"}}}}},
        "behind_net": {"kind": "camera@1", "params": {}},
        "ball": {"kind": "group@1", "params": {}},
    }));
    let params = json!({"screens": screens, "levels": [{"doc": level, "done": "match.done"}], "replays": replays});
    let game = doc(json!({"game": {"kind": "shell@1", "params": params}}));
    Shell::of(&game, &|_| None)
}

fn replay(change: Value) -> Value {
    let mut r = json!({"on": {"kind": "match.goal"}, "camera": "behind_net", "keep": ["ball"], "screen": "replay"});
    r.as_object_mut()
        .unwrap()
        .extend(change.as_object().unwrap().clone());
    r
}

#[test]
fn a_where_keeps_only_the_occurrences_it_passes() {
    let on = json!({"on": {"kind": "match.goal", "where": "speed > 20 && step >= 600"}});
    let shell = game(vec![replay(on)]).unwrap();
    let emitted = |kind: &str, step: i64, speed: f64| {
        let row = json!({"step": step, "t": step * 11_760_000, "kind": kind, "a": 0, "b": 0, "fields": {"speed": speed}});
        shell.replays[0].matches(&Map::from_iter([("match".to_string(), json!([row]))]))
    };
    assert!(emitted("goal", 600, 25.0));
    assert!(!emitted("goal", 600, 12.0));
    assert!(!emitted("goal", 599, 25.0));
    assert!(!emitted("save", 600, 25.0));
}

#[test]
fn a_replay_that_cannot_play_is_refused_by_its_place() {
    let refused = |bad: Value| {
        let r = game(vec![replay(json!({})), replay(bad)]).unwrap_err();
        assert_eq!(r["replay"], 1, "{r}");
        r["code"].as_str().unwrap().to_string()
    };
    let on = json!({"on": {"kind": "match.goal", "where": "spin > 1"}});
    assert_eq!(refused(on), "occurrence.undeclared");
    assert_eq!(refused(json!({"screen": "credits"})), "shell.screen");
    assert_eq!(refused(json!({"camera": "ball"})), "ref_unresolved");
    assert_eq!(refused(json!({"keep": ["crowd"]})), "ref_unresolved");
    assert_eq!(refused(json!({"before": 0, "after": 0})), "out_of_range");
    assert_eq!(refused(json!({"rate": 0})), "out_of_range");
    assert_eq!(refused(json!({"move": "slam"})), "bad_doc");
    let still = json!({"move": {"follow": [[0, 1, 2], [0, 1, 2]]}});
    assert_eq!(refused(still), "bad_doc");
    let nine = game(vec![replay(json!({})); 9]).unwrap_err();
    assert_eq!(nine["code"], "out_of_range", "{nine}");
}
