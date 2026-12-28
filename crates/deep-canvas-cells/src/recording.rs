//! Issue #1967: terminal recordings (canvas primitives: Asset: terminal recordings; Cell grid
//! `cells@1`: `play`). A recording is a size, then output bytes with their times. It is converted
//! once, at import in the decode worker, by this crate's emulator (the pinned terminal emulator)
//! into a keyframe of the whole grid every second and row patches stamped in flicks. A grid that
//! plays it shows, at a source time, the keyframe at or before that time plus the patches up to
//! it, so seeking equals playing and nothing parses escapes per frame.
//!
//! Pure and deterministic: no I/O, no clock.

use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas::grammar::FLICKS_PER_SECOND;
use serde::de::{DeserializeSeed, Error as _, MapAccess, SeqAccess, Visitor};
use serde::ser::SerializeMap;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::{json, Map, Value};

use crate::emulator::{Cell, Color, Terminal, G};

/// A keyframe of the whole grid every second of the recording.
pub const KEYFRAME_EVERY: i64 = FLICKS_PER_SECOND;
/// The history a recording's emulator keeps, in rows, as a live terminal's does.
const HISTORY: usize = 10_000;
/// The emulator that converts a recording, as the asset's `decoder` names it.
pub const DECODER: (&str, &str) = ("deep-canvas-cells", "1.0.0");

/// The wrong programs this module plants, each reachable only through a proof surface: a grid
/// that shows a recording's every patch whatever t; a seek (a session's first frame, or a frame
/// earlier than the one before) that shows the keyframe and none of the patches after it; and an
/// import that stamps each patch at its time rounded to the nearest whole second, halves up.
pub const PLANTED: [&str; 3] = [
    "cells_play_every_patch",
    "cells_seek_skips_patches",
    "cells_patch_times_whole_seconds",
];

/// A recording as read: a size, then output bytes with their times in flicks, in time order.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Recording {
    pub cols: u16,
    pub rows: u16,
    pub chunks: Vec<(i64, Vec<u8>)>,
}

impl Recording {
    /// A recording file: UTF-8 JSON lines, the size `{"cols", "rows"}` first, then one chunk of
    /// output a line, `{"at": flicks from the start, "text": what the program wrote}`. `None` for
    /// bytes that aren't one, so the decode worker tries its other formats.
    pub fn parse(data: &[u8]) -> Option<Recording> {
        let text = std::str::from_utf8(data).ok()?;
        let mut lines = text.lines().filter(|l| !l.trim().is_empty());
        let size: Value = serde_json::from_str(lines.next()?).ok()?;
        let dim = |k: &str| {
            u16::try_from(size.get(k)?.as_u64()?)
                .ok()
                .filter(|n| *n > 0)
        };
        let (cols, rows) = (dim("cols")?, dim("rows")?);
        let mut chunks = Vec::new();
        for line in lines {
            let chunk: Value = serde_json::from_str(line).ok()?;
            let at = chunk.get("at")?.as_i64()?;
            let text = chunk.get("text")?.as_str()?;
            chunks.push((at, text.as_bytes().to_vec()));
        }
        Some(Recording { cols, rows, chunks })
    }

    /// The planted import's times: each chunk's rounded to the nearest whole second, halves up.
    pub fn whole_seconds(mut self) -> Recording {
        let s = FLICKS_PER_SECOND;
        for c in &mut self.chunks {
            c.0 = (c.0 + s / 2).div_euclid(s) * s;
        }
        self
    }
}

/// A color as a recording keeps it: absent for the palette's default, an index, or `#rrggbb`.
fn color_value(c: Color) -> Option<Value> {
    match c {
        Color::Default => None,
        Color::Indexed(i) => Some(json!(i)),
        Color::Rgb([r, g, b]) => Some(json!(format!("#{r:02x}{g:02x}{b:02x}"))),
    }
}

/// A kept color read back: the palette's default when absent.
pub fn color_of(v: &Value) -> Color {
    if let Some(i) = v.as_u64().and_then(|i| u8::try_from(i).ok()) {
        return Color::Indexed(i);
    }
    let hex = v
        .as_str()
        .and_then(|s| s.strip_prefix('#'))
        .filter(|s| s.len() == 6);
    let byte = |i: usize| u8::from_str_radix(hex?.get(i..i + 2)?, 16).ok();
    match (byte(0), byte(2), byte(4)) {
        (Some(r), Some(g), Some(b)) => Color::Rgb([r, g, b]),
        _ => Color::Default,
    }
}

/// One cell as a recording keeps it: null for a blank one, its grapheme alone where its colors,
/// attribute bits and link are the defaults, and else an object naming those that aren't.
fn cell_value(c: &Cell) -> Value {
    let (fg, bg) = (color_value(c.fg), color_value(c.bg));
    if fg.is_none() && bg.is_none() && c.attrs == 0 && c.link == 0 && c.w == 1 {
        return match &c.g {
            G::Empty => Value::Null,
            g => json!(g.text()),
        };
    }
    let mut m = Map::new();
    m.insert("g".into(), json!(c.g.text()));
    if let Some(fg) = fg {
        m.insert("fg".into(), fg);
    }
    if let Some(bg) = bg {
        m.insert("bg".into(), bg);
    }
    if c.attrs != 0 {
        m.insert("attrs".into(), json!(c.attrs));
    }
    if c.link != 0 {
        m.insert("link".into(), json!(c.link));
    }
    if c.w != 1 {
        m.insert("w".into(), json!(c.w));
    }
    Value::Object(m)
}

fn grapheme(v: &Value) -> Option<&str> {
    v.as_str().or_else(|| v["g"].as_str())
}

/// A kept cell read back.
pub fn cell_of(v: &Value) -> Cell {
    let g = match grapheme(v).unwrap_or("") {
        "" => G::Empty,
        s => {
            let mut chars = s.chars();
            match (chars.next(), chars.next()) {
                (Some(c), None) => G::One(c),
                _ => G::Many(s.into()),
            }
        }
    };
    let n = |k: &str| v[k].as_u64().unwrap_or(0);
    Cell {
        g,
        fg: color_of(&v["fg"]),
        bg: color_of(&v["bg"]),
        attrs: u16::try_from(n("attrs")).unwrap_or(0),
        link: u32::try_from(n("link")).unwrap_or(0),
        w: v["w"].as_u64().map_or(1, |w| w.min(2) as u8),
    }
}

/// What the grid shows besides its cells: the cursor and what the terminal's escapes said.
fn state(t: &Terminal) -> Value {
    let (x, y) = t.cursor();
    let links: Map<String, Value> = t
        .links
        .iter()
        .map(|(id, url)| (id.to_string(), json!(url)))
        .collect();
    json!({
        "cursor": {"x": x, "y": y, "shape": t.shape.name(), "visible": t.visible, "blink": t.blink},
        "scroll": {"history": t.history_len(), "offset": 0},
        "title": t.title,
        "cwd": t.cwd,
        "progress": t.progress,
        "bell": t.bell,
        "modes": {
            "alt_screen": t.modes.alt_screen,
            "bracketed_paste": t.modes.bracketed_paste,
            "app_cursor": t.modes.app_cursor,
            "focus_events": t.modes.focus_events,
            "mouse": t.modes.mouse_name(),
        },
        "links": links,
    })
}

#[cfg(test)]
fn rows_of(t: &Terminal) -> Vec<Vec<Value>> {
    (0..t.rows())
        .map(|y| t.row(y).iter().map(cell_value).collect())
        .collect()
}

pub struct Converted {
    probe: Value,
    decoder: Value,
    cols: usize,
    cells: Vec<Cell>,
    keyframes: Vec<Keyframe>,
    patches: Vec<Patch>,
    #[cfg(test)]
    json: std::sync::OnceLock<Value>,
}

struct Keyframe {
    at: i64,
    revision: u64,
    cells: Vec<u32>,
    state: Arc<Value>,
}

struct Patch {
    at: i64,
    revision: u64,
    rows: Vec<PatchRow>,
    state: Arc<Value>,
}

struct PatchRow {
    y: usize,
    x: usize,
    cells: Vec<u32>,
}

#[derive(Default)]
struct Table {
    cells: Vec<Cell>,
    index: BTreeMap<Cell, u32>,
}

impl Table {
    fn id(&mut self, c: &Cell) -> u32 {
        if let Some(i) = self.index.get(c) {
            return *i;
        }
        let i = u32::try_from(self.cells.len()).expect("fewer cells than u32");
        self.cells.push(c.clone());
        self.index.insert(c.clone(), i);
        i
    }

    fn grid(&mut self, t: &Terminal) -> Vec<u32> {
        (0..t.rows())
            .flat_map(|y| t.row(y).iter())
            .map(|c| self.id(c))
            .collect()
    }

    fn ids(&mut self, cells: &Value) -> Option<Vec<u32>> {
        Some(
            cells
                .as_array()?
                .iter()
                .map(|c| self.id(&cell_of(c)))
                .collect(),
        )
    }
}

impl Converted {
    fn values(&self, ids: &[u32]) -> Vec<Value> {
        ids.iter()
            .map(|i| cell_value(&self.cells[*i as usize]))
            .collect()
    }

    pub fn probe(&self) -> &Value {
        &self.probe
    }

    pub fn decoder(&self) -> &Value {
        &self.decoder
    }

    pub fn keyframes(&self) -> usize {
        self.keyframes.len()
    }
}

/// A recording converted (Asset: terminal recordings): its probe, a keyframe of the whole grid
/// every second, each holding what the chunks up to its time made, and one patch per chunk with
/// the rows it changed, each row from the first cell that changed to the last.
pub fn convert(r: &Recording) -> Converted {
    let mut term = Terminal::new(r.cols, r.rows, HISTORY);
    let cols = usize::from(term.cols());
    let mut chunks: Vec<&(i64, Vec<u8>)> = r.chunks.iter().collect();
    chunks.sort_by_key(|c| c.0);
    let span = chunks.last().map_or(0, |c| c.0.max(0));
    let mut table = Table::default();
    let mut shown = table.grid(&term);
    let mut now_state = Arc::new(state(&term));
    let mut patches: Vec<Patch> = Vec::new();
    let mut keyframes: Vec<Keyframe> = Vec::new();
    // The keyframe at k seconds holds what every chunk at or before it made.
    let keyframe = |k: usize, shown: &[u32], state: &Arc<Value>, patches: usize| Keyframe {
        at: k as i64 * KEYFRAME_EVERY,
        revision: patches as u64,
        cells: shown.to_vec(),
        state: state.clone(),
    };
    for (at, bytes) in chunks {
        let at = (*at).max(0);
        while (keyframes.len() as i64) * KEYFRAME_EVERY < at {
            keyframes.push(keyframe(keyframes.len(), &shown, &now_state, patches.len()));
        }
        term.feed(bytes);
        // A recording has no program to answer, nor a session to read its status.
        term.replies.clear();
        term.statuses.clear();
        let now = table.grid(&term);
        let mut rows = Vec::new();
        for (y, (was, is)) in shown.chunks(cols).zip(now.chunks(cols)).enumerate() {
            let differs = |x: &usize| was.get(*x) != is.get(*x);
            let Some(from) = (0..is.len()).find(differs) else {
                continue;
            };
            let to = (0..is.len()).rfind(differs).unwrap_or(from);
            rows.push(PatchRow {
                y,
                x: from,
                cells: is[from..=to].to_vec(),
            });
        }
        now_state = Arc::new(state(&term));
        patches.push(Patch {
            at,
            revision: patches.len() as u64 + 1,
            rows,
            state: now_state.clone(),
        });
        shown = now;
    }
    while (keyframes.len() as i64) <= span / KEYFRAME_EVERY {
        keyframes.push(keyframe(keyframes.len(), &shown, &now_state, patches.len()));
    }
    Converted {
        probe: json!({"terminal": {"cols": term.cols(), "rows": term.rows(), "span": span, "keyframes": keyframes.len()}}),
        decoder: json!({"name": DECODER.0, "version": DECODER.1}),
        cols,
        cells: table.cells,
        keyframes,
        patches,
        #[cfg(test)]
        json: Default::default(),
    }
}

impl Serialize for Converted {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        struct Keys<'a>(&'a Converted);
        impl Serialize for Keys<'_> {
            fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
                let c = self.0;
                s.collect_seq(c.keyframes.iter().map(|k| {
                    json!({"at": k.at, "revision": k.revision, "cells": c.values(&k.cells),
                        "state": *k.state})
                }))
            }
        }
        struct Patches<'a>(&'a Converted);
        impl Serialize for Patches<'_> {
            fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
                let c = self.0;
                s.collect_seq(c.patches.iter().map(|p| {
                    let rows: Vec<Value> = (p.rows.iter())
                        .map(|r| json!({"y": r.y, "x": r.x, "cells": c.values(&r.cells)}))
                        .collect();
                    json!({"at": p.at, "revision": p.revision, "base": p.revision.saturating_sub(1),
                        "rows": rows, "state": *p.state})
                }))
            }
        }
        let mut m = s.serialize_map(Some(4))?;
        m.serialize_entry("probe", &self.probe)?;
        m.serialize_entry("decoder", &self.decoder)?;
        m.serialize_entry("keyframes", &Keys(self))?;
        m.serialize_entry("patches", &Patches(self))?;
        m.end()
    }
}

struct Each<F>(F);

impl<'de, F: FnMut(Value) -> Option<()>> DeserializeSeed<'de> for Each<F> {
    type Value = ();
    fn deserialize<D: Deserializer<'de>>(self, d: D) -> Result<(), D::Error> {
        d.deserialize_seq(self)
    }
}

impl<'de, F: FnMut(Value) -> Option<()>> Visitor<'de> for Each<F> {
    type Value = ();
    fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        f.write_str("a list of keyframes or patches")
    }
    fn visit_seq<A: SeqAccess<'de>>(mut self, mut s: A) -> Result<(), A::Error> {
        while let Some(v) = s.next_element::<Value>()? {
            (self.0)(v).ok_or_else(|| A::Error::custom("not a keyframe or patch"))?;
        }
        Ok(())
    }
}

struct Reading;

impl<'de> Visitor<'de> for Reading {
    type Value = Converted;
    fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        f.write_str("a converted terminal recording")
    }
    fn visit_map<A: MapAccess<'de>>(self, mut m: A) -> Result<Converted, A::Error> {
        let (mut probe, mut decoder) = (Value::Null, Value::Null);
        let mut table = Table::default();
        let (mut keyframes, mut patches) = (Vec::new(), Vec::new());
        let n = |v: &Value, k: &str| v[k].as_u64();
        while let Some(key) = m.next_key::<String>()? {
            match key.as_str() {
                "probe" => probe = m.next_value()?,
                "decoder" => decoder = m.next_value()?,
                "keyframes" => m.next_value_seed(Each(|k: Value| {
                    keyframes.push(Keyframe {
                        at: k["at"].as_i64()?,
                        revision: n(&k, "revision")?,
                        cells: table.ids(&k["cells"])?,
                        state: Arc::new(k["state"].clone()),
                    });
                    Some(())
                }))?,
                "patches" => m.next_value_seed(Each(|p: Value| {
                    let mut rows = Vec::new();
                    for r in p["rows"].as_array()? {
                        let (y, x) = (n(r, "y")?, n(r, "x")?);
                        let (y, x) = (usize::try_from(y).ok()?, usize::try_from(x).ok()?);
                        let cells = table.ids(&r["cells"])?;
                        rows.push(PatchRow { y, x, cells });
                    }
                    patches.push(Patch {
                        at: p["at"].as_i64()?,
                        revision: n(&p, "revision")?,
                        rows,
                        state: Arc::new(p["state"].clone()),
                    });
                    Some(())
                }))?,
                _ => {
                    m.next_value::<serde::de::IgnoredAny>()?;
                }
            }
        }
        let cols = n(&probe["terminal"], "cols").and_then(|c| usize::try_from(c).ok());
        let cols = cols.ok_or_else(|| A::Error::missing_field("probe.terminal.cols"))?;
        for k in &mut keyframes {
            let before = (k.revision.checked_sub(1)).and_then(|r| patches.get(r as usize));
            if let Some(p) = before.filter(|p: &&Patch| p.state == k.state) {
                k.state = p.state.clone();
            }
        }
        Ok(Converted {
            probe,
            decoder,
            cols,
            cells: table.cells,
            keyframes,
            patches,
            #[cfg(test)]
            json: Default::default(),
        })
    }
}

impl<'de> Deserialize<'de> for Converted {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        d.deserialize_map(Reading)
    }
}

#[cfg(test)]
impl std::ops::Index<&str> for Converted {
    type Output = Value;
    fn index(&self, k: &str) -> &Value {
        &self.json.get_or_init(|| json!(self))[k]
    }
}

/// The grid a converted recording shows at `source` flicks: the keyframe at or before it plus
/// the patches after that keyframe up to it, as a frame (Cell grid: `frame`) of `cols × rows`
/// cells, row-major, with its revision and state. `None` for a conversion with no keyframe.
pub fn frame_at(converted: &Converted, source: i64) -> Option<Value> {
    let cols = converted.cols;
    let source = source.max(0);
    let last = converted.keyframes.len().checked_sub(1)?;
    let k = usize::try_from(source / KEYFRAME_EVERY).map_or(last, |k| k.min(last));
    let key = &converted.keyframes[k];
    let mut cells = key.cells.clone();
    let mut revision = key.revision;
    let mut state = &key.state;
    // The patches after the keyframe's own: those whose revision passes it, up to `source`.
    let first = usize::try_from(revision).ok()?;
    for p in (converted.patches.iter().skip(first)).take_while(|p| p.at <= source) {
        for row in &p.rows {
            for (i, c) in row.cells.iter().enumerate() {
                let slot = cells.get_mut(row.y * cols + row.x + i);
                if let Some(slot) = slot.filter(|_| row.x + i < cols) {
                    *slot = *c;
                }
            }
        }
        revision = p.revision;
        state = &p.state;
    }
    let mut frame = state.as_object()?.clone();
    frame.insert("revision".into(), json!(revision));
    frame.insert("cells".into(), Value::Array(converted.values(&cells)));
    Some(Value::Object(frame))
}

/// Each run of digits a converted recording shows, as `{at, row, x, text}` (Cell grid: a grid
/// that plays a recording quotes it, so honest numbers lists its digits as quotation): those on
/// the first keyframe's rows, then each one a patch puts on a row it changed.
pub fn digits(converted: &Converted) -> Vec<Value> {
    let cols = converted.cols;
    let Some(first) = converted.keyframes.first() else {
        return Vec::new();
    };
    let digit = |id: &u32| match converted.cells[*id as usize].g {
        G::One(d) if d.is_ascii_digit() => Some(d),
        _ => None,
    };
    let mut cells = first.cells.clone();
    let runs = |cells: &[u32], y: usize| -> Vec<(usize, String)> {
        let row = cells.get(y * cols..(y + 1) * cols).unwrap_or_default();
        let mut out: Vec<(usize, String)> = Vec::new();
        for (x, c) in row.iter().enumerate() {
            match digit(c) {
                Some(d) if out.last().is_some_and(|(at, run)| at + run.len() == x) => {
                    out.last_mut().expect("a run").1.push(d);
                }
                Some(d) => out.push((x, d.to_string())),
                None => {}
            }
        }
        out
    };
    let rows = cells.len() / cols.max(1);
    let mut out: Vec<Value> = (0..rows)
        .flat_map(|y| runs(&cells, y).into_iter().map(move |r| (y, r)))
        .map(|(y, (x, text))| json!({"at": first.at, "row": y, "x": x, "text": text}))
        .collect();
    let skip = usize::try_from(first.revision).unwrap_or(0);
    for p in converted.patches.iter().skip(skip) {
        for row in &p.rows {
            let (y, x) = (row.y, row.x);
            let before = runs(&cells, y);
            for (i, c) in row.cells.iter().enumerate() {
                if let Some(slot) = cells.get_mut(y * cols + x + i).filter(|_| x + i < cols) {
                    *slot = *c;
                }
            }
            for (x, text) in runs(&cells, y).into_iter().filter(|r| !before.contains(r)) {
                out.push(json!({"at": p.at, "row": y, "x": x, "text": text}));
            }
        }
    }
    out
}

/// A `play` field's source time at film time `t` (Cell grid: `play`; as a strip maps its film
/// time): `in + (t − start) × rate`, in whole flicks, floored. `start` and `in` are flicks; `rate`
/// is a number, `"p/q"` or `[p, q]`, 1 by default.
pub fn source_time(play: &Value, start: i64, t: i64) -> Option<i64> {
    let input = match play.get("in") {
        None | Some(Value::Null) => 0,
        Some(v) => v.as_i64()?,
    };
    let (p, q): (i128, i128) = match play.get("rate") {
        None | Some(Value::Null) => (1, 1),
        Some(Value::Number(n)) => match n.as_i64() {
            Some(i) => (i.into(), 1),
            None => ((n.as_f64()? * 1_000_000.0).round() as i128, 1_000_000),
        },
        Some(Value::String(s)) => {
            let (p, q) = s.split_once('/').unwrap_or((s, "1"));
            (p.trim().parse().ok()?, q.trim().parse().ok()?)
        }
        Some(Value::Array(a)) if a.len() == 2 => (a[0].as_i64()?.into(), a[1].as_i64()?.into()),
        _ => return None,
    };
    if p <= 0 || q <= 0 {
        return None;
    }
    let scaled = (i128::from(t) - i128::from(start)) * p;
    i64::try_from(i128::from(input) + scaled.div_euclid(q)).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    const HALF: i64 = KEYFRAME_EVERY / 2;

    fn steps() -> Recording {
        Recording {
            cols: 20,
            rows: 4,
            chunks: vec![
                (HALF, b"\x1b[1mstep\x1b[0m 1\r\n".to_vec()),
                (3 * HALF, b"\x1b]2;tests\x07step 2\r\n".to_vec()),
                (5 * HALF, b"\x1b[31mok\x1b[0m".to_vec()),
            ],
        }
    }

    /// A live terminal fed the chunks up to `to`, as a frame's cells and state.
    fn live(r: &Recording, to: i64) -> Value {
        let mut t = Terminal::new(r.cols, r.rows, HISTORY);
        for (_, bytes) in r.chunks.iter().filter(|c| c.0 <= to) {
            t.feed(bytes);
        }
        let revision = r.chunks.iter().filter(|c| c.0 <= to).count();
        let mut frame = state(&t).as_object().cloned().unwrap_or_default();
        frame.insert("revision".into(), json!(revision));
        frame.insert("cells".into(), Value::Array(rows_of(&t).concat()));
        Value::Object(frame)
    }

    fn text(frame: &Value, cols: usize) -> Vec<String> {
        let cells = frame["cells"].as_array().cloned().unwrap_or_default();
        cells
            .chunks(cols)
            .map(|row| {
                let s: String = row
                    .iter()
                    .map(|c| grapheme(c).filter(|g| !g.is_empty()).unwrap_or(" "))
                    .collect();
                s.trim_end().to_string()
            })
            .collect()
    }

    #[test]
    fn a_recording_plays_by_its_source_time_and_equals_a_live_grid_fed_the_same_bytes() {
        let r = steps();
        let c = convert(&r);
        assert_eq!(
            c["probe"],
            json!({"terminal": {"cols": 20, "rows": 4, "span": 5 * HALF, "keyframes": 3}})
        );
        let at = |t| frame_at(&c, t).expect("a frame");
        assert_eq!(text(&at(KEYFRAME_EVERY), 20), ["step 1", "", "", ""]);
        assert_eq!(
            text(&at(2 * KEYFRAME_EVERY), 20),
            ["step 1", "step 2", "", ""]
        );
        assert_eq!(text(&at(HALF - 1), 20), ["", "", "", ""]);
        for t in (0..=6 * HALF).step_by(usize::try_from(HALF / 7).unwrap_or(1)) {
            assert_eq!(at(t), live(&r, t), "the grid at {t} flicks");
        }
    }

    const UPSTREAM_RECORDINGS: [(&str, &[u8], &str); 8] = [
        (
            "history",
            include_bytes!("../tests/oracle/history/recording"),
            include_str!("../tests/oracle/history/size.json"),
        ),
        (
            "hyperlinks",
            include_bytes!("../tests/oracle/hyperlinks/recording"),
            include_str!("../tests/oracle/hyperlinks/size.json"),
        ),
        (
            "scroll_in_region_up_preserves_history",
            include_bytes!("../tests/oracle/scroll_in_region_up_preserves_history/recording"),
            include_str!("../tests/oracle/scroll_in_region_up_preserves_history/size.json"),
        ),
        (
            "sgr",
            include_bytes!("../tests/oracle/sgr/recording"),
            include_str!("../tests/oracle/sgr/size.json"),
        ),
        (
            "tmux_htop",
            include_bytes!("../tests/oracle/tmux_htop/recording"),
            include_str!("../tests/oracle/tmux_htop/size.json"),
        ),
        (
            "vim_simple_edit",
            include_bytes!("../tests/oracle/vim_simple_edit/recording"),
            include_str!("../tests/oracle/vim_simple_edit/size.json"),
        ),
        (
            "vttest_scroll",
            include_bytes!("../tests/oracle/vttest_scroll/recording"),
            include_str!("../tests/oracle/vttest_scroll/size.json"),
        ),
        (
            "wrapline_alt_toggle",
            include_bytes!("../tests/oracle/wrapline_alt_toggle/recording"),
            include_str!("../tests/oracle/wrapline_alt_toggle/size.json"),
        ),
    ];

    /// The oracle lane (#136), run on our output: an upstream terminal's ref recordings (byte
    /// streams of real programs: an editor, a process viewer in a multiplexer, a scroll test,
    /// hyperlinks, colors, wrapped lines on the alternate screen), each cut into 97-byte chunks
    /// a quarter second apart so escapes split across chunks and patches span keyframes. At every
    /// chunk's time, and between chunks, the recording's grid equals a live grid fed the same
    /// bytes up to that time (tests/oracle/README.md).
    #[test]
    fn upstream_recordings_play_as_a_live_grid_fed_the_same_bytes_shows_them() {
        let quarter = KEYFRAME_EVERY / 4;
        for (name, bytes, size) in UPSTREAM_RECORDINGS {
            let size: Value = serde_json::from_str(size).expect("a size");
            let dim =
                |k: &str| u16::try_from(size[k].as_u64().expect("a dimension")).expect("a u16");
            let r = Recording {
                cols: dim("columns"),
                rows: dim("screen_lines"),
                chunks: bytes
                    .chunks(97)
                    .enumerate()
                    .map(|(k, c)| (k as i64 * quarter, c.to_vec()))
                    .collect(),
            };
            let c = convert(&r);
            assert_eq!(
                c["probe"]["terminal"]["keyframes"].as_u64(),
                Some((r.chunks.len() as u64 - 1) / 4 + 1),
                "{name:?}"
            );
            let mut live = Terminal::new(r.cols, r.rows, HISTORY);
            for (k, (t, chunk)) in r.chunks.iter().enumerate() {
                live.feed(chunk);
                let mut frame = state(&live).as_object().cloned().unwrap_or_default();
                frame.insert("revision".into(), json!(k + 1));
                frame.insert("cells".into(), Value::Array(rows_of(&live).concat()));
                let frame = Value::Object(frame);
                assert_eq!(
                    frame_at(&c, *t),
                    Some(frame.clone()),
                    "{name:?} at chunk {k}"
                );
                assert_eq!(
                    frame_at(&c, t + quarter - 1),
                    Some(frame),
                    "{name:?} before chunk {}",
                    k + 1
                );
            }
        }
    }

    #[test]
    fn every_keyframe_is_the_grid_the_patches_before_it_make() {
        let r = steps();
        let c = convert(&r);
        let empty = Recording {
            chunks: Vec::new(),
            ..r.clone()
        };
        let mut played = frame_at(&convert(&empty), 0).expect("a blank frame");
        let cols = 20;
        let patches = c["patches"].as_array().cloned().unwrap_or_default();
        let keyframes = c["keyframes"].as_array().cloned().unwrap_or_default();
        assert_eq!(keyframes.len(), 3);
        let mut next = patches.iter().peekable();
        for key in &keyframes {
            let key_at = key["at"].as_i64().expect("a time");
            while let Some(p) = next.next_if(|p| p["at"].as_i64().is_some_and(|at| at <= key_at)) {
                let cells = played["cells"].as_array_mut().expect("cells");
                for row in p["rows"].as_array().into_iter().flatten() {
                    let (y, x) = (
                        row["y"].as_u64().unwrap_or(0) as usize,
                        row["x"].as_u64().unwrap_or(0) as usize,
                    );
                    for (i, cell) in row["cells"].as_array().into_iter().flatten().enumerate() {
                        cells[y * cols + x + i] = cell.clone();
                    }
                }
            }
            assert_eq!(played["cells"], key["cells"], "the keyframe at {key_at}");
        }
        assert_eq!(
            next.count(),
            1,
            "the chunk after the last whole second is a patch past every keyframe"
        );
        assert_eq!(
            c["patches"][1]["rows"],
            json!([{"y": 1, "x": 0, "cells": ["s", "t", "e", "p", " ", "2"]}])
        );
    }

    #[test]
    fn the_digits_a_recording_shows_are_listed_once_with_the_time_they_appear() {
        let listed: Vec<(i64, u64, String)> = digits(&convert(&steps()))
            .iter()
            .map(|d| {
                (
                    d["at"].as_i64().unwrap_or(-1),
                    d["row"].as_u64().unwrap_or(99),
                    d["text"].as_str().unwrap_or("").to_string(),
                )
            })
            .collect();
        assert_eq!(
            listed,
            [(HALF, 0, "1".to_string()), (3 * HALF, 1, "2".to_string())]
        );
    }

    #[test]
    fn a_recording_file_is_its_size_then_timed_chunks() {
        let file = b"{\"cols\":20,\"rows\":4}\n{\"at\":352800000,\"text\":\"step 1\\r\\n\"}\n";
        let r = Recording::parse(file).expect("a recording");
        assert_eq!((r.cols, r.rows), (20, 4));
        assert_eq!(r.chunks, vec![(HALF, b"step 1\r\n".to_vec())]);
        assert_eq!(r.whole_seconds().chunks[0].0, KEYFRAME_EVERY);
        assert_eq!(Recording::parse(b"\x89PNG\r\n"), None);
        assert_eq!(Recording::parse(b"{\"cols\":0,\"rows\":4}\n"), None);
    }

    #[test]
    fn a_play_maps_film_time_to_source_time_as_a_strip_does() {
        let s = KEYFRAME_EVERY;
        assert_eq!(source_time(&json!({}), 0, s), Some(s));
        assert_eq!(source_time(&json!({"in": s}), 2 * s, 3 * s), Some(2 * s));
        assert_eq!(source_time(&json!({"rate": "1/2"}), 0, s), Some(s / 2));
        assert_eq!(source_time(&json!({"rate": 2}), s, 0), Some(-2 * s));
        assert_eq!(source_time(&json!({"rate": 0}), 0, s), None);
    }
}
