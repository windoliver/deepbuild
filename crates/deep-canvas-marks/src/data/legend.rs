use serde_json::{json, Map, Value};

use super::{classes, column_of, dashed, grouped, role, Column, Scale, LABEL_SIZE};
use crate::path;
use crate::places::View;
use crate::scene::{object_or_empty, Fill, Geometry, Mark, Palette, Refused, TextSpec};

const SWATCH: f64 = 16.0;
const GAP: f64 = 6.0;
const ENTRY_GAP: f64 = 16.0;

pub fn legend(
    id: &str,
    item: &Value,
    items: &Map<String, Value>,
    palette: &Palette,
    (pos, view): ([f64; 2], &View),
) -> Result<Vec<Mark>, Refused> {
    if classes::classed(item) {
        let scale = Scale::read(id, item, items)?;
        return Ok(classes::key(id, &scale, items, palette, pos)?.0);
    }
    if pos != [0.0; 2] {
        if let Some(held) = grouped::reader(id, items, palette)? {
            return held.key(view, id, pos);
        }
    }
    ordinal(id, item, items, palette, pos)
}

fn ordinal(
    id: &str,
    item: &Value,
    items: &Map<String, Value>,
    palette: &Palette,
    pos: [f64; 2],
) -> Result<Vec<Mark>, Refused> {
    let ordinal = item.get("params").and_then(|p| p.get("type")) == Some(&json!("ordinal"));
    if !ordinal || pos == [0.0; 2] && super::geo::only_maps_read(id, items) {
        return Ok(Vec::new());
    }
    let mut drawn: Vec<(String, &str, &Map<String, Value>)> = Vec::new();
    for (set_id, set) in items {
        if set.get("kind").and_then(Value::as_str) != Some("marks@1") {
            continue;
        }
        let p = object_or_empty(set.get("params"));
        let role = p.get("encode").and_then(|e| e.get("role"));
        if role.and_then(|r| r.get("scale")).and_then(Value::as_str) != Some(id) {
            continue;
        }
        let n = p.get("n").and_then(Value::as_u64).unwrap_or(0) as usize;
        let Some(c) = role
            .and_then(|r| r.get("column"))
            .and_then(Value::as_str)
            .and_then(|name| p.get("columns")?.get(name))
        else {
            continue;
        };
        let Ok(column) = column_of(c, n, &format!("items/{set_id}/params/columns")) else {
            continue;
        };
        for i in 0..n.max(1) {
            if let Some(category) = column.text(i) {
                if !drawn.iter().any(|(c, _, _)| *c == category) {
                    drawn.push((category, set_id, p));
                }
            }
            if matches!(column, Column::Const(_)) {
                break;
            }
        }
    }
    if drawn.is_empty() {
        return Ok(Vec::new());
    }
    let scale = Scale::read(id, item, items)?;
    let path = format!("items/{id}/params/range");
    let ink = role(palette, "ink", &path)?;
    let line = LABEL_SIZE * 1.3;
    let mid = 16.0 + line / 2.0 + pos[1];
    let mut x = 16.0 + pos[0];
    let mut marks = Vec::new();
    for (k, category) in scale.categories.iter().enumerate() {
        let Some((_, set_id, set)) = drawn.iter().find(|(c, _, _)| c == category) else {
            continue;
        };
        let Some(name) = scale.role(None, Some(category)) else {
            continue;
        };
        let color = role(palette, name, &path)?;
        let stroke = set.get("paint").and_then(|pt| pt.get("stroke"));
        if set.get("mark").and_then(Value::as_str) == Some("path") {
            let ends = [[x, mid], [x + SWATCH, mid]];
            let dash = stroke
                .and_then(|s| s.get("dash"))
                .and_then(Value::as_array)
                .map(|d| d.iter().filter_map(Value::as_f64).collect::<Vec<_>>())
                .filter(|d| d.iter().sum::<f64>() > 0.0 && d.iter().all(|v| *v >= 0.0));
            let d = match dash {
                Some(dash) => dashed(
                    &ends,
                    &dash,
                    &format!("items/{set_id}/params/paint/stroke/dash"),
                )?,
                None => format!("M {} {mid} L {} {mid}", ends[0][0], ends[1][0]),
            };
            let width = stroke
                .and_then(|s| s.get("width"))
                .and_then(Value::as_f64)
                .unwrap_or(1.0);
            marks.push(Mark::Path {
                item: format!("{id}#swatch{k}"),
                geometry: Geometry {
                    verbs: path::parse(&d).unwrap_or_default(),
                    stroke: Some(width),
                    fill: false,
                },
                d,
                offset: [0.0, 0.0],
                color,
            });
        } else {
            marks.push(Mark::Rect {
                item: format!("{id}#swatch{k}"),
                bounds: [x + 2.0, mid - 6.0, 12.0, 12.0],
                radius: 0.0,
                fill: Fill::Solid(color),
            });
        }
        x += SWATCH + GAP;
        let width = 0.6 * LABEL_SIZE * category.chars().count() as f64 + 4.0;
        marks.push(Mark::Text {
            item: format!("{id}#legend{k}"),
            spec: TextSpec::label(category.clone(), LABEL_SIZE),
            origin: [x, mid - line / 2.0],
            role: None,
            color: ink,
            runs: Vec::new(),
        });
        x += width + ENTRY_GAP;
    }
    Ok(marks)
}
