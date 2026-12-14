use deep_canvas_motion::{eval, program::Program};
use deep_canvas_popup::model::{book, Book, CARD, SPREAD};
use serde_json::{json, Map, Value};

const METRES: f64 = 0.001;

fn kind_of(item: &Value) -> &str {
    item.get("kind").and_then(Value::as_str).unwrap_or("")
}

pub fn has_spreads(doc: &Value) -> bool {
    doc.get("items")
        .and_then(Value::as_object)
        .is_some_and(|items| items.values().any(|i| kind_of(i) == SPREAD))
}

pub fn book_at(doc: &Value, t: i64) -> Book {
    let items = evaluated(doc, t, &[]);
    opened(doc, &items)
}

fn evaluated(doc: &Value, t: i64, pinned: &[(&str, &str)]) -> Map<String, Value> {
    let Some(map) = doc.as_object() else {
        return Map::new();
    };
    let Ok(program) = Program::compile(map) else {
        return Map::new();
    };
    let mut state = program.state();
    program.evaluate_local(t, eval::Validity::Full, &mut state);
    eval::written_with(map, &program, &state, |id| {
        pinned.iter().any(|&(target, _)| target == id)
    })
}

fn opened(doc: &Value, items: &Map<String, Value>) -> Book {
    let mut read = book(doc);
    for folded in &mut read.spreads {
        let evaluated = items
            .get(&folded.spread.id)
            .and_then(|item| item.pointer("/params/angle"))
            .and_then(Value::as_f64);
        if let Some(angle) = evaluated {
            folded.spread.angle = angle.clamp(0.0, 180.0);
        }
    }
    read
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

pub fn lowered(doc: &Value, t: i64) -> Option<Value> {
    if !has_spreads(doc) {
        return None;
    }
    let mut out = doc.clone();
    let source = doc.get("items")?.as_object()?;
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
    let pinned: Vec<_> = doc
        .get("drivers")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .filter(|(_, e)| reads_folded(e))
        .filter_map(|(_, e)| {
            let path = e.get("target")?.as_str()?.strip_prefix("items/")?;
            let mut parts = path.split('/');
            Some((parts.next()?, parts.next()?))
        })
        .collect();
    let evaluated = evaluated(doc, t, &pinned);
    let read = opened(doc, &evaluated);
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
    let items = out.get_mut("items")?.as_object_mut()?;
    items.retain(|_, i| !matches!(kind_of(i), SPREAD | CARD));
    items.extend(made);
    for (id, section) in pinned {
        let value = evaluated.get(id).and_then(|item| item.get(section));
        if let (Some(value), Some(own)) = (value, items.get_mut(id)) {
            own[section] = value.clone();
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
