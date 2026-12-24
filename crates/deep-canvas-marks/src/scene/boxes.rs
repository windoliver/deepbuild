use std::collections::BTreeMap;

use serde_json::{Map, Value};

use super::{anchored, as_written, four, laid_out, num, object_or_empty, Place, Refused, Type};

pub fn item_boxes(
    doc: &Map<String, Value>,
    items: &Map<String, Value>,
) -> Result<BTreeMap<String, [f64; 4]>, Refused> {
    let mut items = items.clone();
    as_written(doc, &mut items);
    let items = laid_out(doc, &items)?;
    let mut out = BTreeMap::new();
    for (id, item) in items.iter() {
        let kind = item.get("kind").and_then(Value::as_str).unwrap_or_default();
        let Some(local) = crate::relations::own_box(kind, object_or_empty(item.get("params")))
        else {
            continue;
        };
        let place = crate::relations::place_of(item, Some(local));
        let mut placed = crate::relations::placed(local, place);
        if let Some(corners) = picture_corners(kind, item, local) {
            let (xs, ys) = (corners.map(|c| c[0]), corners.map(|c| c[1]));
            let lo = [xs, ys].map(|v| v.into_iter().fold(f64::INFINITY, f64::min));
            let hi = [xs, ys].map(|v| v.into_iter().fold(f64::NEG_INFINITY, f64::max));
            placed = [lo[0], lo[1], hi[0] - lo[0], hi[1] - lo[1]];
        }
        out.insert(id.clone(), placed);
    }
    Ok(out)
}

pub fn item_corners(
    doc: &Map<String, Value>,
    items: &Map<String, Value>,
) -> Result<BTreeMap<String, [[f64; 2]; 4]>, Refused> {
    let mut items = items.clone();
    as_written(doc, &mut items);
    let items = laid_out(doc, &items)?;
    Ok(items
        .iter()
        .filter_map(|(id, item)| {
            let kind = item.get("kind").and_then(Value::as_str)?;
            let local = crate::relations::own_box(kind, object_or_empty(item.get("params")))?;
            Some((id.clone(), picture_corners(kind, item, local)?))
        })
        .collect())
}

pub fn item_areas(
    doc: &Map<String, Value>,
    items: &Map<String, Value>,
    ty: &Type,
) -> Result<BTreeMap<String, [[f64; 2]; 4]>, Refused> {
    let items = anchored(laid_out(doc, items)?, ty)?;
    let area = |item: &Value| {
        let own = item.pointer("/params/box")?;
        let sized = || Some([0.0, 0.0, num(own.get("w"))?, num(own.get("h"))?]);
        let [x, y, w, h] = four(Some(own)).or_else(sized)?;
        let place = Place::of(item);
        Some([[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(|p| place.at(p)))
    };
    let areas = items.iter();
    Ok(areas
        .filter_map(|(id, item)| Some((id.clone(), area(item)?)))
        .collect())
}

fn picture_corners(kind: &str, item: &Value, [x, y, w, h]: [f64; 4]) -> Option<[[f64; 2]; 4]> {
    (kind == "image@1").then_some(())?;
    let (scale, o) = crate::relations::place_of(item, Some([x, y, w, h]));
    let turn = item
        .pointer("/at/rot/2")
        .and_then(Value::as_f64)
        .unwrap_or(0.0);
    let (s, c) = crate::turn::sin_cos(turn);
    Some(
        [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(|[px, py]| {
            let d = [scale[0] * px, scale[1] * py];
            [o[0] + c * d[0] - s * d[1], o[1] + s * d[0] + c * d[1]]
        }),
    )
}
