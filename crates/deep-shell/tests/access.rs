use deep_shell::ui::prelude::*;
use deep_shell::ui::{
    access_tree, bounds, div, point, px, size, App, Context, Dispatcher, Role, TitlebarOptions,
    Window, WindowBounds, WindowHandle, WindowOptions, WINDOW_NODE,
};

struct Sessions {
    ids: Vec<u64>,
}

impl Render for Sessions {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let count = self.ids.len();
        div().size_full().child(
            div()
                .id("sessions")
                .role(Role::List)
                .aria_label("Sessions")
                .flex()
                .flex_col()
                .children(self.ids.iter().enumerate().map(|(index, id)| {
                    div()
                        .id(("session", *id))
                        .role(Role::ListItem)
                        .aria_label(format!("Session {id}"))
                        .aria_position_in_set(index + 1)
                        .aria_size_of_set(count)
                        .aria_row_index(index)
                        .h(px(20.))
                        .child(format!("Session {id}"))
                })),
        )
    }
}

fn open(cx: &mut App, ids: Vec<u64>) -> WindowHandle<Sessions> {
    let options = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(bounds(
            point(px(0.), px(0.)),
            size(px(200.), px(200.)),
        ))),
        titlebar: Some(TitlebarOptions {
            title: Some("DeepBuild".into()),
            ..Default::default()
        }),
        ..WindowOptions::default()
    };
    cx.open_window(options, |_, cx| cx.new(|_| Sessions { ids }))
        .expect("a window")
}

fn tree_of(cx: &mut App, handle: WindowHandle<Sessions>) -> accesskit::TreeUpdate {
    cx.draw_window(handle.window_id());
    cx.update_window(handle.window_id(), |window, _| {
        access_tree(window.title(), window.access_nodes(), 2.)
    })
    .expect("the window is open")
}

fn find<'a>(
    tree: &'a accesskit::TreeUpdate,
    label: &str,
) -> (accesskit::NodeId, &'a accesskit::Node) {
    tree.nodes
        .iter()
        .find(|(_, node)| node.label() == Some(label))
        .map(|(id, node)| (*id, node))
        .unwrap_or_else(|| panic!("no node labelled {label}"))
}

#[test]
fn the_window_tree_nests_each_list_item_under_its_list_in_order_with_its_place_in_the_set() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let handle = open(cx, vec![7, 8, 9]);
    let tree = tree_of(cx, handle);

    let (_, window) = tree
        .nodes
        .iter()
        .find(|(id, _)| *id == WINDOW_NODE)
        .expect("the window node");
    assert_eq!(window.role(), Role::Window);
    assert_eq!(window.label(), Some("DeepBuild"));
    let (list_id, list) = find(&tree, "Sessions");
    assert_eq!(list.role(), Role::List);
    assert_eq!(window.children(), &[list_id]);
    let items: Vec<_> = (7..=9)
        .map(|id| find(&tree, &format!("Session {id}")))
        .collect();
    assert_eq!(
        list.children(),
        items
            .iter()
            .map(|(id, _)| *id)
            .collect::<Vec<_>>()
            .as_slice()
    );
    for (index, (_, item)) in items.iter().enumerate() {
        assert_eq!(item.role(), Role::ListItem);
        assert_eq!(item.position_in_set(), Some(index + 1));
        assert_eq!(item.size_of_set(), Some(3));
        assert_eq!(item.row_index(), Some(index));
    }
    let second = items[1].1.bounds().expect("bounds");
    assert_eq!(
        (second.y0, second.y1),
        (40., 80.),
        "bounds in device pixels at scale 2"
    );
}

#[test]
fn a_session_keeps_its_node_id_when_a_new_session_is_inserted_above_it() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let handle = open(cx, vec![7, 8, 9]);
    let before = tree_of(cx, handle);
    let (eight_before, _) = find(&before, "Session 8");

    let sessions = handle.entity(cx).expect("the root view");
    sessions.update(cx, |s, cx| {
        s.ids.insert(0, 6);
        cx.notify();
    });
    let after = tree_of(cx, handle);
    let (eight_after, eight) = find(&after, "Session 8");
    assert_eq!(eight_after, eight_before, "session 8's node id changed");
    assert_eq!(eight.position_in_set(), Some(3));
    let (six, _) = find(&after, "Session 6");
    assert_ne!(six, eight_before);
}

struct Terminal;

impl Render for Terminal {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div().size_full().child(
            div()
                .id("terminal")
                .role(Role::MultilineTextInput)
                .aria_label("Terminal")
                .size_full()
                .a11y_synthetic_children(|builder| {
                    let first = builder.synthetic_node_id(0);
                    let second = builder.synthetic_node_id(1);
                    for (id, text) in [(first, "ab\n"), (second, "cd")] {
                        let mut run = accesskit::Node::new(Role::TextRun);
                        run.set_value(text);
                        builder.push_child(id, run);
                    }
                    let at = accesskit::TextPosition {
                        node: second,
                        character_index: 1,
                    };
                    builder
                        .parent_node()
                        .set_text_selection(accesskit::TextSelection {
                            anchor: at,
                            focus: at,
                        });
                }),
        )
    }
}

#[test]
fn an_elements_synthetic_text_runs_are_its_children_and_its_caret_points_into_one() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let handle = cx
        .open_window(WindowOptions::default(), |_, cx| cx.new(|_| Terminal))
        .expect("a window");
    cx.draw_window(handle.window_id());
    let tree = cx
        .update_window(handle.window_id(), |window, _| {
            access_tree(window.title(), window.access_nodes(), 2.)
        })
        .expect("the window is open");

    let (_, terminal) = find(&tree, "Terminal");
    let runs: Vec<&str> = terminal
        .children()
        .iter()
        .map(|child| {
            tree.nodes
                .iter()
                .find(|(id, _)| id == child)
                .and_then(|(_, node)| node.value())
                .expect("each child is in the tree with its text")
        })
        .collect();
    assert_eq!(runs, ["ab\n", "cd"]);
    let caret = terminal.text_selection().expect("the caret");
    assert_eq!(caret.focus.node, terminal.children()[1]);
    assert_eq!(caret.focus.character_index, 1);
}
