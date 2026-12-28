use std::collections::{BTreeMap, BTreeSet};

use deep_text::Role;
use serde_json::{Map, Value};

use super::{num, placed, refused, Camera, Facing, Items, Label, Line, Overlay, Refused, Segment};
use crate::label::{Glyph, Labels};
use crate::look::Look3;
use crate::points::Cap;

pub(super) const CONTROLS: &str = "overlay.controls@1";
const TEXT: &str = "overlay.text@1";
const STACK: [f64; 2] = [12.0, 12.0];
const CORNER: &str = "corner";
const GAP: f64 = 4.0;
const UNSET_SIZE: f64 = 13.0;
const SIZES: [(&str, f64); 5] = [
    ("eyebrow", 11.0),
    ("title", 18.0),
    ("caption", 13.0),
    ("readout", 13.0),
    ("hint", 11.0),
];
const TRACK: f64 = 120.0;
const GUTTER: f64 = 12.0;
const RULE: f64 = 3.0;
const HAIRLINE: f64 = 1.5;
const KNOB: f64 = 12.0;
const ROW_GAP: f64 = 10.0;
const PILL_PAD: f64 = 4.0;

pub(super) struct Laid {
    pub readouts: Vec<Label>,
    pub overlays: Vec<Overlay>,
    pub faces: Vec<Line>,
}

enum Face {
    Slider(f64),
    Press,
    Plain,
}

struct Stroke {
    from: [f64; 2],
    to: [f64; 2],
    width: f64,
    tone: [u8; 3],
    rise: f64,
}

struct Tones {
    rest: [u8; 3],
    mark: [u8; 3],
}

struct Run {
    text: String,
    font: Role,
    size: f64,
}

struct Piece {
    text: String,
    font: Role,
    em: f64,
    quad: [f64; 2],
    bounds: [f64; 2],
    glyphs: Vec<Glyph>,
    baseline: f64,
    at: [f64; 2],
}

struct Block {
    pieces: Vec<Piece>,
    size: [f64; 2],
}

fn shaped(labels: &mut Labels, run: &Run) -> Piece {
    let (bounds, glyphs) = labels.run(&run.text, run.font, run.size as f32);
    let shaped_at = f64::from(glyphs.first().map_or(run.size as f32, |g| g.size));
    let baseline = glyphs.first().map_or(bounds[1], |g| f64::from(g.y));
    Piece {
        text: run.text.clone(),
        font: run.font,
        em: run.size,
        quad: [
            bounds[0] * run.size / shaped_at,
            bounds[1] * run.size / shaped_at,
        ],
        bounds,
        glyphs,
        baseline: baseline * run.size / shaped_at,
        at: [0.0; 2],
    }
}

fn told(shown: Option<&Value>, id: &str, text: &str) -> String {
    shown
        .and_then(|s| deep_canvas::template::expand_in(s, id, text).ok())
        .unwrap_or_else(|| text.to_string())
}

fn kind_of<'a>(items: &'a Items<'_>, id: &str) -> Option<&'a str> {
    items.get(id)?.get("kind")?.as_str()
}

fn paragraphs(
    (id, params): (&str, &Value),
    controls: bool,
    (doc, shown): (&Map<String, Value>, Option<&Value>),
) -> Result<Vec<Vec<Run>>, Refused> {
    let outside = |field: &str| Refused {
        code: "out_of_range",
        path: format!("items/{id}/params/{field}"),
    };
    let font = match params.get("font") {
        None => Role::Body,
        Some(given) => (given.as_str())
            .and_then(Role::parse)
            .ok_or_else(|| outside("font"))?,
    };
    let sized = |role: Option<&Value>, field: &str| match role {
        None => Ok(None),
        Some(given) => (given.as_str())
            .and_then(|name| SIZES.iter().find(|(known, _)| *known == name))
            .map(|(_, size)| Some(*size))
            .ok_or_else(|| outside(field)),
    };
    let role_size = sized(params.get("role"), "role")?;
    let own = num(params.get("size")).or(role_size).unwrap_or(UNSET_SIZE);
    let run = |text: &str, size: f64| Run {
        text: told(shown, id, text),
        font,
        size,
    };
    if controls {
        let known = doc.get("controls").and_then(Value::as_object);
        let named = (params.get("controls").and_then(Value::as_array))
            .ok_or_else(|| outside("controls"))?;
        return named
            .iter()
            .map(|control| {
                let name = control.as_str().ok_or_else(|| outside("controls"))?;
                let held = (known.and_then(|k| k.get(name))).ok_or_else(|| outside("controls"))?;
                let label = held.get("label").and_then(Value::as_str).unwrap_or(name);
                Ok(vec![run(label, own)])
            })
            .collect();
    }
    let Some(runs) = params.get("runs") else {
        let template = params.get("template").and_then(Value::as_str).unwrap_or("");
        return Ok(vec![vec![run(template, own)]]);
    };
    let runs = runs.as_array().ok_or_else(|| outside("runs"))?;
    let line: Result<Vec<Run>, Refused> = runs
        .iter()
        .map(|given| {
            let text =
                (given.get("text").and_then(Value::as_str)).ok_or_else(|| outside("runs"))?;
            Ok(run(text, sized(given.get("role"), "runs")?.unwrap_or(own)))
        })
        .collect();
    Ok(vec![line?])
}

fn wrapped(paragraphs: Vec<Vec<Run>>, limit: Option<f64>, labels: &mut Labels) -> Vec<Vec<Run>> {
    let Some(limit) = limit else {
        return paragraphs;
    };
    let mut lines = Vec::new();
    for runs in paragraphs {
        let mut line: Vec<Run> = Vec::new();
        let mut used = 0.0;
        for run in runs {
            let mut continues = false;
            for word in run.text.split_inclusive(' ') {
                let alone = Run {
                    text: word.to_string(),
                    font: run.font,
                    size: run.size,
                };
                let width = shaped(labels, &alone).quad[0];
                if used > 0.0 && used + width > limit {
                    lines.push(std::mem::take(&mut line));
                    used = 0.0;
                    continues = false;
                }
                match line.last_mut().filter(|_| continues) {
                    Some(last) => last.text.push_str(word),
                    None => line.push(alone),
                }
                continues = true;
                used += width;
            }
        }
        lines.push(line);
    }
    lines
}

fn faces_of(params: &Value, (doc, shown): (&Map<String, Value>, Option<&Value>)) -> Vec<Face> {
    let named = params.get("controls").and_then(Value::as_array);
    let face = |name: &str| {
        let held = doc.get("controls").and_then(|c| c.get(name));
        let field = |k: &str| held.and_then(|c| c.get(k));
        match field("kind").and_then(Value::as_str) {
            Some("slider") => {
                let end = |k: usize| num(field("range").and_then(|r| r.get(k)));
                let (lo, hi) = (end(0).unwrap_or(0.0), end(1).unwrap_or(1.0));
                let now = shown
                    .and_then(|s| s.get("controls")?.get(name)?.get("value"))
                    .and_then(Value::as_f64);
                let value = now.or_else(|| num(field("default"))).unwrap_or(lo);
                let share = if hi > lo {
                    (value - lo) / (hi - lo)
                } else {
                    0.0
                };
                Face::Slider(share.clamp(0.0, 1.0))
            }
            Some("press") => Face::Press,
            _ => Face::Plain,
        }
    };
    (named.into_iter().flatten())
        .filter_map(Value::as_str)
        .map(face)
        .collect()
}

fn dressed(block: &mut Block, faces: &[Face], tones: &Tones) -> Vec<Stroke> {
    if faces.len() != block.pieces.len() || faces.iter().all(|f| matches!(f, Face::Plain)) {
        return Vec::new();
    }
    let column = (block.pieces.iter()).fold(0.0, |w: f64, p| w.max(p.quad[0]));
    let stroke = |from: [f64; 2], to: [f64; 2], width: f64, tone: [u8; 3], rise: f64| Stroke {
        from,
        to,
        width,
        tone,
        rise,
    };
    let mut strokes = Vec::new();
    let mut width = block.size[0];
    for (k, (piece, face)) in block.pieces.iter_mut().zip(faces).enumerate() {
        piece.at[1] += (k as f64 + 0.5) * ROW_GAP;
        let mid = piece.at[1] + piece.quad[1] / 2.0;
        match face {
            Face::Slider(share) => {
                let x0 = column + GUTTER + KNOB / 2.0;
                let (x1, at) = (x0 + TRACK, x0 + share * TRACK);
                strokes.push(stroke([x0, mid], [x1, mid], HAIRLINE, tones.mark, 0.0));
                strokes.push(stroke([x0, mid], [at, mid], RULE, tones.mark, 0.0));
                strokes.push(stroke([at, mid], [at, mid], KNOB, tones.mark, 1.0));
                width = width.max(x1 + KNOB / 2.0);
            }
            Face::Press => {
                let r = piece.quad[1] / 2.0 + PILL_PAD;
                piece.at[0] += r;
                let ends = [piece.at[0], piece.at[0] + piece.quad[0]];
                let across = |width: f64, tone: [u8; 3], rise: f64| {
                    stroke([ends[0], mid], [ends[1], mid], width, tone, rise)
                };
                strokes.push(across(2.0 * r, tones.mark, -1.0));
                strokes.push(across(2.0 * (r - HAIRLINE), tones.rest, 0.0));
                width = width.max(ends[1] + r);
            }
            Face::Plain => {}
        }
    }
    block.size = [width, block.size[1] + faces.len() as f64 * ROW_GAP];
    strokes
}

fn line_of(id: &str, s: &Stroke, [x, y]: [f64; 2], camera: &Camera, depth: f64) -> Line {
    let depth = depth - s.rise * (depth - camera.near) / 2.0;
    let at = |p: [f64; 2]| camera.unproject(x + p[0], y + p[1], depth);
    Line {
        id: id.to_string(),
        segments: vec![Segment {
            a: at(s.from),
            b: at(s.to),
            wa: s.width,
            wb: s.width,
            hidden: false,
        }],
        world: false,
        color: s.tone,
        edges: None,
        over: false,
        joined: false,
        dash: [0.0; 2],
        dash_world: false,
        cap: Cap::Round,
        trail: None,
        points: Vec::new(),
        fog: false,
    }
}

fn block(lines: Vec<Vec<Run>>, labels: &mut Labels) -> Block {
    let mut pieces = Vec::new();
    let mut size = [0.0f64; 2];
    for line in lines {
        let mut row: Vec<Piece> = line.iter().map(|run| shaped(labels, run)).collect();
        let baseline = row.iter().map(|p| p.baseline).fold(0.0, f64::max);
        let mut left = 0.0;
        let mut height = 0.0f64;
        for piece in &mut row {
            piece.at = [left, size[1] + (baseline - piece.baseline)];
            left += piece.quad[0];
            height = height.max(baseline - piece.baseline + piece.quad[1]);
        }
        size = [size[0].max(left), size[1] + height];
        pieces.extend(row);
    }
    Block { pieces, size }
}

pub(super) fn laid<'a>(
    items: &Items<'_>,
    told_by: (&Map<String, Value>, Option<&Value>),
    lines: impl Iterator<Item = &'a (String, Value)>,
    within: (&Camera, f64),
    (look, labels): (&Look3, &mut Labels),
    planted: Option<&str>,
) -> Result<Laid, Refused> {
    let (camera, _) = within;
    let color = look
        .role("stone")
        .or(look.role("ink"))
        .unwrap_or([255, 255, 255]);
    let depth = if camera.perspective {
        2.0 * camera.near
    } else {
        camera.near + 0.01
    };
    let mix = |a: [u8; 3], b: [u8; 3]| {
        std::array::from_fn(|k| ((u16::from(a[k]) + 3 * u16::from(b[k])) / 4) as u8)
    };
    let tones = Tones {
        rest: look.role("muted").unwrap_or(mix(color, look.ground)),
        mark: look.role("accent").unwrap_or(color),
    };
    let mut out = Laid {
        readouts: Vec::new(),
        overlays: Vec::new(),
        faces: Vec::new(),
    };
    let mut top = STACK[1];
    let mut waiting: Vec<&(String, Value)> = lines.collect();
    let listed: BTreeSet<&str> = waiting.iter().map(|(id, _)| id.as_str()).collect();
    let mut boxes: BTreeMap<&str, Option<[f64; 4]>> = BTreeMap::new();
    while !waiting.is_empty() {
        let before = waiting.len();
        let mut later = Vec::new();
        for entry in waiting {
            let (id, params) = (entry.0.as_str(), &entry.1);
            let path = format!("items/{id}/params");
            let under = match params.get("below") {
                None => None,
                Some(named) => {
                    let other = named.as_str().filter(|other| {
                        *other != id
                            && kind_of(items, other).is_some_and(|k| k == TEXT || k == CONTROLS)
                    });
                    let Some(other) = other else {
                        return refused("ref_unresolved", format!("{path}/below"));
                    };
                    match boxes.get(other) {
                        Some(laid) => Some(*laid),
                        None if listed.contains(other) => {
                            later.push(entry);
                            continue;
                        }
                        None => Some(None),
                    }
                }
            };
            let controls = kind_of(items, id) == Some(CONTROLS);
            let limit = match params.get("max_width") {
                None => None,
                v => Some(num(v).filter(|w| *w > 0.0).ok_or_else(|| Refused {
                    code: "out_of_range",
                    path: format!("{path}/max_width"),
                })?),
            };
            let lines = wrapped(paragraphs((id, params), controls, told_by)?, limit, labels);
            let mut block = block(lines, labels);
            let strokes = match controls {
                true => dressed(&mut block, &faces_of(params, told_by), &tones),
                false => Vec::new(),
            };
            let anchored = params.get("anchor").is_some_and(|a| a != CORNER);
            let stacked = under.is_none() && !anchored;
            let fixed = match under {
                Some(laid) => laid.map(|[x, y, _, h]| [x, y + h + GAP]),
                None => stacked.then_some([STACK[0], top]),
            };
            let (origin, leader, edge) = match under {
                Some(None) => (None, None, None),
                _ => {
                    let own = (block.size, fixed);
                    placed(items, (params, &path), own, within, look, planted)?
                }
            };
            if stacked {
                top += block.size[1] + GAP;
            }
            boxes.insert(
                id,
                origin.map(|[x, y]| [x, y, block.size[0], block.size[1]]),
            );
            if let Some([x, y]) = origin {
                let faced = strokes
                    .iter()
                    .map(|s| line_of(id, s, [x, y], camera, depth));
                out.faces.extend(faced);
                out.readouts.extend(block.pieces.into_iter().map(|p| Label {
                    id: id.to_string(),
                    text: p.text,
                    role: p.font,
                    glyphs: p.glyphs,
                    bounds: p.bounds,
                    pos: camera.unproject(
                        x + p.at[0] + p.quad[0] / 2.0,
                        y + p.at[1] + p.quad[1] / 2.0,
                        depth,
                    ),
                    em: p.em,
                    quad: p.quad,
                    world: false,
                    facing: Facing::Camera,
                    axes: [camera.right, camera.up],
                    color,
                    fog: false,
                }));
            }
            if leader.is_some() || params.get("anchor").is_some_and(Value::is_object) {
                let layer = items.get(id).and_then(|i| i.get("layer"));
                out.overlays.push(Overlay {
                    id: id.to_string(),
                    layer: layer.and_then(Value::as_str).unwrap_or("").to_string(),
                    origin,
                    shapes: Vec::new(),
                    leader,
                    edge,
                });
            }
        }
        if later.len() == before {
            return refused("out_of_range", format!("items/{}/params/below", later[0].0));
        }
        waiting = later;
    }
    Ok(out)
}

pub(super) fn data_at(
    map: &Map<String, Value>,
    program: &super::Program,
    state: &super::State,
) -> Value {
    let mut data = map.get("data").cloned().unwrap_or(Value::Null);
    let keyed = program.fields.iter().filter(|f| f.written && f.width == 1);
    for f in keyed {
        let (Some(name), x) = (f.data.as_deref(), state.slots[f.slot]) else {
            continue;
        };
        let x = match f.enumerated {
            true => serde_json::json!(program.label(x)),
            false => serde_json::json!(x),
        };
        match data.get_mut(name) {
            Some(Value::Object(e)) => {
                e.insert("value".into(), x);
            }
            Some(e) => *e = x,
            None => {}
        }
    }
    data
}

impl super::Scene {
    pub fn stack_below(&mut self, doc: &Value, edge: f64) {
        let by = (edge + GAP - STACK[1]).max(0.0);
        let items = doc.get("items").and_then(Value::as_object);
        let params = |id: &str| items?.get(id)?.get("params");
        let kind = |id: &str| items?.get(id)?.get("kind")?.as_str();
        let stacked = |id: &str| {
            let mut at = id;
            for _ in 0..=items.map_or(0, Map::len) {
                if at.starts_with("card/") {
                    return true;
                }
                if !matches!(kind(at), Some(TEXT | CONTROLS)) {
                    return false;
                }
                match params(at)
                    .and_then(|p| p.get("below"))
                    .and_then(Value::as_str)
                {
                    Some(next) => at = next,
                    None => {
                        return params(at)
                            .and_then(|p| p.get("anchor"))
                            .is_none_or(|a| a == CORNER)
                    }
                }
            }
            false
        };
        let camera = &self.camera;
        let moved = |p: super::Vec3| match camera.project(p) {
            Some([x, y, depth]) => camera.unproject(x, y + by, depth),
            None => p,
        };
        for label in self.readouts.iter_mut().filter(|l| stacked(&l.id)) {
            label.pos = moved(label.pos);
        }
        let lines = self.readout_lines.iter_mut().filter(|l| stacked(&l.id));
        for segment in lines.flat_map(|l| &mut l.segments) {
            segment.a = moved(segment.a);
            segment.b = moved(segment.b);
        }
    }
}
