use std::collections::BTreeMap;

use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use deep_canvas_physics::doc::{probe_pose, Panel, Refusal, Rot};
use deep_canvas_scene3d::{
    build, gltf,
    scene::{placed_at, Affine3},
    stack,
};
use serde_json::{json, Value};

type V3 = [f64; 3];
type M3 = [V3; 3];
type Items = BTreeMap<String, (Value, Affine3)>;

fn columns(a: &Affine3) -> M3 {
    [0, 1, 2].map(|c| [a[0][c], a[1][c], a[2][c]])
}

fn dot(a: V3, b: V3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn cross(a: V3, b: V3) -> V3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn inverse_of_columns([x, y, z]: M3) -> Option<M3> {
    let volume = dot(x, cross(y, z));
    let rows = [cross(y, z), cross(z, x), cross(x, y)];
    (volume != 0.0).then(|| rows.map(|r| r.map(|v| v / volume)))
}

fn turned(q: [f64; 4]) -> M3 {
    [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]]
        .map(|axis| deep_canvas_physics::backend::rotate(q, axis))
}

struct Frame {
    axes: M3,
    at: V3,
}

impl Frame {
    fn of_item(a: &Affine3) -> Frame {
        let unit = |v: V3| v.map(|x| x / deep_canvas::ops::sqrt(dot(v, v)));
        Frame {
            axes: columns(a).map(unit),
            at: [a[0][3], a[1][3], a[2][3]],
        }
    }

    fn of_body(b: &Value) -> Option<Frame> {
        let pose = probe_pose(b.get("pose").unwrap_or(&Value::Null), "pose").ok()?;
        let q = match pose.rot {
            Rot::Quat(q) => q,
            Rot::Deg(d) => crate::bound::quat(&d),
        };
        Some(Frame {
            axes: turned(q),
            at: pose.pos,
        })
    }

    fn holds(&self, v: V3) -> V3 {
        let off = [0, 1, 2].map(|i| v[i] - self.at[i]);
        self.axes.map(|axis| dot(axis, off))
    }
}

fn posed<'a>(doc: &'a Value, body: &str) -> Vec<&'a str> {
    let outputs = doc.get("outputs").and_then(Value::as_object);
    let from = outputs.into_iter().flatten().map(|(_, o)| o);
    from.filter(|o| o["from"] == body)
        .filter_map(|o| {
            let (item, field) = o["to"].as_str()?.strip_prefix("items/")?.split_once('/')?;
            (field == "at" || field.starts_with("at/")).then_some(item)
        })
        .collect()
}

fn carrier<'a>(items: &'a Items, posed: &[&str], panel: &'a str) -> Option<&'a Affine3> {
    let mut at = panel;
    for _ in 0..=items.len() {
        let (item, world) = items.get(at)?;
        if posed.contains(&at) {
            return Some(world);
        }
        at = item.get("parent")?.as_str()?;
    }
    None
}

fn vertices(scene: &Value, id: &str, item: &Value) -> Result<Option<Vec<V3>>, String> {
    let kind = item["kind"].as_str().unwrap_or_default();
    if kind.starts_with("mark.") {
        return Err("is a mark, which has no vertices to dent".into());
    }
    let mesh = if kind == "mesh.asset@1" {
        let Some(files) = scene.get(crate::source::KEPT) else {
            return Ok(None);
        };
        let sha = item.pointer("/params/sha256").and_then(Value::as_str);
        let kept = sha.and_then(|sha| files.get(sha)?.as_str());
        let Some(bytes) = kept.and_then(|b| STANDARD.decode(b).ok()) else {
            return Err(
                "is a mesh asset, which the asset store this world is read with doesn't hold"
                    .into(),
            );
        };
        let node = item.pointer("/params/node").cloned().unwrap_or(json!(0));
        gltf::mesh(&bytes, &node).ok()
    } else {
        let built = build::built(scene, id, item, &stack::Run::default(), 0.0);
        built.ok().and_then(|b| b.mesh)
    };
    mesh.map(|m| m.positions)
        .filter(|p| !p.is_empty())
        .map(Some)
        .ok_or_else(|| "builds no mesh, so it has no vertices to dent".into())
}

pub(crate) fn expand(scene: Option<&Value>, doc: Value) -> Result<Value, Vec<Refusal>> {
    let bodies = doc.get("bodies").and_then(Value::as_object);
    let named: Vec<(&String, &Value, Vec<&str>)> = bodies
        .into_iter()
        .flatten()
        .filter_map(|(id, b)| {
            let items = b.pointer("/dents/items")?.as_array()?;
            Some((id, b, items.iter().filter_map(Value::as_str).collect()))
        })
        .collect();
    if named.is_empty() {
        return Ok(doc);
    }
    let read = scene.map(|scene| placed_at(scene, 0).map(|items| (scene, items)));
    let (scene, items): (&Value, Items) = match read {
        Some(Ok((scene, items))) => (
            scene,
            items.into_iter().map(|(id, v, a)| (id, (v, a))).collect(),
        ),
        Some(Err(r)) => {
            return Err(vec![Refusal {
                code: r.code,
                path: r.path,
                actual: Value::Null,
                what: "the scene whose panels a world dents is refused".into(),
            }])
        }
        None => (&Value::Null, Items::new()),
    };
    let (mut refused, mut built) = (Vec::new(), Vec::new());
    for (body, b, panels) in named {
        let posed = posed(&doc, body);
        for (i, panel) in panels.into_iter().enumerate() {
            let mut refuse = |why: &str| {
                refused.push(Refusal {
                    code: "ref_unresolved",
                    path: format!("bodies/{body}/dents/items/{i}"),
                    actual: json!(panel),
                    what: format!("body {body} dents {panel}, which {why}"),
                });
            };
            let Some((item, world)) = items.get(panel) else {
                refuse("is not an item of the world's scene");
                continue;
            };
            let at_rest = match carrier(&items, &posed, panel) {
                Some(a) => Some(Frame::of_item(a)),
                None => Frame::of_body(b),
            };
            let item_from_world = inverse_of_columns(columns(world));
            let (Some(frame), Some(item_from_world)) = (at_rest, item_from_world) else {
                refuse("is flattened by its scale, so no dent can be drawn on it");
                continue;
            };
            let vertices = match vertices(scene, panel, item) {
                Ok(Some(v)) => v,
                Ok(None) => continue,
                Err(why) => {
                    refuse(&why);
                    continue;
                }
            };
            let placed = |p: V3| {
                [0, 1, 2].map(|r| {
                    world[r][0] * p[0] + world[r][1] * p[1] + world[r][2] * p[2] + world[r][3]
                })
            };
            let resolved = Panel {
                vertices: vertices
                    .into_iter()
                    .map(|p| frame.holds(placed(p)))
                    .collect(),
                item_from_body: item_from_world.map(|row| frame.axes.map(|axis| dot(row, axis))),
            };
            built.push((body.clone(), panel.to_string(), resolved.json()));
        }
    }
    if !refused.is_empty() {
        return Err(refused);
    }
    let mut doc = doc;
    for (body, panel, resolved) in built {
        doc["bodies"][&body]["dents"]["panels"][&panel] = resolved;
    }
    Ok(doc)
}
