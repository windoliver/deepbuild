use std::path::Path;

use deep_canvas_scene3d::contributed::Fills;
use deep_canvas_scene3d::geom::{dot, sub, V3};
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{Camera, Labels, Scene};
use deep_canvas_scene3d::shade::{self, Caster, Lit, Plane, Planted as Shaded};
use serde_json::{json, Map, Value};

use crate::{refused, view3d_args, App, Planted};

struct Drawn {
    linear: Vec<f32>,
    ids: Vec<u8>,
    picks: Value,
}

fn draw(app: &mut App, out: &str, call: &Value, doc: &Value, name: &str) -> Result<Drawn, Value> {
    let path = Path::new(out).join(format!("shade-agree-{name}.json"));
    let text = serde_json::to_vec(doc).map_err(|e| refused("bad_input", e.to_string()))?;
    std::fs::write(&path, text).map_err(|e| refused("not_written", e.to_string()))?;
    let mut view = json!({
        "call": "view3d", "doc": path.to_string_lossy(), "look": call["look"], "size": call["size"],
        "class": "export", "fps": 60, "from": 0, "frames": 1, "capture": [0], "targets": ["linear", "ids"],
    });
    if !call["assets"].is_null() {
        view["assets"] = call["assets"].clone();
    }
    let reply = view3d_args::call(app, out, &view);
    if reply.get("code").is_some() {
        return Err(reply);
    }
    let shot = &reply["frames"][0];
    let read = |of: &str, ext: &str| {
        let file = shot[of]
            .as_str()
            .ok_or_else(|| refused("render_failed", format!("the frame holds no {of} target")))?;
        std::fs::read(Path::new(out).join(format!("{file}.{ext}")))
            .map_err(|e| refused("render_failed", e.to_string()))
    };
    let linear = read("linear", "f32")?;
    let ids = image::load_from_memory(&read("ids", "png")?)
        .map_err(|e| refused("render_failed", e.to_string()))?
        .to_rgba8()
        .into_raw();
    Ok(Drawn {
        linear: linear
            .as_chunks::<4>()
            .0
            .iter()
            .map(|b| f32::from_le_bytes(*b))
            .collect(),
        ids,
        picks: shot["picks"].clone(),
    })
}

impl Drawn {
    fn value(&self, size: [u32; 2], [x, y]: [u32; 2]) -> f64 {
        let per = self.linear.len() / (size[0] * size[1]).max(1) as usize;
        let o = (y * size[0] + x) as usize * per;
        let c = |i: usize| f64::from(self.linear.get(o + i).copied().unwrap_or(0.0));
        0.2126 * c(0) + 0.7152 * c(1) + 0.0722 * c(2)
    }

    fn item(&self, size: [u32; 2], [x, y]: [u32; 2]) -> Option<&str> {
        let o = ((y * size[0] + x) * 4) as usize;
        let pick = u32::from_le_bytes(self.ids.get(o..o + 4)?.try_into().ok()?);
        let name = self.picks[pick.to_string()].as_str()?;
        name.split('#').next()
    }
}

fn seeded(seed: u64) -> impl FnMut() -> f64 {
    let mut s = seed;
    move || {
        s = s.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = s;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        (z ^ (z >> 31)) as f64 / u64::MAX as f64
    }
}

fn edge_distance(q: V3, a: V3, b: V3) -> f64 {
    let ab = sub(b, a);
    let len = dot(ab, ab);
    let s = if len > 0.0 {
        (dot(sub(q, a), ab) / len).clamp(0.0, 1.0)
    } else {
        0.0
    };
    let d = sub(q, [a[0] + ab[0] * s, a[1] + ab[1] * s, a[2] + ab[2] * s]);
    deep_canvas::ops::sqrt(dot(d, d))
}

fn alone(drawn: &Drawn, size: [u32; 2], [x, y]: [u32; 2], receiver: &str) -> bool {
    (x.saturating_sub(1)..=(x + 1).min(size[0] - 1)).all(|x| {
        (y.saturating_sub(1)..=(y + 1).min(size[1] - 1))
            .all(|y| drawn.item(size, [x, y]) == Some(receiver))
    })
}

fn covered(camera: &Camera, plane: &Plane, [x, y]: [u32; 2]) -> [V3; 4] {
    [[0, 0], [1, 0], [0, 1], [1, 1]].map(|[i, j]| {
        let at = |depth: f64| camera.unproject(f64::from(x + i), f64::from(y + j), depth);
        let (a, b) = (at(1.0), at(2.0));
        let ray = sub(b, a);
        let s = dot(plane.normal, sub(plane.point, a)) / dot(plane.normal, ray);
        [a[0] + ray[0] * s, a[1] + ray[1] * s, a[2] + ray[2] * s]
    })
}

fn vec3(v: &Value) -> Option<V3> {
    let a = v.as_array()?;
    Some([
        a.first()?.as_f64()?,
        a.get(1)?.as_f64()?,
        a.get(2)?.as_f64()?,
    ])
}

fn evaluated(doc: &Value, call: &Value) -> Result<Scene, Value> {
    let read = |sha: &str| {
        call["assets"][sha]
            .as_str()
            .and_then(|p| std::fs::read(p).ok())
    };
    let look =
        Look3::read(&call["look"]).map_err(|e| refused("bad_input", format!("look: {e}")))?;
    let fills = Fills::of(view3d_args::pack_sealed()?, None);
    crate::particles::evaluate_sourced(doc, 0, &look, &mut Labels::new(), &read, fills)
}

pub fn call(app: &mut App, out: &str, call: &Value) -> Value {
    match run(app, out, call) {
        Ok(v) | Err(v) => v,
    }
}

fn run(app: &mut App, out: &str, call: &Value) -> Result<Value, Value> {
    let bad = |what: &str| refused("bad_input", what);
    let text = std::fs::read(
        call["doc"]
            .as_str()
            .ok_or_else(|| bad("doc is a document's path"))?,
    )
    .map_err(|e| refused("bad_input", e.to_string()))?;
    let mut doc: Value =
        serde_json::from_slice(&text).map_err(|e| refused("bad_input", e.to_string()))?;
    let size: [u32; 2] =
        serde_json::from_value(call["size"].clone()).map_err(|_| bad("size is [w, h]"))?;
    let light_id = call["light"]
        .as_str()
        .ok_or_else(|| bad("light names a light item"))?;
    let receiver = call["receiver"]["item"]
        .as_str()
        .ok_or_else(|| bad("receiver.item names an item"))?;
    let (Some(point), Some(normal)) = (
        vec3(&call["receiver"]["point"]),
        vec3(&call["receiver"]["normal"]),
    ) else {
        return Err(bad("receiver.point and receiver.normal are vec3"));
    };
    let within = call["within"]
        .as_array()
        .map(|w| w.iter().filter_map(vec3).collect::<Vec<_>>());
    let Some([lo, hi]) = within.and_then(|w| <[V3; 2]>::try_from(w).ok()) else {
        return Err(bad("within is [min vec3, max vec3]"));
    };
    let (wanted, seed) = (
        call["points"].as_u64().unwrap_or(400) as usize,
        call["seed"].as_u64().unwrap_or(0),
    );
    let margin = call["margin"].as_f64().unwrap_or(0.1);
    let k = (0..3)
        .max_by(|a, b| normal[*a].abs().total_cmp(&normal[*b].abs()))
        .unwrap_or(1);
    if normal[k] == 0.0 {
        return Err(bad("receiver.normal is not zero"));
    }
    doc["size"] = json!(size);
    if let Some(items) = doc["items"].as_object_mut() {
        items.retain(|id, i| {
            id == light_id || !i["kind"].as_str().is_some_and(|k| k.starts_with("light."))
        });
    }
    let scene = evaluated(&doc, call)?;
    let light = (scene.lights.iter().find(|l| l.id == light_id))
        .ok_or_else(|| bad("light names a light the scene draws"))?;
    let planted = Shaded {
        shifted: app.planted == Some(Planted::Named(shade::SHIFTED)),
        ..Shaded::default()
    };
    let casters: Vec<Caster> = shade::casters(&scene, light);
    let plane = Plane { point, normal };
    let mut edges: Vec<(V3, V3)> = Vec::new();
    for c in &casters {
        if let Ok(f) = shade::footprint(light, c, &plane, planted) {
            for o in &f.outlines {
                edges.extend((0..o.len()).map(|i| (o[i], o[(i + 1) % o.len()])));
            }
        }
    }
    let mut hidden_doc = doc.clone();
    for c in &casters {
        if let Some(item) = hidden_doc["items"].get_mut(&c.id) {
            item["cast_shadow"] = json!(false);
        }
    }
    let with = draw(app, out, call, &doc, "with")?;
    let hidden = draw(app, out, call, &hidden_doc, "hidden")?;
    let mut next = seeded(seed);
    let mut points: Vec<Value> = Vec::new();
    let mut first: Option<Value> = None;
    for _ in 0..wanted * 200 {
        if points.len() >= wanted {
            break;
        }
        let mut p = [0.0; 3];
        for (a, v) in p.iter_mut().enumerate() {
            *v = lo[a] + (hi[a] - lo[a]) * next();
        }
        let (i, j) = ((k + 1) % 3, (k + 2) % 3);
        p[k] = (dot(normal, point) - normal[i] * p[i] - normal[j] * p[j]) / normal[k];
        let near = |p: V3| edges.iter().any(|(a, b)| edge_distance(p, *a, *b) < margin);
        if near(p) {
            continue;
        }
        let Some(at) = scene.camera.project(p) else {
            continue;
        };
        let pixel = [at[0].floor(), at[1].floor()];
        if pixel[0] < 0.0
            || pixel[1] < 0.0
            || pixel[0] >= f64::from(size[0])
            || pixel[1] >= f64::from(size[1])
        {
            continue;
        }
        let pixel = pixel.map(|v| v as u32);
        if !alone(&with, size, pixel, receiver)
            || covered(&scene.camera, &plane, pixel).into_iter().any(near)
        {
            continue;
        }
        let answer =
            shade::lit(light, p, &casters, planted).map_err(|r| refused("refused", r.code()))?;
        let (lit, by) = match answer {
            Lit::Lit => (true, Value::Null),
            Lit::Unreached => (false, Value::Null),
            Lit::By(c) => (false, json!(casters[c].id)),
        };
        let (value, bare) = (with.value(size, pixel), hidden.value(size, pixel));
        let agrees = bare > 0.0
            && if lit {
                (value - bare).abs() <= 0.02 * bare
            } else {
                value <= 0.02 * bare
            };
        if !agrees && first.is_none() {
            first = Some(
                json!({"point": p, "lit": lit, "value": value, "hidden": bare, "pixel": pixel}),
            );
        }
        points.push(json!({"point": p, "pixel": pixel, "lit": lit, "by": by, "value": value, "hidden": bare}));
    }
    let mut reply = Map::new();
    reply.insert("check".into(), json!("shade.agree"));
    let short = points.len() < wanted;
    let result = if first.is_some() || short {
        "FAIL"
    } else {
        "PASS"
    };
    reply.insert("result".into(), json!(result));
    if let Some(f) = &first {
        let reason = format!(
            "at {} lit answers {}, but the frame reads {} with the casters and {} with them hidden",
            f["point"], f["lit"], f["value"], f["hidden"]
        );
        reply.insert("reason".into(), json!(reason));
    } else if short {
        let reason = format!(
            "only {} of {wanted} points lie on {receiver}, {margin} m from every edge",
            points.len()
        );
        reply.insert("reason".into(), json!(reason));
    }
    reply.insert("points".into(), Value::Array(points));
    if let Some(f) = first {
        reply.insert("first".into(), f);
    }
    Ok(Value::Object(reply))
}
