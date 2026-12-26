use deep_canvas_marks::places::heat::Heat;

use super::*;
use crate::inset::{content_doc, wrapped};

const TEXELS_A_SIGMA: f64 = 4.0;
const WIDEST: u32 = 4_096;
const NARROWEST: u32 = 256;
const SEGMENTS: f64 = 256.0;

fn globe(radius: f64, across: u32) -> Mesh {
    let down = across / 2;
    let mut mesh = Mesh::default();
    for j in 0..=down {
        let v = f64::from(j) / f64::from(down);
        let lat = (0.5 - v) * ops::PI;
        for i in 0..=across {
            let u = f64::from(i) / f64::from(across);
            let lon = (u - 0.5) * 2.0 * ops::PI;
            let up = [
                ops::cos(lat) * ops::sin(lon),
                ops::sin(lat),
                ops::cos(lat) * ops::cos(lon),
            ];
            mesh.vertex(up.map(|k| k * radius), up);
            mesh.uv0.push([u, v]);
        }
    }
    let row = across + 1;
    for j in 0..down {
        for i in 0..across {
            let (north, south) = (j * row + i, (j + 1) * row + i);
            mesh.tri(south, south + 1, north, 0);
            mesh.tri(south + 1, north + 1, north, 0);
        }
    }
    mesh
}

fn unrolled(
    (id, item, items): (&str, &Value, &Map<String, Value>),
    map: &str,
    (sigma_km, size): (f64, [u32; 2]),
) -> Value {
    let round_km = 2.0 * ops::PI * RADIUS_KM;
    let mut set = item.clone();
    if let Some(set) = set.as_object_mut() {
        set.remove("parent");
        set.remove("at");
    }
    let heats = set
        .pointer_mut("/params/transforms")
        .and_then(Value::as_array_mut);
    for heat in heats
        .into_iter()
        .flatten()
        .filter_map(|t| t.get_mut("heat"))
    {
        heat["sigma"] = json!({"km": sigma_km});
        heat["grid"] = json!(1);
    }
    let half = size.map(|n| f64::from(n) / 2.0);
    let sheet = json!({
        "kind": KIND, "order": "a0", "at": {"pos": [half[0], half[1], 0.0]},
        "params": {
            "kind": "equirectangular", "center": [0, 0],
            "scale": f64::from(size[0]) / round_km, "placement": "plane",
        },
    });
    let mut content = Map::from_iter([(map.to_string(), sheet), (id.to_string(), set)]);
    let scale = item
        .pointer("/params/encode/role/scale")
        .and_then(Value::as_str);
    if let Some((scale, held)) = scale.and_then(|s| Some((s, items.get(s)?))) {
        let mut held = held.clone();
        if let Some(held) = held.as_object_mut() {
            held.remove("at");
        }
        content.insert(scale.to_string(), held);
    }
    content_doc(id, size, &content, &Value::Null)
}

pub(super) fn shell(
    ground: &Ground,
    of: (&str, &Value, &Map<String, Value>),
    (heat, radius): (&Heat, f64),
    look: &Look3,
) -> Result<(Solid, Picture), Refused> {
    let sigma_km = ops::rad(heat.sigma) * RADIUS_KM;
    let round = 360.0 / heat.sigma * TEXELS_A_SIGMA;
    let across = (round.min(f64::from(WIDEST)) as u32)
        .next_power_of_two()
        .clamp(NARROWEST, WIDEST);
    let size = [across, across / 2];
    let document = unrolled(of, &ground.flat.item, (sigma_km, size));
    let key = format!("inset:{}:{across}:{}", of.0, heat.key);
    let segments = 2.0 * ops::PI * radius / ground.step;
    let segments = segments.ceil().clamp(32.0, SEGMENTS) as u32;
    let mut h = deep_canvas::schedule::Hasher::new("scene3d.globe");
    h.text(&format!("{radius:?}:{segments}"));
    let shape = h.finish().0;
    let shape = u64::from_le_bytes(std::array::from_fn(|i| shape[i]));
    let mesh = tessellated(shape, || globe(radius, segments));
    let shell = filled(ground, of.0, of.1, (shape, mesh), ([255; 3], 1.0));
    let picture = Picture {
        id: of.0.to_string(),
        key: key.clone(),
        size,
        document: Arc::new(document),
    };
    Ok((wrapped(shell, key, look)?, picture))
}

pub fn grouped(doc: &Value, ids: &[String], t: i64) -> Option<Result<Value, Refused>> {
    let own = doc.get("items").and_then(Value::as_object)?;
    let all = (ids.iter()).all(|id| own.get(id).is_some_and(data::grouped::is_grouped));
    if ids.is_empty() || !all || !geo::in_space(doc.as_object()?) {
        return None;
    }
    let size = [0, 1].map(|i| doc["size"][i].as_u64().unwrap_or(1) as u32);
    let found = items_at(doc, t, |map_doc, items| -> Result<Value, Refused> {
        let mut rows = Vec::new();
        for id in ids {
            let item = items.get(id).unwrap_or(&Value::Null);
            let Some(map) = geo::map_of(item, own) else {
                return refused("ref_unresolved", format!("items/{id}/params/encode"));
            };
            let ground = Ground::read(map_doc, items, (id, map), size)?;
            let bound = data::BoundRows::new();
            let of = (id.as_str(), item, own);
            let held = data::grouped::read(of, None, [0.0; 2], &bound, ground.how());
            let held = held.map_err(|r| Refused {
                code: r.code,
                path: r.path,
            })?;
            let mut row = json!({"id": id, "kind": "marks@1"});
            if let (Some(row), Some(held)) = (row.as_object_mut(), held) {
                let on = |at: [f64; 3]| apply(&ground.model, at);
                row.extend(held.report_in_space(&ground.view, &on));
            }
            rows.push(row);
        }
        Ok(json!({"items": rows}))
    });
    Some(found.and_then(|rows| rows))
}
