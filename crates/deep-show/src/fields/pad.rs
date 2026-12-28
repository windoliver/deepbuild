use deep_canvas::document::Issue;
use deep_canvas_input::pads::Reading;
use deep_canvas_input::text::{Did, Field, Spec as TextSpec};
use deep_text::unicode::grapheme_clusters;
use serde_json::{json, Value};

use super::of_kind;
use crate::hub::Hub;
use crate::points::Gesture;

pub(crate) const ENTRY_PER_LETTER: &str = "pad_entry_per_letter";
pub(crate) const COMMITS_ON_EAST: &str = "pad_commits_on_east";
pub(crate) const CHECKS_WHEN_TYPED: &str = "pad_checks_when_typed";
pub(crate) const MOVES_EACH_FRAME: &str = "pad_moves_each_frame";
pub(crate) const PLANTED: [&str; 4] = [
    ENTRY_PER_LETTER,
    COMMITS_ON_EAST,
    CHECKS_WHEN_TYPED,
    MOVES_EACH_FRAME,
];

const MOST_ROWS: usize = 8;
const MOST_CELLS: usize = 16;
const REPEAT_DELAY: f64 = 0.4;
const REPEAT_RATE: f64 = 10.0;
const FLICKS: f64 = deep_canvas::grammar::FLICKS_PER_SECOND as f64;
const LARGEST_CELL: f64 = 56.0;
const HINT_FROM: f64 = 26.0;
const HINT: &str = "A type · X delete · Y space · B close · Start done";

pub(crate) type Rows = Vec<Vec<String>>;

fn row_strings(doc: &Value, control: &Value) -> Option<Vec<String>> {
    match control.pointer("/pad/rows")? {
        Value::Array(rows) => rows
            .iter()
            .map(|r| r.as_str().map(str::to_string))
            .collect(),
        Value::String(key) => {
            let d = doc.as_object()?;
            let locale = d.get("locale").and_then(Value::as_str).unwrap_or("en");
            let table = deep_canvas_marks::copy::table(d, locale, key)?;
            let mut keys = deep_canvas_marks::copy::keys(table);
            keys.sort_unstable();
            keys.iter()
                .map(|k| {
                    deep_canvas_marks::copy::pick(table, i64::from(*k), || "other")
                        .map(str::to_string)
                })
                .collect()
        }
        _ => None,
    }
}

pub(crate) fn rows(doc: &Value, control: &Value) -> Option<Rows> {
    let rows = row_strings(doc, control)?;
    Some(
        rows.iter()
            .map(|r| {
                grapheme_clusters(r)
                    .into_iter()
                    .map(str::to_string)
                    .collect()
            })
            .collect(),
    )
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct Held {
    button: &'static str,
    pressed: i64,
    moved: u32,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub(crate) struct Grid {
    row: usize,
    col: usize,
    held: Option<Held>,
}

impl Grid {
    fn at<'a>(&self, rows: &'a Rows) -> &'a str {
        rows.get(self.row)
            .and_then(|r| r.get(self.col))
            .map_or("", String::as_str)
    }

    fn step(&mut self, rows: &Rows, button: &str) {
        let last_row = rows.len().saturating_sub(1);
        match button {
            "up" => self.row = self.row.saturating_sub(1),
            "down" => self.row = (self.row + 1).min(last_row),
            "left" => self.col = self.col.saturating_sub(1),
            "right" => self.col += 1,
            _ => {}
        }
        let width = rows.get(self.row).map_or(1, Vec::len).max(1);
        self.col = self.col.min(width - 1);
    }

    fn repeats_before(held: &Held, t: i64, frames_hz: Option<i64>) -> u32 {
        if let Some(hz) = frames_hz {
            let frame = |at: i64| (at * hz).div_euclid(FLICKS as i64);
            return (frame(t) - frame(held.pressed)).max(0) as u32;
        }
        let since = (t - held.pressed) as f64 / FLICKS;
        if since <= REPEAT_DELAY {
            return 0;
        }
        ((since - REPEAT_DELAY) * REPEAT_RATE).ceil() as u32
    }

    fn catch_up(&mut self, rows: &Rows, t: i64, frames_hz: Option<i64>) -> Vec<String> {
        let Some(mut held) = self.held else {
            return Vec::new();
        };
        let due = Grid::repeats_before(&held, t, frames_hz);
        let mut landed = Vec::new();
        while held.moved < due {
            self.step(rows, held.button);
            held.moved += 1;
            landed.push(self.at(rows).to_string());
        }
        self.held = Some(held);
        landed
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Layout {
    pub safe: [f64; 4],
    pub band: [f64; 4],
    pub entry: [f64; 4],
    pub cell: f64,
    pub hint: Option<[f64; 4]>,
}

pub(crate) fn layout(rect: [f64; 4], rows: &Rows) -> (Layout, Vec<(usize, usize, [f64; 4])>) {
    let margin = (0.03 * rect[2].min(rect[3])).max(8.0);
    let safe = [
        rect[0] + margin,
        rect[1] + margin,
        rect[2] - 2.0 * margin,
        rect[3] - 2.0 * margin,
    ];
    let n = rows.len().max(1) as f64;
    let cols = rows.iter().map(Vec::len).max().unwrap_or(1).max(1) as f64;
    let inset = 8.0;
    let gap_share = 0.12;
    let span = |k: f64| k * (1.0 + gap_share) - gap_share;
    let by_width = (safe[2] - 2.0 * inset) / span(cols);
    let by_height = (0.55 * safe[3] - 2.0 * inset) / (span(n) + 1.0 + gap_share + 0.6);
    let cell = by_width.min(by_height).clamp(1.0, LARGEST_CELL);
    let gap = gap_share * cell;
    let hinted = cell >= HINT_FROM;
    let hint_h = if hinted { 0.6 * cell } else { 0.0 };
    let grid_h = n * cell + (n - 1.0) * gap;
    let band_h = 2.0 * inset + cell + gap + grid_h + if hinted { gap + hint_h } else { 0.0 };
    let band = [safe[0], safe[1] + safe[3] - band_h, safe[2], band_h];
    let entry = [
        band[0] + inset,
        band[1] + inset,
        band[2] - 2.0 * inset,
        cell,
    ];
    let top = entry[1] + cell + gap;
    let mut cells = Vec::new();
    for (r, row) in rows.iter().enumerate() {
        let width = row.len() as f64 * cell + (row.len() as f64 - 1.0).max(0.0) * gap;
        let left = band[0] + (band[2] - width) / 2.0;
        for c in 0..row.len() {
            let x = left + c as f64 * (cell + gap);
            let y = top + r as f64 * (cell + gap);
            cells.push((r, c, [x, y, cell, cell]));
        }
    }
    let hint = hinted.then(|| [entry[0], top + grid_h + gap, entry[2], hint_h]);
    let placed = Layout {
        safe,
        band,
        entry,
        cell,
        hint,
    };
    (placed, cells)
}

fn texts(doc: &Value) -> impl Iterator<Item = (&String, &Value)> {
    of_kind(doc, "text").filter(|(_, c)| c.get("pad").is_some())
}

impl Hub<'_> {
    fn pad_planted(&self, name: &str) -> bool {
        self.scenario.module_planted.as_deref() == Some(name)
    }

    pub(crate) fn pad_check(&self, form: &Value) -> Vec<Issue> {
        let mut out = Vec::new();
        for (id, c) in texts(form) {
            let path = format!("controls/{id}/pad/rows");
            let Some(rows) = row_strings(form, c) else {
                out.push(Issue::error(
                    "out_of_range",
                    id,
                    path,
                    c.get("pad").cloned().unwrap_or_default(),
                    &format!("the pad of text control {id} takes rows: a list of strings or a copy table's key"),
                ));
                continue;
            };
            if rows.is_empty() || rows.len() > MOST_ROWS {
                out.push(Issue::error(
                    "out_of_range",
                    id,
                    path.clone(),
                    json!(rows),
                    &format!(
                        "the pad of text control {id} takes 1 to {MOST_ROWS} rows, not {}",
                        rows.len()
                    ),
                ));
            }
            for (k, row) in rows.iter().enumerate() {
                let cells = grapheme_clusters(row);
                if cells.is_empty() || cells.len() > MOST_CELLS {
                    out.push(Issue::error(
                        "out_of_range",
                        id,
                        format!("{path}/{k}"),
                        json!(row),
                        &format!(
                            "row {k} of text control {id}'s pad, \"{row}\", holds {} graphemes; a row holds 1 to {MOST_CELLS}, so it fits the view",
                            cells.len()
                        ),
                    ));
                }
                if self.pad_planted(CHECKS_WHEN_TYPED) {
                    continue;
                }
                for g in cells {
                    if let Some(r) = self.entry_refused(form, id, g) {
                        out.push(Issue::error(
                            "out_of_range",
                            id,
                            format!("{path}/{k}"),
                            json!(g),
                            &format!(
                                "text control {id}'s pad lists \"{g}\" (U+{:04X}), which its range can't hold: {}",
                                g.chars().next().map_or(0, u32::from),
                                r.notice(id)
                            ),
                        ));
                    }
                }
            }
        }
        out
    }

    pub(crate) fn pad_input(
        &mut self,
        panel: &str,
        doc: &Value,
        id: &str,
        g: &Gesture,
        serial: u64,
    ) -> Result<(bool, Vec<Value>), Value> {
        let none = Ok((false, Vec::new()));
        let Some(Reading::Button { button, down }) = g.action.pad.clone() else {
            return none;
        };
        let Some(c) = doc.pointer(&format!("/controls/{id}")) else {
            return none;
        };
        let (Some(spec), Some(rows)) = (TextSpec::of(c), rows(doc, c)) else {
            return none;
        };
        let now = self.now;
        let frames_hz = self
            .pad_planted(MOVES_EACH_FRAME)
            .then(|| self.scenario.clock.and_then(|c| c.refresh_hz))
            .flatten();
        let last = self
            .panel_doc(panel)
            .and_then(|d| self.tracks.get(&d)?.last_at(id, now))
            .and_then(|e| e.value.as_str().map(str::to_string))
            .unwrap_or_default();
        let commits_on_east = self.pad_planted(COMMITS_ON_EAST);
        let Some(s) = self.scopes.get_mut(panel) else {
            return none;
        };
        let say = |s: &mut crate::input::PanelScope, text: &str| {
            s.picks.said.push(json!({"t": now, "id": id, "text": text}));
        };
        let Some(grid) = s.fields.pads.get_mut(id) else {
            if button == "south" && down {
                s.fields.pads.insert(id.to_string(), Grid::default());
                s.fields
                    .fields
                    .entry(id.to_string())
                    .or_insert_with(|| Field::committed(&last));
                let first = Grid::default().at(&rows).to_string();
                say(s, &first);
                return Ok((true, Vec::new()));
            }
            return none;
        };
        let mut landed = grid.catch_up(&rows, now, frames_hz);
        if !down {
            if grid.held.is_some_and(|h| h.button == button) {
                grid.held = None;
            }
            for l in landed {
                say(s, &l);
            }
            return Ok((true, Vec::new()));
        }
        let typed = match button {
            "up" | "down" | "left" | "right" => {
                grid.step(&rows, button);
                grid.held = Some(Held {
                    button,
                    pressed: now,
                    moved: 0,
                });
                landed.push(grid.at(&rows).to_string());
                None
            }
            "south" => Some(grid.at(&rows).to_string()),
            "north" => Some(" ".to_string()),
            _ => None,
        };
        for l in landed {
            say(s, &l);
        }
        let field = s
            .fields
            .fields
            .entry(id.to_string())
            .or_insert_with(|| Field::committed(&last));
        let did = match (button, typed) {
            (_, Some(t)) => {
                let before = field.text.clone();
                return self.pad_typed(panel, doc, id, spec, &before, &t, serial);
            }
            ("west", None) => {
                let keep = grapheme_clusters(&field.text);
                let drop = keep.last().map_or(0, |g| g.chars().count());
                for _ in 0..drop {
                    field.backspace();
                }
                Did::Edited
            }
            ("start", None) => field.commit(),
            ("east", None) if commits_on_east => {
                let did = field.commit();
                s.fields.pads.remove(id);
                did
            }
            ("east", None) => {
                let did = field.escape();
                s.fields.pads.remove(id);
                did
            }
            _ => Did::Edited,
        };
        if matches!(did, Did::Commit(_)) {
            s.fields.pads.remove(id);
        }
        Ok((true, self.pad_commit(panel, doc, id, did, serial)?))
    }

    #[allow(clippy::too_many_arguments)]
    fn pad_typed(
        &mut self,
        panel: &str,
        doc: &Value,
        id: &str,
        spec: TextSpec,
        before: &str,
        typed: &str,
        serial: u64,
    ) -> Result<(bool, Vec<Value>), Value> {
        let now = self.now;
        let refused = self.typed_refused(doc, id, before, typed);
        let per_letter = self.pad_planted(ENTRY_PER_LETTER);
        let Some(s) = self.scopes.get_mut(panel) else {
            return Ok((true, Vec::new()));
        };
        if let Some(r) = refused {
            let mut notice =
                json!({"t": now, "id": id, "text": r.notice(id), "reason": r.reason()});
            for (k, v) in r.named().as_object().into_iter().flatten() {
                notice[k] = v.clone();
            }
            s.picks.said.push(notice);
            return Ok((true, Vec::new()));
        }
        if before.len() + typed.len() > spec.max_bytes as usize {
            let text = format!(
                "{id} holds at most {} bytes, its cap: \"{typed}\" isn't typed",
                spec.max_bytes
            );
            s.picks.said.push(json!({"t": now, "id": id, "text": text}));
            return Ok((true, Vec::new()));
        }
        let Some(field) = s.fields.fields.get_mut(id) else {
            return Ok((true, Vec::new()));
        };
        field.typed(spec, typed);
        let did = if per_letter {
            field.commit()
        } else {
            Did::Edited
        };
        Ok((true, self.pad_commit(panel, doc, id, did, serial)?))
    }

    fn pad_commit(
        &mut self,
        panel: &str,
        doc: &Value,
        id: &str,
        did: Did,
        serial: u64,
    ) -> Result<Vec<Value>, Value> {
        let Did::Commit(text) = did else {
            return Ok(Vec::new());
        };
        if let Some(r) = self.entry_refused(doc, id, &text) {
            let t = self.now;
            if let Some(s) = self.scopes.get_mut(panel) {
                s.picks
                    .said
                    .push(json!({"t": t, "id": id, "text": r.notice(id), "reason": r.reason()}));
            }
            return Ok(Vec::new());
        }
        let doc_id = self.panel_doc(panel).unwrap_or_default();
        let at = self.page_time(&doc_id, self.now);
        Ok(self
            .enter(&doc_id, id, json!(text), at, serial)?
            .into_iter()
            .collect())
    }

    pub(crate) fn pad_state(&self, panel: &str, doc: &Value, state: &mut Value) {
        if texts(doc).next().is_none() || !state.is_object() {
            return;
        }
        state["pad"] = Value::Null;
        let Some(s) = self.scopes.get(panel) else {
            return;
        };
        let Some((id, grid)) = s.fields.pads.iter().next() else {
            return;
        };
        let Some(rows) = doc
            .pointer(&format!("/controls/{id}"))
            .and_then(|c| rows(doc, c))
        else {
            return;
        };
        let (placed, cells) = layout(s.scope.rect(), &rows);
        let cells: Vec<Value> = cells
            .into_iter()
            .map(|(r, c, b)| json!({"row": r, "col": c, "grapheme": rows[r][c], "box": b}))
            .collect();
        state["pad"] = json!({"control": id, "focus": {"row": grid.row, "col": grid.col, "grapheme": grid.at(&rows)},
            "cells": cells, "safe": placed.safe});
    }

    pub(crate) fn pad_items(&self, panel: &str, form: &Value) -> Vec<(String, Value)> {
        let mut out = Vec::new();
        let Some(s) = self.scopes.get(panel) else {
            return out;
        };
        let rect = s.scope.rect();
        let k = s.scope.page_width() / s.scope.drawn()[2].max(1.0);
        let to_u = |b: [f64; 4]| -> Option<[f64; 4]> {
            let p = self.page_point(panel, [b[0], b[1]])?;
            Some([p[0], p[1], b[2] * k, b[3] * k])
        };
        for (id, grid) in &s.fields.pads {
            let Some(rows) = form
                .pointer(&format!("/controls/{id}"))
                .and_then(|c| rows(form, c))
            else {
                continue;
            };
            let (placed, cells) = layout(rect, &rows);
            let text = s
                .fields
                .fields
                .get(id)
                .map(|f| f.text.clone())
                .unwrap_or_default();
            let Some(band) = to_u(placed.band) else {
                continue;
            };
            let unit = placed.cell * k;
            let rect_item = |b: [f64; 4], fill: &str, stroke: Value, radius: f64, order: String| {
                json!({"kind": "rect@1", "name": "Pad", "role": "decoration", "order": order,
                    "params": {"box": b, "radius": radius, "paint": {"fill": {"role": fill}, "stroke": stroke}}})
            };
            let text_item = |words: &str,
                             b: [f64; 4],
                             size: f64,
                             font: &str,
                             role: &str,
                             align: &str,
                             order: String| {
                json!({"kind": "text@1", "name": "Pad text", "role": "label", "order": order, "at": {"pos": [b[0], b[1], 0.0]},
                    "params": {"text": words, "font": font, "size": size, "box": {"w": b[2], "h": b[3]}, "align": align,
                        "valign": "middle", "max_lines": 1, "paint": {"fill": {"role": role}}}})
            };
            let mut add = |name: String, mut item: Value| {
                item["id"] = json!(name);
                out.push((name, item));
            };
            add(
                format!("{id}-pad"),
                rect_item(
                    band,
                    "raised",
                    json!({"role": "divider", "width": 1}),
                    0.25 * unit,
                    "zz1".into(),
                ),
            );
            if let Some(entry) = to_u(placed.entry) {
                add(
                    format!("{id}-pad-entry"),
                    rect_item(
                        entry,
                        "ground",
                        json!({"role": "focus", "width": 2.0 * k}),
                        0.15 * unit,
                        "zz2".into(),
                    ),
                );
                let size = 0.55 * unit;
                let shown = if text.is_empty() {
                    "_".to_string()
                } else {
                    format!("{text}_")
                };
                let inner = [
                    entry[0] + 0.3 * unit,
                    entry[1],
                    entry[2] - 0.6 * unit,
                    entry[3],
                ];
                add(
                    format!("{id}-pad-typed"),
                    text_item(&shown, inner, size, "mono", "ink", "start", "zz3".into()),
                );
            }
            for (r, c, b) in cells {
                let Some(cell) = to_u(b) else {
                    continue;
                };
                let focused = r == grid.row && c == grid.col;
                let (fill, stroke) = if focused {
                    (
                        "selected",
                        json!({"role": "focus", "width": (3.0 * k).max(0.12 * unit)}),
                    )
                } else {
                    ("ground", json!({"role": "divider", "width": k}))
                };
                add(
                    format!("{id}-pad-r{r}c{c}"),
                    rect_item(cell, fill, stroke, 0.18 * unit, format!("zz4{r:02}{c:02}")),
                );
                let role = if focused { "ink_primary" } else { "ink" };
                add(
                    format!("{id}-pad-g{r}c{c}"),
                    text_item(
                        &rows[r][c],
                        cell,
                        0.5 * unit,
                        "body",
                        role,
                        "center",
                        format!("zz5{r:02}{c:02}"),
                    ),
                );
            }
            if let Some(hint) = placed.hint.and_then(to_u) {
                add(
                    format!("{id}-pad-hint"),
                    text_item(
                        HINT,
                        hint,
                        0.38 * unit,
                        "body",
                        "muted",
                        "center",
                        "zz6".into(),
                    ),
                );
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn grid(rows: &[&str]) -> Rows {
        rows.iter()
            .map(|r| {
                grapheme_clusters(r)
                    .into_iter()
                    .map(str::to_string)
                    .collect()
            })
            .collect()
    }

    #[test]
    fn a_held_direction_repeats_on_the_key_repeat_clock_and_the_planted_one_each_frame() {
        let rows = grid(&["ABCDEFGHIJKLMNOP"]);
        let press = 705_600_000;
        let held = Held {
            button: "right",
            pressed: press,
            moved: 0,
        };
        let hundred_ms = press + 70_560_000;
        assert_eq!(Grid::repeats_before(&held, hundred_ms, None), 0);
        assert_eq!(Grid::repeats_before(&held, press + 352_800_000, None), 1);
        assert_eq!(Grid::repeats_before(&held, hundred_ms, Some(144)), 14);
        let mut g = Grid::default();
        g.step(&rows, "right");
        g.held = Some(held);
        assert!(g.catch_up(&rows, hundred_ms, None).is_empty());
        assert_eq!(g.at(&rows), "B");
    }

    #[test]
    fn every_cell_of_a_full_grid_lies_inside_the_safe_area_at_390_px_and_none_overlap() {
        let rows = grid(&["ABCDEFGHIJKLMNOP"; 8]);
        let (placed, cells) = layout([0.0, 0.0, 390.0, 844.0], &rows);
        assert_eq!(cells.len(), 128);
        let s = placed.safe;
        for (_, _, b) in &cells {
            assert!(
                b[0] >= s[0]
                    && b[1] >= s[1]
                    && b[0] + b[2] <= s[0] + s[2]
                    && b[1] + b[3] <= s[1] + s[3]
            );
        }
        for (i, (_, _, a)) in cells.iter().enumerate() {
            for (_, _, b) in &cells[i + 1..] {
                let w = (a[0] + a[2]).min(b[0] + b[2]) - a[0].max(b[0]);
                let h = (a[1] + a[3]).min(b[1] + b[3]) - a[1].max(b[1]);
                assert!(w <= 1e-9 || h <= 1e-9);
            }
        }
    }
}
