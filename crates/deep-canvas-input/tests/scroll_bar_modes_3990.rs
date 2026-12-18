use deep_canvas::document::check_in;
use deep_canvas::registry::fields::Closure;
use deep_canvas::registry::{BuildSet, Registry, Sealed};
use serde_json::{json, Value};

fn sealed() -> Sealed {
    Registry::new(BuildSet::Full)
        .with(deep_canvas_motion::module::module())
        .with(deep_canvas_input::module::module())
        .seal()
        .expect("the input module seals")
}

fn scroll(h_mode: &str) -> Value {
    json!({
        "format": 1, "id": "doc-1", "profile": "film", "title": "T", "description": "D",
        "size": [100, 100], "requires": {"modules": {"input": "^1"}},
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "items": {
            "list": {"id": "list", "kind": "ui.scroll@1", "layer": "main", "name": "List",
                "order": "a0",
                "params": {"box": [0, 0, 50, 50], "rows": {"count": 3}, "follow_focus": true,
                    "h_mode": h_mode, "v_mode": "auto"}}
        }
    })
}

#[test]
fn a_scrolls_bar_modes_are_closed_lists_of_three_words_and_a_fourth_word_is_refused() {
    let sealed = sealed();
    for name in ["ui.scroll@1.h_mode", "ui.scroll@1.v_mode"] {
        let list = sealed
            .lists
            .iter()
            .find(|l| l.list == name)
            .unwrap_or_else(|| panic!("the seal holds {name}"));
        assert_eq!(list.words, ["off", "auto", "show"], "{name}'s words");
        assert_eq!(
            list.closure,
            Closure::closed(
                "determinism",
                "a scroll needs a bar other than never, when its content passes its box, or always",
                "nothing",
            ),
            "{name}'s closure"
        );
    }
    let shown = check_in(&scroll("show"), &sealed);
    assert!(shown.ok, "{:?}", shown.issues);
    let sometimes = check_in(&scroll("sometimes"), &sealed);
    assert!(
        !sometimes.ok,
        "an h_mode outside off, auto and show is refused"
    );
    assert!(
        sometimes
            .issues
            .iter()
            .any(|i| format!("{i:?}").contains("h_mode")),
        "the refusal names h_mode: {:?}",
        sometimes.issues
    );
}
