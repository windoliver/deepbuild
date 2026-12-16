use std::collections::BTreeSet;

use deep_canvas::geometry_audit::{PartOf, Shape, Solid};
use deep_canvas_popup::model::{Book, Folded, CARD, SPREAD};
pub(crate) use deep_play::popup::{book_at, has_spreads, lowered};
use serde_json::{json, Value};

const METRES: f64 = 0.001;
const BETWEEN_SPREADS_MM: f64 = 100.0;

fn kind_of(item: &Value) -> &str {
    item.get("kind").and_then(Value::as_str).unwrap_or("")
}

pub(crate) fn draws_3d(doc: &Value) -> bool {
    deep_canvas_scene3d::scene::has_3d(doc) || has_spreads(doc)
}

fn page_id(folded: &Folded, k: usize) -> String {
    format!("{}#{}", folded.spread.id, folded.spread.pages[k])
}

fn plate(corners: &[[f64; 3]], along: f64) -> Shape {
    Shape::Plate {
        corners: corners
            .iter()
            .map(|p| [p[0] * METRES, p[1] * METRES, (p[2] + along) * METRES])
            .collect(),
        half: 0.0,
    }
}

pub(crate) fn solids(read: &Book, opened: Option<(&str, f64)>) -> Vec<Solid> {
    let mut out = Vec::new();
    let mut along = 0.0;
    for folded in &read.spreads {
        let angle = match opened {
            Some((id, at)) if id == folded.spread.id => at,
            _ => folded.spread.angle,
        };
        for (k, page) in folded.page_corners(angle).iter().enumerate() {
            out.push(Solid {
                id: page_id(folded, k),
                shapes: vec![plate(page, along)],
                ends: Vec::new(),
                moved: true,
                seat: None,
                part_of: Some(PartOf {
                    item: folded.spread.id.clone(),
                    joints: Vec::new(),
                }),
            });
        }
        for (card, parts) in folded.cards.iter().zip(folded.sheets(angle)) {
            out.push(Solid {
                id: card.flat.id.clone(),
                shapes: parts.iter().map(|p| plate(p, along)).collect(),
                ends: Vec::new(),
                moved: true,
                seat: None,
                part_of: None,
            });
        }
        along += folded.spread.size[1] + BETWEEN_SPREADS_MM;
    }
    out
}

pub(crate) fn relations(read: &Book) -> BTreeSet<(String, String)> {
    let mut out = BTreeSet::new();
    let mut pair = |a: String, b: String| {
        out.insert(if a <= b { (a, b) } else { (b, a) });
    };
    for folded in &read.spreads {
        pair(page_id(folded, 0), page_id(folded, 1));
        for card in &folded.cards {
            for glue in &card.flat.glue {
                let to = match folded.spread.pages.iter().position(|p| *p == glue.to) {
                    Some(k) => page_id(folded, k),
                    None => glue.to.clone(),
                };
                pair(card.flat.id.clone(), to);
            }
        }
    }
    out
}

pub(crate) fn travel(
    read: &Book,
    spread: &str,
    from: f64,
    to: f64,
    solids: &[Solid],
) -> Vec<Option<f64>> {
    let Some(folded) = read.spreads.iter().find(|f| f.spread.id == spread) else {
        return vec![Some(0.0); solids.len()];
    };
    let cards = folded.travel(from, to);
    let pages = folded.page_travel(from, to);
    solids
        .iter()
        .map(|s| {
            if s.part_of.as_ref().is_some_and(|p| p.item == spread) {
                return Some(pages * METRES);
            }
            let card = folded.cards.iter().position(|c| c.flat.id == s.id);
            Some(card.map_or(0.0, |k| cards[k] * METRES))
        })
        .collect()
}

pub(crate) fn closed_book(folded: &Folded, check: &str, t: i64) -> Vec<Value> {
    let spread = &folded.spread.id;
    let mut out: Vec<Value> = folded
        .past_the_page()
        .into_iter()
        .map(|(k, outside)| {
            let card = &folded.cards[k].flat.id;
            json!({"check": check, "code": "geometry.closed_footprint", "severity": "error", "ids": [card],
                "state": "sweeps", "t": t, "outside": outside, "sweep": {"control": spread, "value": 0},
                "what": format!("closed, {card} sticks {outside:.3} mm out past the page's edge"),
                "fix": format!("make {card} shorter by {outside:.3} mm, or glue it nearer the gutter")})
        })
        .collect();
    let (gap, sum) = (folded.spread.spine_gap, folded.stack());
    if sum > gap + 1e-9 {
        let mut ids = vec![spread.clone()];
        ids.extend(folded.cards.iter().map(|c| c.flat.id.clone()));
        out.push(json!({"check": check, "code": "geometry.spine_gap", "severity": "error", "ids": ids,
            "state": "sweeps", "t": t, "gap": gap, "sum": sum, "sweep": {"control": spread, "value": 0},
            "what": format!("closed, the cards of {spread} stack {sum:.3} mm thick in its spine gap of {gap:.3} mm"),
            "fix": format!("give {spread} a spine_gap of {sum:.3} mm or more, or use thinner paper")}));
    }
    out
}

pub(crate) fn moves_only_spreads(doc: &Value) -> bool {
    let spreads: Vec<String> = doc
        .get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .filter(|(_, i)| kind_of(i) == SPREAD)
        .map(|(id, _)| format!("items/{id}/params/angle"))
        .collect();
    let empty = |section: &str| {
        doc.get(section)
            .and_then(Value::as_object)
            .is_none_or(|m| m.is_empty())
    };
    let keyed = doc.get("channels").and_then(Value::as_object);
    !spreads.is_empty()
        && ["drivers", "controls", "assemblies", "markers", "strips"]
            .iter()
            .all(|s| empty(s))
        && doc.get("tour").is_none()
        && keyed.into_iter().flatten().all(|(_, c)| {
            c.get("target")
                .and_then(Value::as_str)
                .is_some_and(|t| spreads.iter().any(|s| s == t))
        })
        && doc
            .get("constraints")
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
            .all(|(_, c)| {
                c.get("kind").and_then(Value::as_str) == Some(deep_canvas_popup::model::GLUED)
            })
}

pub(crate) fn rows(doc: &Value, ids: &[String], t: i64) -> Option<Value> {
    let items = doc.get("items").and_then(Value::as_object)?;
    let kinds: Vec<&str> = ids
        .iter()
        .map(|id| items.get(id).map_or("", kind_of))
        .collect();
    if ids.is_empty() || !kinds.iter().all(|k| *k == SPREAD || *k == CARD) {
        return None;
    }
    let read = book_at(doc, t);
    let rows: Vec<Value> = ids
        .iter()
        .zip(kinds)
        .map(|(id, kind)| {
            if let Some(refused) = read.refused.iter().find(|r| r.card == *id) {
                return json!({"id": id, "kind": kind, "code": deep_canvas_popup::module::NO_CLOSED_FORM, "what": refused.why});
            }
            for folded in &read.spreads {
                let angle = folded.spread.angle;
                if folded.spread.id == *id {
                    return json!({"id": id, "kind": kind, "angle": angle, "pages": folded.page_corners(angle)});
                }
                if let Some(k) = folded.cards.iter().position(|c| c.flat.id == *id) {
                    return json!({"id": id, "kind": kind, "corners": folded.corners(k, angle)});
                }
            }
            json!({"id": id, "kind": kind, "code": "ref_unresolved"})
        })
        .collect();
    Some(json!({"items": rows}))
}
