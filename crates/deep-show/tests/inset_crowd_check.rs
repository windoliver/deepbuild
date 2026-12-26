mod common;

use serde_json::{json, Value};

const DOC: &str = "01JB0687C0000000000000000A";

fn crowd(count: usize) -> Value {
    let mut items = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "perspective", "position": [0, 4, 6], "target": [0, 0, 0], "fov": 40}},
        "floor": {"kind": "mark.box@1", "params": {"size": [6, 0.1, 6], "paint": {"fill": {"role": "muted"}}}, "at": {"pos": [0, -0.05, 0]}},
    });
    for k in 0..count {
        items[format!("patch-{}", k + 1)] = json!({
            "kind": "inset@1",
            "params": {"size": [0.5, 0.5], "project": {"onto": "floor"},
                       "content": {"fill": {"kind": "rect@1", "order": "a0",
                                            "params": {"box": [-100000, -100000, 200000, 200000], "paint": {"fill": {"role": "accent"}}}}}},
            "at": {"pos": [-1.2 + 0.8 * (k % 4) as f64, 0, -1.2 + 0.8 * (k / 4) as f64]},
        });
    }
    let items: serde_json::Map<String, Value> =
        (items.as_object().expect("items").iter().enumerate())
            .map(|(n, (id, item))| {
                let mut item = item.clone();
                item["id"] = json!(id);
                item["name"] = json!(id);
                item["order"] = json!(format!("a{n:04}"));
                (id.clone(), item)
            })
            .collect();
    json!({"format": 1, "profile": "scene", "title": "Crowd", "description": "Projected patches on a floor.",
           "size": [320, 180], "camera": "cam", "requires": {"modules": {"scene3d": "^1", "marks2d": "^1"}},
           "items": items})
}

fn shown(count: usize) -> Value {
    let root = common::temp(&format!("inset-crowd-{count}"));
    let calls = json!([{"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": crowd(count), "include": ["issues"]}]);
    let mut replies = common::replies(&common::scenario(&root, &[DOC], calls));
    let _ = std::fs::remove_dir_all(&root);
    replies.remove(0)
}

#[test]
fn nine_projected_insets_are_refused_at_the_check_naming_each_and_the_limit() {
    let reply = shown(9);
    assert_eq!(reply["outcome"], "refused", "{reply}");
    let issue = (reply["issues"].as_array().into_iter().flatten())
        .find(|i| i["code"] == "over_budget")
        .unwrap_or_else(|| panic!("an over_budget issue: {reply}"));
    for k in 1..=9 {
        let id = format!("patch-{k}");
        assert!(
            issue["ids"]
                .as_array()
                .is_some_and(|ids| ids.contains(&json!(id))),
            "the issue names {id}: {issue}"
        );
    }
    assert!(
        issue["what"].as_str().is_some_and(|w| w.contains('8')),
        "the issue says how many a view holds: {issue}"
    );
}

#[test]
fn eight_projected_insets_pass_the_check() {
    let reply = shown(8);
    assert_eq!(reply["outcome"], "presented", "{reply}");
}
