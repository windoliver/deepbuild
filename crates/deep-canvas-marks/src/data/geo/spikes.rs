use deep_canvas_geo::Atlas;
use serde_json::{json, Map, Value};

use crate::data::encode::{encoded, prop_number};
use crate::data::{role, rows, scale_named, BoundRows, Scale, ScaleKind};
use crate::scene::{object_or_empty, refuse, Refused, Rgb};
use crate::story::Rows;

pub const MARK: &str = "box";
pub use deep_canvas_geo::module::HEIGHT_SCALE;
const FOOTPRINT: f64 = 1.0 / 12.0;
const KEY_GAP: f64 = 2.0;

pub fn is_spikes(item: &Value) -> bool {
    item["kind"] == "marks@1"
        && item["params"]["mark"] == MARK
        && item["params"]["height"].is_object()
}

#[derive(Clone, Debug, PartialEq)]
pub struct Spike {
    pub row: String,
    pub at: [f64; 2],
    pub height: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Spiked {
    pub spikes: Vec<Spike>,
    pub key: Vec<(Spike, f64)>,
    pub width: f64,
    pub color: Rgb,
}

pub struct Clamp {
    pub max: f64,
    pub disclose: String,
    pub clipped: usize,
}

fn linear_from_zero(
    items: &Map<String, Value>,
    id: &str,
    height: &Value,
) -> Result<Scale, Refused> {
    let path = format!("items/{id}/params/height/scale");
    let name = height["scale"].as_str().unwrap_or_default();
    let scale = scale_named(items, name, &path)?;
    let zero = scale.domain[0] == 0.0 && scale.range[0] == 0.0 && scale.range[1] > 0.0;
    if scale.kind != ScaleKind::Linear || !zero {
        return refuse(HEIGHT_SCALE, path);
    }
    Ok(scale)
}

fn values(
    id: &str,
    item: &Value,
    items: &Map<String, Value>,
) -> Result<(Rows, Vec<Option<f64>>), Refused> {
    let rows = rows(id, item, items, &BoundRows::new())?;
    let column = item["params"]["height"]["column"]
        .as_str()
        .unwrap_or_default();
    let read = (0..rows.keys.len())
        .map(|i| {
            let v = rows.columns.get(column).and_then(|c| c.number(i));
            v.filter(|v| v.is_finite() && !rows.hidden.contains(&i))
        })
        .collect();
    Ok((rows, read))
}

pub fn clamp(id: &str, item: &Value, items: &Map<String, Value>) -> Result<Option<Clamp>, Refused> {
    let path = format!("items/{id}/params/height/clamp");
    let Some(c) = item["params"]["height"].get("clamp") else {
        return Ok(None);
    };
    let Some(max) = c["max"].as_f64().filter(|m| m.is_finite() && *m > 0.0) else {
        return refuse("out_of_range", format!("{path}/max"));
    };
    let overlay = c["disclose"].as_str().filter(|o| {
        let kind = items.get(*o).and_then(|i| i["kind"].as_str());
        kind.is_some_and(|k| k.starts_with("overlay."))
    });
    let Some(disclose) = overlay else {
        return refuse("ref_unresolved", format!("{path}/disclose"));
    };
    let (_, read) = values(id, item, items)?;
    let clipped = read.iter().flatten().filter(|v| **v > max).count();
    Ok(Some(Clamp {
        max,
        disclose: disclose.to_string(),
        clipped,
    }))
}

pub fn spiked(
    (id, item, items): (&str, &Value, &Map<String, Value>),
    sheet: &Atlas,
    palette: &crate::scene::Palette,
) -> Result<Spiked, Refused> {
    let path = format!("items/{id}/params");
    let height = &item["params"]["height"];
    let scale = linear_from_zero(items, id, height)?;
    let limit = clamp(id, item, items)?.map_or(f64::INFINITY, |c| c.max);
    let (rows, read) = values(id, item, items)?;
    let mut props = encoded(object_or_empty(item.get("params")), &rows, items, &path)?;
    super::onto(&mut props, Some(sheet));
    let fill = item
        .pointer("/params/paint/fill/role")
        .and_then(Value::as_str);
    let color = role(palette, fill.unwrap_or("ink"), &format!("{path}/paint"))?;
    let mut spikes = Vec::new();
    for (i, v) in read.iter().enumerate() {
        let at = [
            prop_number(&props, &rows, "x", i),
            prop_number(&props, &rows, "y", i),
        ];
        let (Some(v), [Some(x), Some(y)]) = (v, at) else {
            continue;
        };
        spikes.push(Spike {
            row: format!("{id}#{}", rows.keys[i]),
            at: [x, y],
            height: scale.map(v.min(limit)),
        });
    }
    let width = scale.range[1] * FOOTPRINT;
    let mut key = Vec::new();
    if let Some(k) = height.get("key") {
        let at = k["at"]
            .as_array()
            .and_then(|a| Some([a.first()?.as_f64()?, a.get(1)?.as_f64()?]));
        let listed: Option<Vec<f64>> = k["values"]
            .as_array()
            .and_then(|l| l.iter().map(Value::as_f64).collect());
        let place = at.and_then(|[lon, lat]| sheet.place(lon, lat));
        let (Some(place), Some(listed)) = (place, listed.filter(|l| !l.is_empty())) else {
            return refuse("out_of_range", format!("{path}/height/key"));
        };
        for (n, v) in listed.into_iter().enumerate() {
            let spike = Spike {
                row: format!("{id}/key/{n}"),
                at: [place[0] + n as f64 * width * KEY_GAP, place[1]],
                height: scale.map(v),
            };
            key.push((spike, v));
        }
    }
    Ok(Spiked {
        spikes,
        key,
        width,
        color,
    })
}

pub fn disclosed(id: &str, item: &Value, items: &Map<String, Value>) -> Vec<Value> {
    let Ok(Some(c)) = clamp(id, item, items) else {
        return Vec::new();
    };
    let template = items
        .get(&c.disclose)
        .and_then(|o| o.pointer("/params/template"))
        .and_then(Value::as_str)
        .unwrap_or_default();
    let mut out = Vec::new();
    for part in deep_canvas::template::parts(template).unwrap_or_default() {
        let deep_canvas::template::Part::Slot(slot, d) = part else {
            continue;
        };
        let v = match slot {
            "max" => c.max,
            "clipped" => c.clipped as f64,
            _ => continue,
        };
        let text = crate::story::number_to(v, d, None);
        let source = format!("items/{id}/params/height/clamp/{slot}");
        let listed = json!({"item": c.disclose, "text": text, "source": {"path": source}});
        if !out.contains(&listed) {
            out.push(listed);
        }
    }
    out
}

pub fn shown(doc: &mut Value) {
    let Some(items) = doc.get("items").and_then(Value::as_object).cloned() else {
        return;
    };
    for (id, item) in &items {
        if !is_spikes(item) {
            continue;
        }
        if let Ok(Some(c)) = clamp(id, item, &items) {
            doc["items"][id]["params"]["height"]["clamp"]["clipped"] = json!(c.clipped);
        }
    }
}
