use std::io::{BufRead, Write};
use std::sync::Arc;

use deep_shell::ui::{font, px, SharedString, TextRun, TextSystem, WindowTextSystem};
use serde_json::{json, Value};

const FAMILY: &str = ".SystemUIFont";
const SIZE: f32 = 12.;

fn main() {
    let cx = deep_replica::headless_context();
    let text_system = cx.text_system().clone();
    let stdin = std::io::stdin();
    let mut out = std::io::stdout().lock();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        let reply = match serde_json::from_str::<Value>(&line) {
            Ok(call) => {
                answer(&text_system, &call).unwrap_or_else(|e| json!({"ok": false, "error": e}))
            }
            Err(e) => json!({"ok": false, "error": format!("not JSON: {e}")}),
        };
        writeln!(out, "{reply}").expect("stdout");
        out.flush().expect("stdout");
    }
}

fn answer(text_system: &Arc<TextSystem>, call: &Value) -> Result<Value, String> {
    if call["call"].as_str() != Some("rows") {
        return Err(format!("call is rows, not {:?}", call["call"]));
    }
    let text = call["text"].as_str().ok_or("text is a string")?.to_owned();
    let widths: Vec<f32> = call["widths"]
        .as_array()
        .ok_or("widths is an array")?
        .iter()
        .map(|w| w.as_f64().map(|w| w as f32).ok_or("a width is a number"))
        .collect::<Result<_, _>>()?;
    let fresh_window_for_this_text = WindowTextSystem::new(text_system.clone());
    let runs = vec![TextRun {
        len: text.len(),
        font: font(FAMILY),
        ..Default::default()
    }];
    let rows = widths
        .iter()
        .map(|&w| {
            let lines = fresh_window_for_this_text
                .shape_text(
                    SharedString::from(text.clone()),
                    px(SIZE),
                    &runs,
                    Some(px(w)),
                    None,
                )
                .map_err(|e| e.to_string())?;
            let [line] = lines.as_slice() else {
                return Err(format!(
                    "shape_text gave {} lines for a text with no newline",
                    lines.len()
                ));
            };
            let mut wraps = line.wrap_boundaries().iter().peekable();
            let mut rows: Vec<Vec<i64>> = vec![Vec::new()];
            for (run_ix, run) in line.runs().iter().enumerate() {
                for (glyph_ix, glyph) in run.glyphs.iter().enumerate() {
                    let starts_a_row =
                        wraps.peek().is_some_and(|b| b.run_ix == run_ix && b.glyph_ix == glyph_ix);
                    if starts_a_row {
                        wraps.next();
                        rows.push(Vec::new());
                    }
                    rows.last_mut()
                        .expect("a row")
                        .push(code_point_or_minus_one(&text, glyph.index));
                }
            }
            if wraps.next().is_some() {
                return Err("a wrap boundary names no glyph of the line, in order".to_owned());
            }
            Ok(rows)
        })
        .collect::<Result<Vec<_>, String>>()?;
    Ok(json!({"ok": true, "rows": rows}))
}

fn code_point_or_minus_one(text: &str, byte: usize) -> i64 {
    if byte > text.len() || !text.is_char_boundary(byte) {
        return -1;
    }
    text[..byte].chars().count() as i64
}
