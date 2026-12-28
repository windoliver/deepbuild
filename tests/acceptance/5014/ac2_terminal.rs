use std::sync::{Arc, MutexGuard};

use deep_shell::ui::test::TestWindowExt as _;
use deep_shell::ui::{AnyWindowHandle, AppContext as _, TestAppContext};
use serde_json::{json, Value};

use crate::hub::{StandIn, TERMINAL_SUBSCRIBE};
use crate::idle::{grid_reads_since, idle_for, one_frame_after_push, QUIET, SETTLE};
use crate::scripted::record_answer;
use crate::window::{frame, open, show, NOW};

pub const ZERO_READS: &str = "ac2_terminal::ac2_a_terminal_tab_shown_on_an_idle_shell_makes_0_grid_reads_over_10_s";

const SESSION: &str = "01KB5014TERMSESS0000000001";
const COLS: u64 = 20;
const FG: &str = "#ffffff";
const BG: &str = "#000000";
const PROMPT: [&str; 3] = ["$", "", ""];
const TYPED: [&str; 3] = ["$ ls", "README.md", ""];

fn event(log_pos: u64) -> Value {
    match log_pos {
        1 => json!({"v": 1, "id": "01KB5014TERM00000000000001", "kind": "session.start", "writer": "hook",
                    "session": SESSION, "ts": NOW - 3_600_000, "log_pos": 1,
                    "data": {"agent": "claude-code", "worktree": "~/src/shop", "branch": "feat/cart", "thread": SESSION}}),
        _ => json!({"v": 1, "id": "01KB5014TERM00000000000002", "kind": "task.created", "writer": "app",
                    "session": SESSION, "ts": NOW - 3_500_000, "log_pos": 2,
                    "data": {"task_ref": "task:01KB5014TASK0000000000001", "thread": SESSION, "owner": "you",
                             "title": "Cart totals round to the cent"}}),
    }
}

fn runs(text: &str) -> Value {
    if text.is_empty() {
        json!([])
    } else {
        json!([[0, text.chars().count(), FG, BG]])
    }
}

fn glyphs(text: &str) -> Value {
    let placed: Vec<Value> = text
        .chars()
        .enumerate()
        .filter(|(_, g)| !g.is_whitespace())
        .map(|(col, g)| json!({ "col": col, "g": g.to_string() }))
        .collect();
    json!(placed)
}

fn whole_grid(rows: &[&str], revision: u64, cursor: (usize, usize)) -> Value {
    json!({
        "revision": revision, "cols": COLS, "fg": FG, "bg": BG,
        "cursor": { "x": cursor.0, "y": cursor.1 },
        "text": rows,
        "runs": rows.iter().map(|row| runs(row)).collect::<Vec<_>>(),
        "glyphs": rows.iter().map(|row| glyphs(row)).collect::<Vec<_>>(),
    })
}

fn changed_rows(rows: &[(usize, &str)], revision: u64, cursor: (usize, usize)) -> Value {
    json!({
        "cells": {
            "revision": revision,
            "cursor": { "x": cursor.0, "y": cursor.1 },
            "rows": rows.iter().map(|(y, text)| json!({ "y": y, "text": text, "runs": runs(text), "glyphs": glyphs(text) })).collect::<Vec<_>>(),
        }
    })
}

fn canvas_user(params: &Value) -> Value {
    match params["call"]["call"].as_str() {
        Some("tab") => json!({ "drawn": [{ "text": "zsh" }] }),
        Some("cells") => whole_grid(&PROMPT, 1, (2, 0)),
        _ => json!({}),
    }
}

fn terminal_hub() -> StandIn {
    StandIn::start(Arc::new(|method: &str, params: &Value| match method {
        "canvas.user" => canvas_user(params),
        TERMINAL_SUBSCRIBE => json!({ "subscribed": true, "cells": whole_grid(&PROMPT, 1, (2, 0)) }),
        _ => record_answer(method, params, &event, 2).unwrap_or(json!({})),
    }))
}

fn shown_terminal_tab(cx: &mut TestAppContext, hub: &StandIn) -> (AnyWindowHandle, MutexGuard<'static, ()>) {
    let (window, guard) = open(cx, hub);
    show(cx, window, &format!("session/{SESSION}"));
    cx.update_window(window, |_, window, cx| window.click("session-terminal", cx))
        .expect("the window takes the click");
    frame(cx, window);
    idle_for(cx, window, SETTLE);
    assert!(
        hub.count("canvas.user") > 0,
        "BLOCKED: the Terminal control asked the hub nothing; the tab didn't open"
    );
    (window, guard)
}

fn drawn_rows() -> Vec<String> {
    deep_app::views::drawn_terminal()
        .into_iter()
        .map(|row| row.trim_end().to_owned())
        .collect()
}

#[deep_shell::ui::test]
fn ac2_a_terminal_tab_shown_on_an_idle_shell_makes_0_grid_reads_over_10_s(cx: &mut TestAppContext) {
    let hub = terminal_hub();
    let (window, _home) = shown_terminal_tab(cx, &hub);

    let before = hub.calls().len();
    idle_for(cx, window, QUIET);
    let reads = grid_reads_since(&hub, before);
    assert!(
        reads.is_empty(),
        "FAIL: with the Terminal tab shown on an idle shell for 10 s, the app made {} grid reads, not 0: {:?}",
        reads.len(),
        reads.iter().take(3).collect::<Vec<_>>()
    );
}

#[deep_shell::ui::test]
fn ac2_output_typed_into_the_shell_and_pushed_by_the_hub_reaches_the_terminal_tab_within_one_frame(
    cx: &mut TestAppContext,
) {
    let hub = terminal_hub();
    let (window, _home) = shown_terminal_tab(cx, &hub);
    assert_eq!(
        drawn_rows(),
        PROMPT,
        "BLOCKED: the Terminal tab never drew the session's grid as the hub gave it"
    );
    assert!(
        hub.subscribed(TERMINAL_SUBSCRIBE),
        "FAIL: the Terminal tab shown for 1 s never subscribed to its grid's changes ({TERMINAL_SUBSCRIBE})"
    );

    assert!(
        hub.push(TERMINAL_SUBSCRIBE, changed_rows(&[(0, TYPED[0]), (1, TYPED[1])], 2, (0, 2))),
        "BLOCKED: the stand-in hub couldn't write the push"
    );
    one_frame_after_push(cx, window);
    assert_eq!(
        drawn_rows(),
        TYPED,
        "FAIL: one frame after the hub pushed the rows `ls` changed, the Terminal tab doesn't draw them over the rows \
         that stayed"
    );
}
