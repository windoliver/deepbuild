use std::sync::Arc;

use deep_canvas_geo::Atlas;
use serde_json::{Map, Value};

use super::{object_or_empty, refuse, role, scale_named, Scale};
use crate::scene::{Palette, Refused};
use crate::story::Rows;

pub(super) enum Encoded {
    Column {
        column: String,
        scale: Option<Scale>,
    },
    Matrix {
        x: String,
        y: String,
        scale: Scale,
    },
    Geo {
        lon: String,
        lat: String,
        map: Arc<Atlas>,
        axis: usize,
    },
    Const(Value),
}

pub(super) type Props = std::collections::BTreeMap<String, Encoded>;

pub(super) fn encoded(
    p: &Map<String, Value>,
    rows: &Rows,
    items: &Map<String, Value>,
    path: &str,
) -> Result<Props, Refused> {
    let mut props = Props::new();
    for (prop, e) in object_or_empty(p.get("encode")) {
        let epath = format!("{path}/encode/{prop}");
        let enc = match e {
            Value::Object(o) if o.contains_key("column") => {
                let Some(column) = o.get("column").and_then(Value::as_str) else {
                    return refuse("bad_encode", epath);
                };
                if !rows.columns.contains_key(column) && !p.contains_key("rows") {
                    return refuse("ref_unresolved", format!("{epath}/column"));
                }
                let scale = match o.get("scale").and_then(Value::as_str) {
                    None => None,
                    Some(s) => Some(scale_named(items, s, &format!("{epath}/scale"))?),
                };
                Encoded::Column {
                    column: column.to_string(),
                    scale,
                }
            }
            Value::Object(o) if o.contains_key("x") && o.contains_key("y") => {
                let name = |k: &str| match o.get(k).and_then(Value::as_str) {
                    Some(c) if rows.columns.contains_key(c) => Ok(c.to_string()),
                    _ => refuse("ref_unresolved", format!("{epath}/{k}")),
                };
                let Some(s) = o.get("scale").and_then(Value::as_str) else {
                    return refuse("bad_encode", epath);
                };
                Encoded::Matrix {
                    x: name("x")?,
                    y: name("y")?,
                    scale: scale_named(items, s, &format!("{epath}/scale"))?,
                }
            }
            Value::Object(o) if o.contains_key("lon") || o.contains_key("lat") => {
                let name = |k: &str| match o.get(k).and_then(Value::as_str) {
                    Some(c) if rows.columns.contains_key(c) => Ok(c.to_string()),
                    _ => refuse("ref_unresolved", format!("{epath}/{k}")),
                };
                let axis = match prop.as_str() {
                    "x" | "x2" => 0,
                    "y" | "y2" => 1,
                    _ => return refuse("bad_encode", epath),
                };
                let scale = o.get("scale").and_then(Value::as_str).unwrap_or_default();
                let Some(map) = Atlas::find(items, scale) else {
                    return refuse("ref_unresolved", format!("{epath}/scale"));
                };
                Encoded::Geo {
                    lon: name("lon")?,
                    lat: name("lat")?,
                    map: Arc::new(map),
                    axis,
                }
            }
            v => Encoded::Const(v.clone()),
        };
        props.insert(prop.clone(), enc);
    }
    Ok(props)
}

pub(super) fn prop_number(props: &Props, rows: &Rows, prop: &str, i: usize) -> Option<f64> {
    match props.get(prop) {
        Some(Encoded::Column { column, scale }) => {
            let v = rows.columns.get(column)?.number(i)?;
            Some(scale.as_ref().map_or(v, |s| s.map(v)))
        }
        Some(Encoded::Const(v)) => v.as_f64(),
        Some(Encoded::Geo { map, axis, .. }) => {
            let [lon, lat] = lon_lat(props.get(prop)?, rows, i)?;
            Some(map.place(lon, lat)?[*axis])
        }
        Some(Encoded::Matrix { .. }) => None,
        None => rows.columns.get(prop)?.number(i),
    }
}

pub(super) fn set_role<'a>(p: &'a Map<String, Value>, rows: &Rows, i: usize) -> Option<&'a str> {
    let roles = p.get("roles")?.as_array()?;
    let k = rows.columns.get("role")?.number(i)?;
    (k >= 0.0 && k.fract() == 0.0)
        .then(|| roles.get(k as usize)?.as_str())
        .flatten()
}

pub(super) fn base_of(props: &Props) -> f64 {
    match props.get("y") {
        Some(Encoded::Column {
            scale: Some(scale), ..
        }) => scale.map(0.0),
        _ => 0.0,
    }
}

pub(super) fn lon_lat(encoded: &Encoded, rows: &Rows, i: usize) -> Option<[f64; 2]> {
    let Encoded::Geo { lon, lat, .. } = encoded else {
        return None;
    };
    Some([
        rows.columns.get(lon)?.number(i)?,
        rows.columns.get(lat)?.number(i)?,
    ])
}

pub(super) fn scaled_color(
    scale: &Scale,
    number: Option<f64>,
    text: Option<&str>,
    palette: &Palette,
    path: &str,
) -> Result<[u8; 3], Refused> {
    if scale.ramp() {
        return match number {
            Some(v) => Ok(crate::paint::rgb_of(scale.lab(v, palette, path)?)),
            None => refuse("bad_encode", path),
        };
    }
    match scale.role(number, text) {
        Some(r) => role(palette, r, path),
        None => refuse("bad_encode", path),
    }
}
