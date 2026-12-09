use deep_canvas::document::check_in;
use deep_canvas::registry::{BuildSet, Registry};
use serde_json::json;

#[test]
fn an_animation_layer_is_a_kind_a_build_with_motion_knows() {
    let doc = json!({
        "format": 1, "id": "doc-1", "profile": "film", "title": "T", "description": "D",
        "size": [10, 10],
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "items": {
            "walk": {"id": "walk", "kind": "anim.layer@1", "layer": "main", "name": "Walk",
                "order": "a0",
                "params": {"target": "walk", "order": "a0", "blend": "add", "mute": true,
                    "placements": []}}
        }
    });
    let core = check_in(
        &doc,
        &Registry::new(BuildSet::Core).seal().expect("core seals"),
    );
    assert!(
        core.issues.iter().any(|i| i.code == "module_missing"),
        "{:?}",
        core.issues
    );
    let sealed = Registry::new(BuildSet::Full)
        .with(deep_canvas_motion::module::module())
        .seal()
        .expect("motion seals");
    let result = check_in(&doc, &sealed);
    assert!(result.ok, "{:?}", result.issues);
    assert!(
        result.notices.iter().all(|n| n.code != "unknown_kind"),
        "{:?}",
        result.notices
    );
}
