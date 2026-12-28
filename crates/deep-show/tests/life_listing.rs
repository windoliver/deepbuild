mod common;

use common::Store;
use serde_json::{json, Value};

fn listed(root: &Store, registry: &str) -> Vec<String> {
    let mut names = Vec::new();
    let mut cursor = Value::Null;
    for _ in 0..60 {
        let call =
            json!({"call": "deep_kinds", "op": "list", "registry": registry, "cursor": cursor});
        let reply = common::replies(&common::scenario(&root.0, &[], json!([call]))).remove(0);
        let rows = reply["registries"].as_array().into_iter().flatten();
        for row in rows.filter(|r| r["name"] == registry) {
            let entries = row["entries"].as_array().into_iter().flatten();
            names.extend(entries.filter_map(|e| e["name"].as_str().map(String::from)));
        }
        cursor = reply["next"].clone();
        if !cursor.as_str().is_some_and(|c| !c.is_empty()) {
            return names;
        }
    }
    panic!("deep_kinds list {registry} ends within 60 pages");
}

#[test]
fn deep_kinds_lists_the_life_interface_its_table_layout_and_its_three_checks() {
    let root = Store::new("life-listing");
    let want = [
        ("lib.interface@1", vec!["life.lib@1"]),
        ("data.layout@1", vec!["life.table@1"]),
        (
            "check.kind.doc@1",
            vec!["life.apart", "life.bound", "life.reach"],
        ),
    ];
    let got: Vec<(&str, Vec<&str>)> = want
        .iter()
        .map(|(registry, names)| {
            let listed = listed(&root, registry);
            let mut found: Vec<&str> = names
                .iter()
                .copied()
                .filter(|n| listed.iter().any(|l| l == n))
                .collect();
            found.extend(
                names
                    .iter()
                    .copied()
                    .filter(|n| listed.iter().filter(|l| l == n).count() > 1),
            );
            found.sort_unstable();
            (*registry, found)
        })
        .collect();
    assert_eq!(got, want, "each registry lists each life name once");
}
