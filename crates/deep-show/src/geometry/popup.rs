use std::collections::BTreeSet;

use deep_canvas::geometry_audit::{PartOf, Shape, Solid};
use deep_canvas_popup::model::{book, Book, Folded, CARD, SPREAD};
use serde_json::{json, Value};

const METRES: f64 = 0.001;
const BETWEEN_SPREADS_MM: f64 = 100.0;

fn kind_of(item: &Value) -> &str {
    item.get("kind").and_then(Value::as_str).unwrap_or("")
}

pub(crate) fn has_spreads(doc: &Value) -> bool {
    doc.get("items")
        .and_then(Value::as_object)
        .is_some_and(|items| items.values().any(|i| kind_of(i) == SPREAD))
}

pub(crate) fn draws_3d(doc: &Value) -> bool {
    deep_canvas_scene3d::scene::has_3d(doc) || has_spreads(doc)
}

pub(crate) fn book_at(doc: &Value, t: i64) -> Book {
    let mut read = book(doc);
    let placed = deep_canvas_scene3d::scene::placed_at(doc, t).unwrap_or_default();
    for folded in &mut read.spreads {
        let evaluated = placed
            .iter()
            .find(|(id, _, _)| *id == folded.spread.id)
            .and_then(|(_, item, _)| item.pointer("/params/angle"))
            .and_then(Value::as_f64);
        if let Some(angle) = evaluated {
            folded.spread.angle = angle.clamp(0.0, 180.0);
        }
    }
    read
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

const PAGE_BOARD_M: f64 = 0.001;
const PAGE_PAPER: [f64; 4] = [0.80, 0.78, 0.74, 1.0];
const CARD_PAPER: [f64; 4] = [0.96, 0.95, 0.92, 1.0];

fn minus(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn cross(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn unit(a: [f64; 3]) -> Option<[f64; 3]> {
    let l = deep_canvas::ops::sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
    (l > 1e-12).then(|| a.map(|x| x / l))
}

fn turns([across, normal, along]: [[f64; 3]; 3]) -> [f64; 3] {
    use deep_canvas::ops::{asin, atan2, deg};
    let lean = across[2];
    if lean.abs() > 1.0 - 1e-9 {
        return [
            0.0,
            -90.0 * lean.signum(),
            deg(atan2(-normal[0], normal[1])),
        ];
    }
    [
        deg(atan2(normal[2], along[2])),
        deg(asin(-lean)),
        deg(atan2(across[1], across[0])),
    ]
}

fn sheet(flat: &[[f64; 2]], stood: &[[f64; 3]], thick: f64, lift: f64) -> Option<(Value, Value)> {
    let n = flat.len() as f64;
    let middle = [
        flat.iter().map(|q| q[0]).sum::<f64>() / n,
        flat.iter().map(|q| q[1]).sum::<f64>() / n,
    ];
    let at_middle: [f64; 3] = std::array::from_fn(|k| stood.iter().map(|p| p[k]).sum::<f64>() / n);
    let (far, turned) = (1..flat.len()).find_map(|a| {
        ((a + 1)..flat.len()).find_map(|b| {
            let (d, e) = (
                [flat[a][0] - flat[0][0], flat[a][1] - flat[0][1]],
                [flat[b][0] - flat[0][0], flat[b][1] - flat[0][1]],
            );
            let det = d[0] * e[1] - d[1] * e[0];
            (det.abs() > 1e-9)
                .then_some(((a, b), [e[1] / det, -d[1] / det, -e[0] / det, d[0] / det]))
        })
    })?;
    let (first, second) = (minus(stood[far.0], stood[0]), minus(stood[far.1], stood[0]));
    let across = unit(std::array::from_fn(|k| {
        turned[0] * first[k] + turned[1] * second[k]
    }))?;
    let along = unit(std::array::from_fn(|k| {
        turned[2] * first[k] + turned[3] * second[k]
    }))?;
    let normal = cross(along, across);
    let pos: [f64; 3] = std::array::from_fn(|k| at_middle[k] * METRES + normal[k] * lift);
    let plan: Vec<[f64; 2]> = flat
        .iter()
        .map(|q| [(q[0] - middle[0]) * METRES, (q[1] - middle[1]) * METRES])
        .collect();
    Some((
        json!({"outline": plan, "thickness": thick, "uv0": {"planar": {"axis": "y"}}, "uv_scale": 1}),
        json!({"pos": pos, "rot": turns([across, normal, along]), "middle": middle}),
    ))
}

enum Paper<'a> {
    Plain([f64; 4]),
    Printed(&'a str, &'a [[f64; 2]], bool),
}

fn printed(art: &str, outline: &[[f64; 2]], middle: [f64; 2], mirrored: bool) -> Value {
    let [x0, y0, x1, y1] = deep_canvas_popup::dieline::bounds(outline);
    let (wide, high) = (x1 - x0, y1 - y0);
    let (across, from) = if mirrored {
        (-1000.0 / wide, 1.0 - (middle[0] - x0) / wide)
    } else {
        (1000.0 / wide, (middle[0] - x0) / wide)
    };
    json!({"base_color": [1, 1, 1, 1], "roughness": 0.9, "double_sided": true, "alpha_mode": "mask",
        "maps": {"base_color": {"sha256": art, "wrap": "clamp", "transform": {
            "rotation": 90, "scale": [-1000.0 / high, across],
            "offset": [from, (middle[1] - y0) / high]}}}})
}

pub(crate) fn lowered(doc: &Value, t: i64) -> Option<Value> {
    if !has_spreads(doc) {
        return None;
    }
    let read = book_at(doc, t);
    let mut out = doc.clone();
    let source = doc.get("items")?.as_object()?;
    let like = |from: &str, id: &str, kind: &str, params: Value| {
        let mut item = json!({"id": id, "name": id, "kind": kind, "params": params});
        for field in ["order", "layer"] {
            if let Some(v) = source.get(from).and_then(|i| i.get(field)) {
                item[field] = v.clone();
            }
        }
        item
    };
    let mut made: Vec<(String, Value)> = Vec::new();
    let mut put = |from: &str, id: String, paper: Paper<'_>, shape: Option<(Value, Value)>| {
        let Some((params, mut at)) = shape else {
            return;
        };
        let middle = at.as_object_mut().and_then(|a| a.remove("middle"));
        let middle: [f64; 2] = middle
            .and_then(|m| serde_json::from_value(m).ok())
            .unwrap_or_default();
        let (material, look) = match paper {
            Paper::Plain(plain) => (
                format!("{from}.paper"),
                json!({"base_color": plain, "roughness": 0.9, "double_sided": true}),
            ),
            Paper::Printed(art, outline, mirrored) => (
                format!("{id}.paper"),
                printed(art, outline, middle, mirrored),
            ),
        };
        if !made.iter().any(|(m, _)| *m == material) {
            made.push((material.clone(), like(from, &material, "material@1", look)));
        }
        let mut item = like(from, &id, "slab@1", params);
        item["at"] = at;
        item["material"] = json!(material);
        made.push((id, item));
    };
    for folded in &read.spreads {
        let (spread, angle) = (&folded.spread, folded.spread.angle);
        let [width, height] = spread.size;
        let centred = |p: [f64; 3]| [p[0], p[1], p[2] - height / 2.0];
        let flat_pages = [[0.0, width / 2.0], [width / 2.0, width]]
            .map(|[x0, x1]| [[x0, 0.0], [x1, 0.0], [x1, height], [x0, height]]);
        let stood = folded.page_corners(angle);
        let page_order = [[0, 1, 2, 3], [0, 1, 2, 3]];
        for k in 0..2 {
            let corners: Vec<[f64; 3]> = page_order[k]
                .iter()
                .map(|c| centred(stood[k][*c]))
                .collect();
            put(
                &spread.id,
                format!("{}.page{k}", spread.id),
                Paper::Plain(PAGE_PAPER),
                sheet(&flat_pages[k], &corners, PAGE_BOARD_M, -PAGE_BOARD_M),
            );
        }
        let sheets = folded.sheets(angle);
        for ((card, parts), stood) in folded.cards.iter().zip(&folded.parts).zip(&sheets) {
            for (k, (flat, stood)) in parts.iter().zip(stood).enumerate() {
                let corners: Vec<[f64; 3]> = stood.iter().map(|p| centred(*p)).collect();
                let half = card.caliper * METRES / 2.0;
                let faces = [
                    ("front", card.front.as_deref(), half, false),
                    ("back", card.back.as_deref(), 0.0, true),
                ];
                for (face, art, lift, mirrored) in faces {
                    put(
                        &card.flat.id,
                        format!("{}.sheet{k}.{face}", card.flat.id),
                        art.map_or(Paper::Plain(CARD_PAPER), |sha| {
                            Paper::Printed(sha, &card.flat.outline, mirrored)
                        }),
                        sheet(flat, &corners, half, lift),
                    );
                }
            }
        }
    }
    let folded_kinds: Vec<String> = source
        .iter()
        .filter(|(_, i)| matches!(kind_of(i), SPREAD | CARD))
        .map(|(id, _)| format!("items/{id}/"))
        .collect();
    let reads_folded = |e: &Value| {
        (e.get("vars")
            .and_then(Value::as_object)
            .into_iter()
            .flatten())
        .any(|(_, v)| {
            v.as_str()
                .is_some_and(|s| folded_kinds.iter().any(|f| s.starts_with(f.as_str())))
        })
    };
    let pinned: Vec<String> = (doc.get("drivers").and_then(Value::as_object).into_iter())
        .flatten()
        .filter(|(_, e)| reads_folded(e))
        .filter_map(|(_, e)| e.get("target").and_then(Value::as_str).map(str::to_string))
        .collect();
    let items = out.get_mut("items")?.as_object_mut()?;
    items.retain(|_, i| !matches!(kind_of(i), SPREAD | CARD));
    items.extend(made);
    if !pinned.is_empty() {
        let placed = deep_canvas_scene3d::scene::placed_at(doc, t).unwrap_or_default();
        for target in &pinned {
            let mut parts = target.splitn(4, '/').skip(1);
            let (Some(id), Some(section)) = (parts.next(), parts.next()) else {
                continue;
            };
            let at_t = placed.iter().find(|(p, _, _)| p == id);
            if let (Some((_, item, _)), Some(own)) = (at_t, items.get_mut(id)) {
                if let Some(v) = item.get(section) {
                    own[section] = v.clone();
                }
            }
        }
    }
    if let Some(drivers) = out.get_mut("drivers").and_then(Value::as_object_mut) {
        drivers.retain(|_, e| !reads_folded(e));
    }
    for section in ["channels", "drivers"] {
        if let Some(entries) = out.get_mut(section).and_then(Value::as_object_mut) {
            entries.retain(|_, e| {
                !e.get("target")
                    .and_then(Value::as_str)
                    .is_some_and(|t| folded_kinds.iter().any(|f| t.starts_with(f.as_str())))
            });
        }
    }
    if let Some(entries) = out.get_mut("constraints").and_then(Value::as_object_mut) {
        entries.retain(|_, c| {
            c.get("kind").and_then(Value::as_str) != Some(deep_canvas_popup::model::GLUED)
        });
    }
    Some(out)
}
