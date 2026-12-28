use serde_json::Value;
use unicode_normalization::{char::is_combining_mark, UnicodeNormalization};

use super::{targets, Bounds, Scope};
use crate::camera::Vec3;
use crate::document::member;

const MOST: usize = 8;
const EASE: f64 = 0.4;

#[derive(Clone)]
pub struct Place {
    pub name: String,
    pub point: Vec3,
    bounds: Option<Bounds>,
}

impl Place {
    fn framing(name: String, bounds: Bounds) -> Place {
        let point = match &bounds {
            Bounds::Rect([x, y, w, h]) => [x + w / 2.0, y + h / 2.0, 0.0],
            other => other.box3().map_or([0.0; 3], |(centre, _)| centre),
        };
        Place {
            name,
            point,
            bounds: Some(bounds),
        }
    }
}

pub fn offered(doc: &Value) -> bool {
    doc.pointer("/viewer_tools/goto").is_some()
}

pub fn most(doc: &Value) -> usize {
    let max = doc
        .pointer("/viewer_tools/goto/max")
        .and_then(Value::as_u64);
    max.map_or(MOST, |m| m as usize)
}

pub fn places(doc: &Value, flat: bool) -> Vec<Place> {
    match doc.pointer("/viewer_tools/goto/places") {
        Some(Value::String(from)) if from == "labels" => labelled(doc, flat),
        Some(Value::Array(rows)) => rows.iter().filter_map(|r| row(r, flat)).collect(),
        _ => Vec::new(),
    }
}

fn numbers(v: Option<&Value>) -> Option<Vec<f64>> {
    v?.as_array()?.iter().map(Value::as_f64).collect()
}

fn row(r: &Value, flat: bool) -> Option<Place> {
    let name = r.get("name")?.as_str()?.to_string();
    if let Some(b) = r.get("bounds") {
        let bounds = match (flat, numbers(Some(b))) {
            (true, Some(n)) => Bounds::Rect(n.try_into().ok()?),
            _ => {
                let corner = |i: usize| -> Option<[f64; 3]> { numbers(b.get(i))?.try_into().ok() };
                let (lo, hi) = (corner(0)?, corner(1)?);
                Bounds::Box {
                    centre: [0, 1, 2].map(|k| (lo[k] + hi[k]) / 2.0),
                    half: [0, 1, 2].map(|k| (hi[k] - lo[k]).abs() / 2.0),
                }
            }
        };
        return Some(Place::framing(name, bounds));
    }
    let point = match (flat, numbers(r.get("point"))?.as_slice()) {
        (true, [x, y]) => [*x, *y, 0.0],
        (false, [x, y, z]) => [*x, *y, *z],
        _ => return None,
    };
    Some(Place {
        name,
        point,
        bounds: None,
    })
}

fn labelled(doc: &Value, flat: bool) -> Vec<Place> {
    let all = targets(doc, flat);
    let items = member(doc, "items").and_then(Value::as_object);
    let at = |id: &str| -> Option<Vec3> {
        let pos = items?.get(id).and_then(|i| member(i, "at"))?;
        numbers(member(pos, "pos"))?.try_into().ok()
    };
    let mut out = Vec::new();
    for (id, item) in items.into_iter().flatten() {
        let params = member(item, "params");
        let text = params
            .and_then(|p| member(p, "text"))
            .and_then(Value::as_str);
        let on = match member(item, "kind").and_then(Value::as_str) {
            Some("text@1") => Some(id.as_str()),
            Some("label@1") => params
                .and_then(|p| member(p, "target"))
                .and_then(Value::as_str)
                .and_then(|t| t.split('#').next()),
            _ => None,
        };
        let (Some(name), Some(on)) = (text, on) else {
            continue;
        };
        let name = name.to_string();
        match all.iter().find(|t| &*t.id == on) {
            Some(t) => out.push(Place::framing(name, t.bounds.clone())),
            None => out.extend(at(on).map(|point| Place {
                name,
                point,
                bounds: None,
            })),
        }
    }
    out
}

fn folded(text: &str) -> String {
    let lower: String = text.chars().flat_map(char::to_lowercase).collect();
    lower.nfd().filter(|c| !is_combining_mark(*c)).collect()
}

fn words(text: &str) -> Vec<&str> {
    text.split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .collect()
}

pub fn matching(places: &[Place], query: &str, most: usize) -> Vec<usize> {
    let asked = folded(query.trim());
    if asked.is_empty() {
        return Vec::new();
    }
    let parts = words(&asked);
    let names: Vec<String> = places.iter().map(|p| folded(&p.name)).collect();
    let starts = |i: &usize| names[*i].starts_with(&asked);
    let worded = |i: &usize| {
        let own = words(&names[*i]);
        !parts.is_empty() && parts.iter().all(|p| own.iter().any(|w| w.starts_with(p)))
    };
    let first = (0..places.len()).filter(starts);
    let then = (0..places.len()).filter(|i| !starts(i) && worded(i));
    first.chain(then).take(most).collect()
}

impl Scope {
    pub fn go_to(&mut self, doc: &Value, place: &Place, t: i64, cut: bool) {
        let framing = place
            .bounds
            .clone()
            .filter(|b| matches!(b, Bounds::Rect(_)) == self.rig.flat);
        self.glide_to(doc, place.point, framing, EASE, t, cut);
    }

    pub(super) fn go_to_named(&mut self, doc: &Value, query: &str, t: i64) {
        let all = places(doc, self.rig.flat);
        if let Some(&first) = matching(&all, query, 1).first() {
            self.go_to(doc, &all[first], t, false);
        }
    }
}
