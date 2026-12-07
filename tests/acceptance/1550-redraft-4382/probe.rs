use std::io::{BufRead, Write};
use std::sync::Arc;

use deep_shell::ui::{
    font, px, IndentAdjustment, LineFragment, SharedString, TextRun, TextSystem, WindowTextSystem,
};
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
    let text = |v: &Value| v.as_str().map(str::to_owned).ok_or("a text is a string");
    match call["call"].as_str() {
        Some("wrap") => {
            let text = text(&call["text"])?;
            let widths: Vec<f32> = call["widths"]
                .as_array()
                .ok_or("widths is an array")?
                .iter()
                .map(|w| w.as_f64().map(|w| w as f32).ok_or("a width is a number"))
                .collect::<Result<_, _>>()?;
            let starts = match call["route"].as_str() {
                Some("wrap_line") => wrap_line(text_system, &text, &widths),
                Some("shape_text") => shape_text(text_system, &text, &widths)?,
                other => return Err(format!("route is wrap_line or shape_text, not {other:?}")),
            };
            Ok(json!({"ok": true, "starts": starts}))
        }
        Some("measure") => {
            let font_id = text_system.resolve_font(&font(FAMILY));
            let window = WindowTextSystem::new(text_system.clone());
            let measures = call["texts"]
                .as_array()
                .ok_or("texts is an array")?
                .iter()
                .map(|t| {
                    let t = text(t)?;
                    let advances: Vec<f32> = t
                        .chars()
                        .map(|c| f32::from(text_system.layout_width(font_id, px(SIZE), c)))
                        .collect();
                    let shaped = f32::from(window.layout_line(&t, px(SIZE), &runs(&t), None).width);
                    Ok(json!({"advances": advances, "shaped": shaped}))
                })
                .collect::<Result<Vec<_>, String>>()?;
            Ok(json!({"ok": true, "measures": measures}))
        }
        other => Err(format!("call is wrap or measure, not {other:?}")),
    }
}

fn runs(text: &str) -> Vec<TextRun> {
    vec![TextRun {
        len: text.len(),
        font: font(FAMILY),
        ..Default::default()
    }]
}

fn code_point_or_minus_one(text: &str, byte: usize) -> i64 {
    if !text.is_char_boundary(byte) {
        return -1;
    }
    text[..byte.min(text.len())].chars().count() as i64
}

fn wrap_line(text_system: &Arc<TextSystem>, text: &str, widths: &[f32]) -> Vec<Vec<i64>> {
    let mut wrapper = text_system.line_wrapper(font(FAMILY), px(SIZE));
    let fragments = [LineFragment::text(text)];
    widths
        .iter()
        .map(|&w| {
            wrapper
                .wrap_line(&fragments, px(w), IndentAdjustment::NoIndent)
                .map(|b| code_point_or_minus_one(text, b.ix))
                .collect()
        })
        .collect()
}

fn shape_text(
    text_system: &Arc<TextSystem>,
    text: &str,
    widths: &[f32],
) -> Result<Vec<Vec<i64>>, String> {
    let fresh_window_for_this_text = WindowTextSystem::new(text_system.clone());
    widths
        .iter()
        .map(|&w| {
            let lines = fresh_window_for_this_text
                .shape_text(
                    SharedString::from(text.to_owned()),
                    px(SIZE),
                    &runs(text),
                    Some(px(w)),
                    None,
                )
                .map_err(|e| e.to_string())?;
            Ok(lines
                .iter()
                .flat_map(|line| {
                    line.wrap_boundaries()
                        .iter()
                        .map(|b| {
                            code_point_or_minus_one(
                                text,
                                line.runs()[b.run_ix].glyphs[b.glyph_ix].index,
                            )
                        })
                        .collect::<Vec<_>>()
                })
                .collect())
        })
        .collect()
}
