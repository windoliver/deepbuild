use std::collections::{BTreeMap, BTreeSet};

use deep_text::Role;
use serde_json::{Map, Value};

use super::{num, placed, refused, Camera, Facing, Items, Label, Overlay, Refused};
use crate::label::{Glyph, Labels};
use crate::look::Look3;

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
pub(super) struct Laid {
    pub readouts: Vec<Label>,
    pub overlays: Vec<Overlay>,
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
    let mut out = Laid {
        readouts: Vec::new(),
        overlays: Vec::new(),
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
            let block = block(lines, labels);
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
