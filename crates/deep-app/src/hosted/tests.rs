use std::path::PathBuf;

use deep_shell::ui::{
    point, px, test::TestWindowExt as _, Entity, Modifiers, Pixels, Point, ScrollDelta,
    ScrollEvent, TestAppContext, VisualTestContext, WindowHandle,
};
use serde_json::json;

use super::{mount, unknown_element, Hosted, Taken, Update};
use crate::panel_tree::{Node, Value};

const BLANK: &str = r#"import { View, div } from "@deepbuild/panel";
export default class Blank extends View { render() { return div(); } }
"#;

const COUNTER: &str = r#"import { View, v_flex, Button } from "@deepbuild/panel";
export default class Counter extends View {
  init(_props, cx) { this.n = 0; this.handle = cx.focus_handle(); this.key = ""; }
  render() {
    return v_flex().size_full().track_focus(this.handle).on_key_down((event, cx) => { this.key = event.key; cx.notify(); })
      .child(Button.new("go").w(100).h(40).on_click((_e, cx) => { this.n += 1; this.handle.focus(); cx.notify(); }).child("Go"))
      .child(`pressed ${this.n} ${this.key}`);
  }
}
"#;

fn passes(_: &Node) -> Result<(), String> {
    Ok(())
}

fn held(_: &Node) -> Result<(), String> {
    Err("held".to_owned())
}

fn panel(name: &str, source: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("deep-hosted-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("main.js"), source).unwrap();
    dir
}

fn mounted(
    cx: &mut TestAppContext,
    name: &str,
    source: &str,
    page: Option<serde_json::Value>,
) -> Result<WindowHandle<Hosted>, String> {
    let dir = panel(name, source);
    let view = cx.update(|cx| mount(name, &dir, page.as_ref(), passes, None, cx))?;
    Ok(window_of(cx, view))
}

fn window_of(cx: &mut TestAppContext, view: Entity<Hosted>) -> WindowHandle<Hosted> {
    let window = cx.update(|cx| cx.open_window(Default::default(), |_, _| view).unwrap());
    cx.update_window(window.into(), |_, window, cx| window.render_frame(cx))
        .unwrap();
    window
}

fn texts(cx: &mut TestAppContext, window: WindowHandle<Hosted>) -> Vec<String> {
    fn walk(node: &Node, found: &mut Vec<String>) {
        if node.kind == "text" {
            found.extend(node.text.clone());
        }
        for child in &node.children {
            walk(child, found);
        }
    }
    window
        .update(cx, |view, _, _| {
            let mut found = Vec::new();
            if let Some(tree) = &view.tree {
                walk(tree, &mut found);
            }
            found
        })
        .unwrap()
}

fn node(kind: &'static str, ops: Vec<(&'static str, Value)>, children: Vec<Node>) -> Node {
    Node {
        kind,
        ops,
        children,
        text: None,
    }
}

fn leaf(text: &str) -> Node {
    Node {
        kind: "text",
        ops: Vec::new(),
        children: Vec::new(),
        text: Some(text.to_owned()),
    }
}

fn shown(cx: &mut TestAppContext, tree: Node) -> WindowHandle<Hosted> {
    assert_eq!(unknown_element(&tree), None);
    let window = mounted(cx, "shown", BLANK, None).unwrap();
    window
        .update(cx, |view, _, _| {
            view.stale = false;
            view.tree = None;
            view.first = Some(passes);
            assert!(matches!(view.take(Update::Tree(tree)), Taken::Shown));
        })
        .unwrap();
    cx.update_window(window.into(), |_, window, cx| window.render_frame(cx))
        .unwrap();
    window
}

fn bounds(cx: &mut TestAppContext, window: WindowHandle<Hosted>) -> Vec<[f64; 4]> {
    cx.update_window(window.into(), |_, window, cx| window.render_frame(cx))
        .unwrap();
    window
        .update(cx, |view, _, _| {
            view.bounds
                .borrow()
                .iter()
                .map(|slot| slot.unwrap())
                .collect()
        })
        .unwrap()
}

fn center(laid: [f64; 4]) -> Point<Pixels> {
    point(
        px((laid[0] + laid[2] / 2.) as f32), // size-literal-exception: a test's pointer, at the laid node's center, in no shipped build; review 2027-06-01
        px((laid[1] + laid[3] / 2.) as f32), // size-literal-exception: a test's pointer, at the laid node's center, in no shipped build; review 2027-06-01
    )
}

fn click_go(cx: &mut TestAppContext, window: WindowHandle<Hosted>) -> VisualTestContext {
    let at = center(bounds(cx, window)[1]);
    let mut visual = VisualTestContext::from_window(window.into(), cx);
    visual.simulate_click(at, Modifiers::none());
    visual
}

#[test]
fn a_hosted_tree_may_key_its_elements_by_id() {
    let keyed = node(
        "v_flex",
        vec![
            ("size_full", Value::Flag(true)),
            ("id", Value::Text("board".to_owned())),
        ],
        vec![leaf("alpha")],
    );
    assert_eq!(unknown_element(&keyed), None);
}

#[test]
fn an_id_that_is_not_a_string_is_refused() {
    let odd = node("v_flex", vec![("id", Value::Number(1.))], Vec::new());
    assert_eq!(unknown_element(&odd), Some(".id".to_owned()));
}

#[test]
fn a_click_on_a_panel_button_runs_its_press_in_the_panel() {
    let cx = &mut TestAppContext::single();
    let window = mounted(cx, "click", COUNTER, None).unwrap();
    assert!(texts(cx, window).contains(&"pressed 0 ".to_owned()));
    click_go(cx, window);
    assert!(
        texts(cx, window).contains(&"pressed 1 ".to_owned()),
        "{:?}",
        texts(cx, window)
    );
}

#[test]
fn a_key_typed_after_a_press_focused_the_panel_reaches_its_handler() {
    let cx = &mut TestAppContext::single();
    let window = mounted(cx, "key", COUNTER, None).unwrap();
    click_go(cx, window).simulate_keystrokes("x");
    assert!(
        texts(cx, window).contains(&"pressed 1 x".to_owned()),
        "{:?}",
        texts(cx, window)
    );
}

#[test]
fn a_key_with_no_focus_granted_reaches_no_handler() {
    let cx = &mut TestAppContext::single();
    let window = mounted(cx, "unkeyed", COUNTER, None).unwrap();
    window
        .update(cx, |view, window, cx| window.focus(&view.focus, cx))
        .unwrap();
    VisualTestContext::from_window(window.into(), cx).simulate_keystrokes("x");
    assert!(
        texts(cx, window).contains(&"pressed 0 ".to_owned()),
        "{:?}",
        texts(cx, window)
    );
}

#[test]
fn a_timer_runs_in_the_panel_and_its_focus_move_is_refused() {
    let cx = &mut TestAppContext::single();
    let source = r#"import { View, div } from "@deepbuild/panel";
export default class Ticks extends View {
  init(_props, cx) { this.n = 0; this.handle = cx.focus_handle(); cx.timer.every(100, () => { this.n += 1; this.handle.focus(); cx.notify(); }); }
  render() { return div().track_focus(this.handle).child(`ticks ${this.n}`); }
}
"#;
    let window = mounted(cx, "ticks", source, None).unwrap();
    cx.executor()
        .advance_clock(std::time::Duration::from_millis(250));
    cx.run_until_parked();
    let shown = texts(cx, window);
    assert!(
        shown
            .iter()
            .any(|text| text != "ticks 0" && text.starts_with("ticks ")),
        "{shown:?}"
    );
    window
        .update(cx, |view, window, _| {
            assert_eq!(view.owner, None);
            assert!(!view.focus.is_focused(window));
        })
        .unwrap();
}

#[test]
fn a_scrolled_region_moves_its_rows_in_the_app() {
    let cx = &mut TestAppContext::single();
    let rows = (0..10)
        .map(|_| {
            node(
                "div",
                vec![("h", Value::Number(50.)), ("min_h", Value::Number(50.))],
                Vec::new(),
            )
        })
        .collect();
    let region = node(
        "v_flex",
        vec![
            ("h", Value::Number(100.)),
            ("id", Value::Text("rows".to_owned())),
            ("overflow_y_scroll", Value::Flag(true)),
        ],
        rows,
    );
    let window = shown(
        cx,
        node(
            "v_flex",
            vec![("size_full", Value::Flag(true))],
            vec![region],
        ),
    );
    let laid = bounds(cx, window);
    let (before, at) = (laid[2][1], center(laid[1]));
    let mut visual = VisualTestContext::from_window(window.into(), cx);
    visual.simulate_mouse_move(at, None::<deep_shell::ui::MouseButton>, Modifiers::none());
    visual.simulate_event(ScrollEvent {
        position: at,
        delta: ScrollDelta::Pixels(point(px(0.), px(-60.))), // size-literal-exception: a test's scroll, in no shipped build; review 2027-06-01
        ..Default::default()
    });
    let after = bounds(cx, window)[2][1];
    assert!(
        after < before,
        "the first row stayed at {before} after a scroll"
    );
}

#[test]
fn a_record_move_draws_every_live_panel_again_with_the_record() {
    let cx = &mut TestAppContext::single();
    let source = r#"import { View, div, sessions } from "@deepbuild/panel";
export default class Count extends View { render() { return div().child(`sessions ${sessions().length}`); } }
"#;
    crate::push_record(json!({ "needs_you": {}, "sessions": [] }));
    let window = mounted(cx, "record", source, None).unwrap();
    assert_eq!(texts(cx, window), vec!["sessions 0".to_owned()]);
    crate::push_record(json!({ "needs_you": {}, "sessions": [{}, {}] }));
    cx.update(crate::refresh_panels);
    assert_eq!(texts(cx, window), vec!["sessions 2".to_owned()]);
}

#[test]
fn a_first_tree_the_rules_refuse_is_never_shown() {
    let cx = &mut TestAppContext::single();
    let dir = panel("held", BLANK);
    let mounted = cx.update(|cx| mount("held", &dir, None, held, None, cx).map(drop));
    assert_eq!(mounted, Err("held".to_owned()));
}

#[test]
fn a_panel_using_a_component_outside_the_hosted_set_is_refused_by_name() {
    let cx = &mut TestAppContext::single();
    let source = r#"import { View, v_flex, DataTable } from "@deepbuild/panel";
export default class Table extends View { render() { return v_flex().size_full().child(DataTable.new("rows")); } }
"#;
    let refused = mounted(cx, "table", source, None).map(drop);
    assert_eq!(refused, Err("unknown_element DataTable".to_owned()));
    let odd = node(
        "v_flex",
        vec![("role", Value::Text("slider".to_owned()))],
        Vec::new(),
    );
    assert_eq!(unknown_element(&odd), Some(".role".to_owned()));
}

#[test]
fn a_panel_that_fails_before_its_first_tree_is_never_shown() {
    let cx = &mut TestAppContext::single();
    let source = r#"import { View } from "@deepbuild/panel";
export default class Throws extends View { render() { throw new Error("thrown"); } }
"#;
    let failed = mounted(cx, "throws", source, None).map(drop).unwrap_err();
    assert!(failed.contains("thrown"), "{failed}");
}

#[test]
fn a_panel_that_runs_forever_is_stopped_and_never_shown() {
    let cx = &mut TestAppContext::single();
    let source = r#"import { View } from "@deepbuild/panel";
export default class Spins extends View { render() { for (;;) {} } }
"#;
    let failed = mounted(cx, "spins", source, None).map(drop).unwrap_err();
    assert!(failed.contains("fuel"), "{failed}");
}

#[test]
fn a_failed_update_keeps_the_last_good_tree_marked_stale() {
    let cx = &mut TestAppContext::single();
    let source = r#"import { View, div, Button } from "@deepbuild/panel";
export default class Breaks extends View {
  init() { this.broken = false; }
  render() {
    if (this.broken) throw new Error("broke");
    return div().size_full().child(div()).child(Button.new("go").w(100).h(40).on_click((_e, cx) => { this.broken = true; cx.notify(); }).child("Go"));
  }
}
"#;
    let window = mounted(cx, "breaks", source, None).unwrap();
    let at = center(bounds(cx, window)[2]);
    VisualTestContext::from_window(window.into(), cx).simulate_click(at, Modifiers::none());
    window
        .update(cx, |view, _, _| {
            assert!(view.stale);
            assert!(view.tree.is_some());
        })
        .unwrap();
}

#[test]
fn the_styles_installed_panels_use_are_drawn() {
    let cx = &mut TestAppContext::single();
    let inner = node(
        "div",
        vec![("w", Value::Number(10.)), ("h", Value::Number(10.))],
        Vec::new(),
    );
    let [r, g, b] = deep_canvas_marks::modules::clean().light["raised"];
    let shade = format!("#{:06x}", u32::from_be_bytes([0, r, g, b]));
    let boxed = node(
        "div",
        vec![
            ("border", Value::Number(6.)),
            ("border_color", Value::Text(shade)),
            ("min_h", Value::Number(70.)),
        ],
        vec![inner],
    );
    let grows = node(
        "div",
        vec![
            ("flex_1", Value::Flag(true)),
            ("text_right", Value::Flag(true)),
            ("opacity", Value::Number(0.5)),
            ("font_semibold", Value::Flag(true)),
            ("font_bold", Value::Flag(true)),
            ("text_size", Value::Number(20.)),
        ],
        vec![leaf("x")],
    );
    let window = shown(
        cx,
        node(
            "v_flex",
            vec![("size_full", Value::Flag(true))],
            vec![boxed, grows],
        ),
    );
    let laid = bounds(cx, window);
    assert_eq!(
        laid[2][0] - laid[0][0],
        6.0,
        "the border moved nothing: {laid:?}"
    );
    assert!(
        laid[1][3] >= 58.0,
        "the box ignored its minimum height: {laid:?}"
    );
    assert!(
        laid[3][3] > laid[1][3],
        "the text didn't grow into the space left: {laid:?}"
    );
}

#[test]
fn each_page_runs_with_its_own_props() {
    let cx = &mut TestAppContext::single();
    let source = r#"import { View, div } from "@deepbuild/panel";
export default class Board extends View { init(props) { this.id = props.page.params.id; } render() { return div().child(`board ${this.id}`); } }
"#;
    let a = mounted(
        cx,
        "pages",
        source,
        Some(json!({ "name": "board", "params": { "id": "a" } })),
    )
    .unwrap();
    let b = mounted(
        cx,
        "pages",
        source,
        Some(json!({ "name": "board", "params": { "id": "b" } })),
    )
    .unwrap();
    assert_eq!(texts(cx, a), vec!["board a".to_owned()]);
    assert_eq!(texts(cx, b), vec!["board b".to_owned()]);
}

#[test]
fn a_press_writes_the_clipboard_only_when_granted_as_declared() {
    let cx = &mut TestAppContext::single();
    let source = r#"import { View, div, Button } from "@deepbuild/panel";
export default class Copies extends View {
  render() { return div().size_full().child(div()).child(Button.new("go").w(100).h(40).on_click((_e, cx) => cx.write_to_clipboard("copied")).child("Go")); }
}
"#;
    let dir = panel("copies", source);
    std::fs::write(
        dir.join("gpui-shell.json"),
        r#"{"capabilities":{"clipboard":{"write":true}}}"#,
    )
    .unwrap();
    let click = |cx: &mut TestAppContext| {
        let view = cx
            .update(|cx| mount("copies", &dir, None, passes, None, cx))
            .unwrap();
        let window = window_of(cx, view);
        let at = center(bounds(cx, window)[2]);
        VisualTestContext::from_window(window.into(), cx).simulate_click(at, Modifiers::none());
        cx.read_from_clipboard().and_then(|item| item.text())
    };
    assert_eq!(click(cx), None);
    super::grant_declared_clipboard();
    assert_eq!(click(cx), Some("copied".to_owned()));
}

const CRASHES: &str = r#"import { View, div, Button } from "@deepbuild/panel";
export default class Board extends View {
  render() { return div().size_full().child(Button.new("go").w(100).h(40).on_click((_e, _cx) => { for (;;) {} }).child("Go")).child("board 2"); }
}
"#;

fn crashed_three_times(
    cx: &mut TestAppContext,
    name: &str,
    fallback: super::Fallback,
) -> (PathBuf, WindowHandle<Hosted>) {
    let dir = panel(name, CRASHES);
    let view = cx
        .update(|cx| mount(name, &dir, None, passes, Some(fallback), cx))
        .unwrap();
    let window = window_of(cx, view);
    for crash in 1..=3 {
        click_go(cx, window).run_until_parked();
        if crash < 3 {
            assert_eq!(
                texts(cx, window),
                vec!["Go".to_owned(), "board 2".to_owned()],
                "crash {crash}"
            );
        }
    }
    (dir, window)
}

#[test]
fn a_panel_that_crashes_three_times_is_quarantined_with_why() {
    let cx = &mut TestAppContext::single();
    let (dir, window) = crashed_three_times(
        cx,
        "quarantined",
        std::sync::Arc::new(|_| Err("no earlier version".to_owned())),
    );
    let why = window
        .update(cx, |view, _, _| view.quarantined.clone())
        .unwrap();
    assert!(
        why.as_deref()
            .is_some_and(|why| why.contains("fuel") && why.contains("no earlier version")),
        "{why:?}"
    );
    let again = cx
        .update(|cx| mount("quarantined", &dir, None, passes, None, cx))
        .unwrap();
    again.read_with(cx, |view, _| {
        assert!(
            view.quarantined.is_some() && view.panel.is_none(),
            "a quarantined panel loaded again"
        );
    });
}

#[test]
fn a_panel_that_crashes_three_times_runs_its_earlier_version_when_there_is_one() {
    let cx = &mut TestAppContext::single();
    let earlier = panel("rolled-back", CRASHES);
    let (_, window) = crashed_three_times(
        cx,
        "rolled-back",
        std::sync::Arc::new(move |_| {
            std::fs::write(
                earlier.join("main.js"),
                BLANK.replace("div()", "div().child(\"board 1\")"),
            )
            .map_err(|e| e.to_string())
        }),
    );
    cx.run_until_parked();
    assert_eq!(texts(cx, window), vec!["board 1".to_owned()]);
    window
        .update(cx, |view, _, _| assert_eq!(view.quarantined, None))
        .unwrap();
}
