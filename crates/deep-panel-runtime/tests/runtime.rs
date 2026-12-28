use deep_panel_runtime::{decode, Fault, Limits, Move, Panel, Serial, Value, MAGIC};

const GRID: &str = r##"import { View, div, v_flex, h_flex, Button } from "@deepbuild/panel";
export default class Grid extends View {
  render() {
    const rows = [];
    for (let row = 0; row < 40; row += 1) {
      const cells = [];
      for (let column = 0; column < 5; column += 1) cells.push(div().w(90).h(24).bg("#f8f8f8").child(`${row}:${column}`));
      rows.push(h_flex().gap(6).children(cells));
    }
    return v_flex().size_full().p(12).children(rows).child(Button.new("refresh").child("Refresh"));
  }
}
"##;

const FOCUS: &str = r#"import { View, div, Button } from "@deepbuild/panel";
export default class Focus extends View {
  init(_props, cx) {
    this.focus = cx.focus_handle();
    cx.timer.after(50, () => this.focus.focus());
  }
  render() {
    return div().track_focus(this.focus).child(Button.new("go").on_click(() => this.focus.focus()));
  }
}
"#;

fn panel(render: &str) -> String {
    format!("import {{ View, div }} from \"@deepbuild/panel\";\nexport default class P extends View {{ render() {{ {render} }} }}\n")
}

fn texts(node: &deep_panel_runtime::Node) -> Vec<String> {
    node.text
        .iter()
        .cloned()
        .chain(node.children.iter().flat_map(texts))
        .collect()
}

fn handler(node: &deep_panel_runtime::Node) -> Option<u32> {
    match node.op("on_click") {
        Some(Value::Handler(index)) => Some(*index),
        _ => node.children.iter().find_map(handler),
    }
}

#[test]
fn the_443_node_grid_comes_back_as_a_typed_tree_with_every_cell() {
    let mut grid = Panel::load(GRID, Limits::default()).expect("the grid loads");
    let tree = grid.render().expect("the grid renders");
    assert_eq!(tree.count(), 443);
    assert_eq!(tree.kind, "v_flex");
    let texts = texts(&tree);
    assert!(texts.contains(&"39:4".to_string()) && texts.contains(&"Refresh".to_string()));
    assert_eq!(decode(&grid.bytes).expect("the bytes decode again"), tree);
}

#[test]
fn a_panel_that_loops_forever_is_stopped_by_fuel_and_the_next_panel_still_runs() {
    let mut looping = Panel::load(&panel("for (;;) {} return div();"), Limits::default())
        .expect("the loop loads");
    assert_eq!(looping.render(), Err(Fault::Fuel));
    let mut caught = Panel::load(
        &panel("for (;;) { try { for (;;) {} } catch (e) {} } return div();"),
        Limits::default(),
    )
    .expect("loads");
    assert_eq!(caught.render(), Err(Fault::Fuel));
    let mut finite = Panel::load(&panel("let s = 0; for (let i = 0; i < 100000; i += 1) s += i % 7; return div().child(`s:${s}`);"), Limits::default()).expect("loads");
    assert_eq!(
        texts(&finite.render().expect("a finite loop is not stopped")),
        ["s:299995"]
    );
}

#[test]
fn deep_recursion_and_a_full_heap_are_refused_without_taking_down_the_host() {
    let mut deep = Panel::load(
        &panel("const f = (n) => n === 0 ? 0 : 1 + f(n - 1); return div().child(String(f(1e6)));"),
        Limits::default(),
    )
    .expect("loads");
    assert!(matches!(deep.render(), Err(Fault::Threw(text)) if text.contains("stack")));
    let mut heavy = Panel::load(
        &panel("const held = []; for (;;) held.push(new Array(1 << 16).fill(1.5)); return div();"),
        Limits {
            fuel: 1 << 40,
            heap: 8 << 20,
        },
    )
    .expect("loads");
    assert_eq!(heavy.render(), Err(Fault::Heap(8 << 20)));
    assert_eq!(
        Fault::Heap(256 << 20).to_string(),
        "the panel ran past its 256 MiB heap and was stopped"
    );
}

#[test]
fn a_panel_imports_nothing_but_the_panel_module() {
    let source = "import { readFileSync } from \"node:fs\";\nexport default class P {}\n";
    assert!(
        matches!(Panel::load(source, Limits::default()), Err(Fault::Threw(text)) if text.contains("node:fs"))
    );
    let mut reach = Panel::load(&panel("return div().child([typeof fetch, typeof XMLHttpRequest, typeof require, typeof std, typeof os].join());"), Limits::default()).expect("loads");
    assert_eq!(
        texts(&reach.render().expect("renders")),
        ["undefined,undefined,undefined,undefined,undefined"]
    );
}

#[test]
fn focus_moves_only_on_a_fresh_press_serial() {
    let mut focus = Panel::load(FOCUS, Limits::default()).expect("loads");
    let tree = focus.render().expect("renders");
    assert_eq!(
        focus.advance(60.0).expect("the timer runs"),
        [Move::Refused { handle: 1 }]
    );
    let go = handler(&tree).expect("the button has a handler");
    assert_eq!(
        focus.press(go, Serial(7)).expect("the press runs"),
        [Move::Granted {
            handle: 1,
            serial: Serial(7)
        }]
    );
    assert_eq!(
        focus.press(go, Serial(7)).expect("the press runs"),
        [Move::Refused { handle: 1 }]
    );
    assert_eq!(
        focus.press(go, Serial(8)).expect("the press runs"),
        [Move::Granted {
            handle: 1,
            serial: Serial(8)
        }]
    );
}

#[test]
fn an_answer_says_whether_a_timer_is_still_pending() {
    let mut focus = Panel::load(FOCUS, Limits::default()).expect("loads");
    focus.render().expect("renders");
    assert!(focus.advance_with(10.0).expect("time passes").timers);
    assert!(!focus.advance_with(60.0).expect("the timer runs").timers);
}

#[test]
fn a_tree_that_breaks_panel_tree_1_is_refused() {
    let mut good = Vec::new();
    good.extend(MAGIC.to_le_bytes());
    good.extend(1u32.to_le_bytes());
    good.extend([1, 0, 0, 0, 0]);
    assert_eq!(decode(&good).expect("one empty div").kind, "div");
    let mut wrong_count = good.clone();
    wrong_count[4] = 2;
    assert!(decode(&wrong_count).is_err());
    let mut unknown_kind = good.clone();
    unknown_kind[8] = 200;
    assert!(decode(&unknown_kind).is_err());
    let mut trailing = good.clone();
    trailing.push(0);
    assert!(decode(&trailing).is_err());
    assert!(decode(&good[..good.len() - 1]).is_err());
}
