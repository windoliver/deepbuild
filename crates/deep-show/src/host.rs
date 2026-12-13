//! Issue #402: the panel host for a terminal (`deep-show host <cols> <rows> <history> <appearance>
//! [planted]`), a process of its own, apart from the hub. It holds the terminal's emulator and
//! cell grid and takes the program's output through its stream, on stdin, framed: `D` and the
//! bytes the program wrote, `X` when the program's modes are reset (#990: it exited, or the shell
//! took its terminal back), or `Q` and a query (its grid, rows of it, its modes, or a resize),
//! answered on stdout as one JSON line, after every byte that came before it in the stream is
//! applied. After each `D` frame it writes `R <hex>`, the emulator's answers to the program's
//! queries in their order, for the hub to write to the program, `S <hex>` for each program-status
//! report, and `A <bytes applied>`.
//!
//! A clipboard read through the terminal's escape is counted and never answered. Only the planted
//! twins report each read (`C <terminator>`) for the hub to answer, or drop every answer.

use std::collections::VecDeque;
use std::io::{BufWriter, Read, Write};
use std::time::{Duration, Instant};

use deep_canvas_cells::emulator::Terminal;
use serde_json::{json, Value};

use crate::terminal::{appearance, cell_json, grid_json, with_runs, Colors};

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// The host's main loop, until its stream closes.
pub fn run(args: &[String]) -> i32 {
    let n = |i: usize| args.get(i).and_then(|a| a.parse::<usize>().ok());
    let (Some(cols), Some(rows), Some(history)) = (n(1), n(2), n(3)) else {
        return 2;
    };
    let (dark, planted) = (
        args.get(4).is_some_and(|a| a == "dark"),
        args.get(5).map(String::as_str),
    );
    let mut term = Terminal::new(cols as u16, rows as u16, history);
    // The look's terminal colors, as the hub draws them (#1003), and OSC 10 and 11 answer.
    let look = crate::hub::shipped_look();
    let mut colors = Colors::of(&look, dark);
    term.colors = colors.defaults();
    let stdin = std::io::stdin();
    let mut input = stdin.lock();
    let stdout = std::io::stdout();
    let mut out = BufWriter::new(stdout.lock());
    let mut applied: u64 = 0;
    let mut answered = 0usize;
    let mut update_opened: Option<(u64, Instant)> = None;
    let mut rows_kept_whole = VecDeque::new();
    let mut head = [0u8; 5];
    let mut buf = Vec::new();
    loop {
        if input.read_exact(&mut head).is_err() {
            return 0;
        }
        let len = u32::from_le_bytes([head[1], head[2], head[3], head[4]]) as usize;
        buf.resize(len, 0);
        if input.read_exact(&mut buf).is_err() {
            return 0;
        }
        if update_opened.is_some_and(|(_, opened)| opened.elapsed() > Duration::from_secs(1)) {
            term.close_update();
            update_opened = None;
        }
        match head[0] {
            b'D' => {
                let left_before = term.history_len() as u64 + term.history_dropped();
                term.feed(&buf);
                update_opened = term.update_open().map(|n| match update_opened {
                    Some(same) if same.0 == n => same,
                    _ => (n, Instant::now()),
                });
                if planted == Some("scrollback_in_rows") {
                    let left = (term.history_len() as u64 + term.history_dropped())
                        .saturating_sub(left_before);
                    for _ in 0..left.min(10_000) {
                        rows_kept_whole.push_back(term.row(0).to_vec());
                    }
                    while rows_kept_whole.len() > 10_000 {
                        rows_kept_whole.pop_front();
                    }
                }
                applied += len as u64;
                let replies = std::mem::take(&mut term.replies);
                if !replies.is_empty() && planted != Some("queries_dropped") {
                    let _ = writeln!(out, "R {}", hex(&replies));
                }
                for status in std::mem::take(&mut term.statuses) {
                    let _ = writeln!(out, "S {}", hex(status.as_bytes()));
                }
                if planted == Some("answers") {
                    for (_, end) in &term.queries[answered..] {
                        let _ = writeln!(out, "C {end}");
                    }
                    answered = term.queries.len();
                }
                let _ = writeln!(out, "A {applied}");
            }
            b'X' => term.reset_modes(),
            b'Q' => {
                let q: Value = serde_json::from_slice(&buf).unwrap_or(Value::Null);
                let reply = match q.as_object().map(appearance) {
                    Some(None) => json!({"code": "bad_input"}),
                    Some(Some(Some(dark))) => {
                        colors = Colors::of(&look, dark);
                        term.colors = colors.defaults();
                        query(&mut term, &q, &colors)
                    }
                    _ => query(&mut term, &q, &colors),
                };
                let _ = writeln!(out, "{reply}");
            }
            _ => return 2,
        }
        let _ = out.flush();
    }
}

fn query(term: &mut Terminal, q: &Value, colors: &Colors) -> Value {
    let n = |k: &str| q.get(k).and_then(Value::as_u64);
    match q.get("q").and_then(Value::as_str) {
        Some("cells") => {
            let mut g = grid_json(term, 0);
            g["vsync"] = Value::Null;
            with_runs(&mut g, term, colors, |cell| cell_json(cell, colors, None));
            g
        }
        Some("cell") => {
            let (Some(x), Some(y)) = (n("x"), n("y")) else {
                return json!({"code": "bad_input"});
            };
            if x >= u64::from(term.cols()) || y >= u64::from(term.rows()) {
                return json!({"code": "out_of_range"});
            }
            cell_json(&term.row(y as u16)[x as usize], colors, None)
        }
        Some("rows") => {
            let (from, count) = (
                n("from").unwrap_or(0) as usize,
                n("count").unwrap_or(0) as usize,
            );
            let history = term.history_len();
            let total = history + usize::from(term.rows());
            let rows: Vec<String> = (from..(from + count).min(total))
                .map(|i| match i < history {
                    true => term.history_text(i),
                    false => Terminal::text_of(term.row((i - history) as u16)),
                })
                .collect();
            json!({"rows": rows})
        }
        // #990: the screen as the bytes that redraw it, rows and cursor, for the app to draw.
        Some("screen") => {
            let mut bytes = String::from("\x1b[2J");
            for y in 0..term.rows() {
                let row = Terminal::text_of(term.row(y));
                bytes.push_str(&format!("\x1b[{};1H{row}", y + 1));
            }
            let (x, y) = term.cursor();
            bytes.push_str(&format!("\x1b[{};{}H", y + 1, x + 1));
            json!({"cols": term.cols(), "rows": term.rows(), "screen": hex(bytes.as_bytes())})
        }
        Some("modes") => json!({
            "bracketed_paste": term.modes.bracketed_paste,
            "app_cursor": term.modes.app_cursor,
            "focus_events": term.modes.focus_events,
            "mouse": term.modes.mouse_name(),
            "alt_screen": term.modes.alt_screen,
            "keyboard_flags": term.keyboard_flags(),
        }),
        Some("resize") => {
            let (Some(cols), Some(rows)) = (n("cols"), n("rows")) else {
                return json!({"code": "bad_input"});
            };
            term.resize(cols as u16, rows as u16);
            json!({"resized": true})
        }
        _ => json!({"code": "bad_input"}),
    }
}
