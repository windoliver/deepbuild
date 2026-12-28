use std::collections::BTreeSet;

use deep_canvas::document::{check_in, recheck_with, Issue, Packs, Referrers};
use deep_canvas::registry::{BuildSet, Registry};
use serde_json::Value;

fn keys(issues: &[Issue]) -> Vec<(String, Vec<String>, String)> {
    let mut out: Vec<_> = issues
        .iter()
        .map(|i| (i.code.to_string(), i.ids.clone(), i.path.clone()))
        .collect();
    out.sort();
    out
}

#[test]
fn deleting_the_spread_rechecks_the_cards_glued_to_its_pages_as_a_full_check_does() {
    let sealed = Registry::new(BuildSet::Core)
        .with(deep_canvas_popup::module::module())
        .seal()
        .expect("the popup module seals");
    let tent = sealed
        .modules
        .iter()
        .flat_map(|m| &m.shapes.fixtures)
        .find(|f| f.name == "popup-tent")
        .expect("popup registers popup-tent");
    let base = tent.document.clone();
    let prev = check_in(&base, &sealed).issues;
    let mut patched = base.clone();
    let book: Option<Value> = patched["items"]
        .as_object_mut()
        .and_then(|items| items.remove("book"));
    assert!(book.is_some(), "popup-tent holds the spread `book`");
    let full = check_in(&patched, &sealed).issues;
    assert!(
        full.iter()
            .any(|i| i.code == "relation_cycle" && i.ids == ["tent"]),
        "with no spread the tent is glued to nothing: {:?}",
        keys(&full)
    );
    let changed = BTreeSet::from(["book".to_string()]);
    for referrers in [Referrers::of(&base), Referrers::of(&patched)] {
        let incremental = recheck_with(
            &mut patched,
            &prev,
            &changed,
            &sealed,
            &referrers,
            &Packs::default(),
        )
        .unwrap_or_else(|| check_in(&patched, &sealed).issues);
        assert_eq!(keys(&incremental), keys(&full));
    }
}
