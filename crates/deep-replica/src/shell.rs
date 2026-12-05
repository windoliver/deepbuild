//! Opening the app's shell in a window and reading its panels back.

use deep_app::views::{Layout, Shell};
use gpui_kit::base::dock::{DockArea, DockPlacement};
use gpui_kit::test::TestWindowExt as _;
use gpui_kit::*;
use deep_app::panel_tree::{text, texts, Node};
use deep_app::{hosted::Hosted, script_panel::ScriptPanel};

use crate::WINDOW;

pub fn window_size() -> Size<Pixels> {
    size(px(WINDOW.0), px(WINDOW.1))
}

/// The reference window: its size in points at the given scale is the snapshot's frame.
pub fn window_options() -> WindowOptions {
    WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(Bounds {
            origin: Point::default(),
            size: window_size(),
        })),
        titlebar: None,
        focus: false,
        show: false,
        ..Default::default()
    }
}

/// Opens the shell on a layout. `mount` runs in the window first, so a script that registers
/// panels is loaded before the layout names them.
pub fn open_shell(
    layout: &Layout,
    cx: &mut App,
    mount: impl FnOnce(&mut Window, &mut App),
) -> (AnyWindowHandle, Entity<Shell>) {
    open_shell_with(window_options(), layout, cx, mount)
}

pub fn open_shell_with(
    options: WindowOptions,
    layout: &Layout,
    cx: &mut App,
    mount: impl FnOnce(&mut Window, &mut App),
) -> (AnyWindowHandle, Entity<Shell>) {
    gpui_kit::open_window(options, cx, |window, cx| {
        mount(window, cx);
        cx.new(|cx| Shell::new(layout, window, cx))
    })
    .expect("the shell window opens")
}

/// Issue #326: the shell with the question card shown at `card`, and the sidebar's slot holding `panel`, a panel
/// package mounted past install, or, with none, the shipped sidebar. Answers the window and the slot's rect, in
/// window points. A panel that doesn't load leaves its slot empty.
pub fn open_with_card(
    cx: &mut App,
    card: Bounds<Pixels>,
    panel: Option<&std::path::Path>,
) -> (AnyWindowHandle, Bounds<Pixels>) {
    // The sidebar's slot clips whatever fills it: the panel, or the shipped sidebar.
    let layout = Layout {
        sidebar: deep_app::views::EXTENSION.into(),
        ..Layout::shipped("needs-you")
    };
    let (handle, _) = open_shell(&layout, cx, |window, cx| match panel {
        Some(dir) => {
            let runtime = deep_app::new_runtime().expect("the panel runtime");
            if let Ok(view) = deep_app::mount_panel(&runtime, dir, window, cx) {
                deep_app::open::place_extension(view.into(), cx);
            }
            // The runtime outlives the window, as the app's does: its mounted views keep their state.
            std::mem::forget(runtime);
        }
        None => deep_app::open::place_extension(
            deep_app::views::shipped(deep_app::views::Kind::Sidebar, cx),
            cx,
        ),
    });
    let question = deep_app::record::history()
        .iter()
        .find(|event| event["kind"] == "ask.created")
        .and_then(|ask| ask["data"]["question"].as_str())
        .map_or_else(|| "Nothing needs you.".into(), str::to_owned);
    handle
        .update(cx, |_, window, cx| {
            deep_app::card::present(card, &question, &["Yes", "No"], window, cx)
        })
        .expect("the shell window takes the card");
    handle
        .update(cx, |_, window, cx| window.render_frame(cx))
        .expect("the shell window draws");
    let slot = deep_app::views::slot_bounds().expect("the sidebar's slot was drawn");
    (handle, slot)
}

/// The panels in one region, in tree order, by name.
pub fn panel_names(dock: &DockArea, placement: DockPlacement, cx: &App) -> Vec<&'static str> {
    dock.layout(placement)
        .map(|tree| {
            tree.panels()
                .filter_map(|id| dock.panel(id))
                .map(|panel| panel.panel_name(cx))
                .collect()
        })
        .unwrap_or_default()
}

/// The script panel named `name`, wherever the dock holds it.
pub fn script_panel(dock: &DockArea, name: &str, cx: &App) -> Option<Entity<ScriptPanel>> {
    [
        DockPlacement::Center,
        DockPlacement::Left,
        DockPlacement::Right,
        DockPlacement::Bottom,
    ]
    .into_iter()
    .filter_map(|placement| dock.layout(placement))
    .flat_map(|tree| tree.panels().collect::<Vec<_>>())
    .filter_map(|id| dock.panel(id))
    .find(|panel| panel.panel_name(cx) == name)
    .and_then(|panel| {
        panel
            .as_any()
            .downcast_ref::<Entity<ScriptPanel>>()
            .cloned()
    })
}

/// What a drawn script view described.
pub fn script_tree(view: &Hosted) -> Node {
    view.tree()
        .expect("a drawn script view showed a tree")
        .clone()
}

/// The ask handles a script view's rows are keyed by, top to bottom: every element in its published description
/// whose id is an `ask:<id>` handle (#1459). A handle drawn as text is no row, so a view draws its question.
///
/// This reads the description the script published, not pixels, so a panel that keyed a hidden or zero-size element
/// by a handle would still count it as a row. The kit's planted faults are list faults, which this does catch.
pub fn rows_of(tree: &Node) -> Vec<String> {
    keyed(tree, "ask:").into_iter().map(|(id, _)| id).collect()
}

/// The elements of a script view's description keyed by an id that starts with `prefix` and goes on in letters and
/// digits, top to bottom, each with the text drawn inside it, joined by spaces (#1459): `session:` for
/// `session.row@1`'s rows. Text alone is never a row.
pub fn keyed(tree: &Node, prefix: &str) -> Vec<(String, String)> {
    ided(tree, prefix, "")
}

/// The count each session's row shows, by the row's id (#2018): the text drawn inside the element keyed
/// `session:<id>:count`, where a view draws one.
pub fn counts_of(tree: &Node) -> Vec<(String, String)> {
    ided(tree, "session:", ":count")
}

fn ided(tree: &Node, prefix: &str, suffix: &str) -> Vec<(String, String)> {
    let mut found = Vec::new();
    ided_at(tree, prefix, suffix, &mut found);
    found
}

fn ided_at(node: &Node, prefix: &str, suffix: &str, found: &mut Vec<(String, String)>) {
    let id = text(node, "id")
        .and_then(|id| id.strip_prefix(prefix))
        .and_then(|rest| rest.strip_suffix(suffix))
        .filter(|id| !id.is_empty() && id.chars().all(|c| c.is_ascii_alphanumeric()));
    if let (Some(id), false) = (id, node.kind == "text") {
        found.push((format!("{prefix}{id}"), texts(node).join(" ")));
    }
    for child in &node.children {
        ided_at(child, prefix, suffix, found);
    }
}

#[cfg(test)]
mod tests {
    use super::{counts_of, keyed, rows_of};
    use deep_app::panel_tree::{Node, Value};

    fn el(id: Option<&str>, children: Vec<Node>) -> Node {
        Node {
            kind: "div",
            ops: id
                .map(|id| ("id", Value::Text(id.to_owned())))
                .into_iter()
                .collect(),
            children,
            text: None,
        }
    }

    fn says(text: &str) -> Node {
        Node {
            kind: "text",
            ops: Vec::new(),
            children: Vec::new(),
            text: Some(text.to_owned()),
        }
    }

    /// A row's count is the text inside the element keyed by the row's id and `:count`; the row itself is no count.
    #[test]
    fn a_count_is_read_from_the_element_keyed_for_it() {
        let tree = el(
            None,
            vec![
                el(
                    Some("session:01A"),
                    vec![says("Cart totals"), el(Some("session:01A:count"), vec![says("2")])],
                ),
                el(Some("session:02B"), vec![says("Notes")]),
            ],
        );
        assert_eq!(counts_of(&tree), [("session:01A".to_owned(), "2".to_owned())]);
        assert_eq!(keyed(&tree, "session:").len(), 2);
    }

    /// Rows are the elements keyed by a handle, in order; a handle drawn as text, or an id that isn't a handle, is none.
    #[test]
    fn rows_are_the_elements_keyed_by_handles_in_order() {
        let tree = el(
            None,
            vec![
                says("Needs you"),
                says("ask:01Z"),
                el(Some("ask:01A"), vec![says("First?")]),
                el(Some("row-2"), Vec::new()),
                el(Some("ask:02B"), vec![says("Second?")]),
            ],
        );
        assert_eq!(rows_of(&tree), ["ask:01A", "ask:02B"]);
    }

    /// A keyed row holds the text drawn inside it and none drawn after it.
    #[test]
    fn a_keyed_row_holds_the_text_inside_it() {
        let tree = el(
            None,
            vec![
                el(
                    Some("session:01A"),
                    vec![says("Cart totals"), el(None, vec![says("needs you")])],
                ),
                says("after"),
                el(Some("session:02B"), Vec::new()),
            ],
        );
        assert_eq!(
            keyed(&tree, "session:"),
            [
                ("session:01A".to_owned(), "Cart totals needs you".to_owned()),
                ("session:02B".to_owned(), String::new()),
            ]
        );
    }
}
