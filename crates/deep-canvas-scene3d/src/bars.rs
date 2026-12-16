use deep_canvas::columns::baked::Arrays;
use serde_json::{json, Map, Value};

use crate::arrays::{self, Reader};
use crate::icons::{Unit, Units};
use crate::image::ImagePick;
use crate::look::Look3;
use crate::scene::{Camera, Facing, Image, Layer3, Refused, Scene};
use crate::spec::{feed, p, Spec, G, S};

pub const KIND: &str = "mark.bar@1";

pub const READS_PREVIOUS_STEP: &str = "bar_reads_previous_step";

const STACKED: usize = 4;
const WIDTH_PX: f64 = 24.0;
const HEIGHT_PX: f64 = 4.0;
const GAP_PX: f64 = 2.0;
const OFFSET_PX: f64 = 12.0;
const HIDE_AT: f64 = 0.99;

#[derive(Clone, Debug, PartialEq)]
pub struct Bar {
    pub id: String,
    pub anchor: String,
    pub offset: f64,
    pub hide_at: f64,
    pub color: [u8; 3],
    pub stack: usize,
    pub fill: Vec<Option<f64>>,
}

pub(crate) fn spec() -> Spec {
    let fill = |name| feed::column(name, "f64");
    let number = |name, unit, default: f64, to: f64| {
        p(
            name,
            "f64",
            unit,
            json!(default),
            S,
            json!(default),
            json!(to),
        )
    };
    Spec {
        kind: KIND,
        module: "scene3d",
        params: vec![
            p(
                "anchor",
                "ID",
                "",
                Value::Null,
                G,
                json!("units"),
                json!("units2"),
            ),
            p(
                "fill",
                "f64 column",
                "",
                Value::Null,
                S,
                fill("levels"),
                fill("levels2"),
            )
            .takes("{array: <logic>.<name>, as, part, range}"),
            number("offset", "px", OFFSET_PX, 16.0),
            number("hide_at", "", HIDE_AT, 0.5),
            p(
                "role",
                "role",
                "",
                json!("health"),
                S,
                json!("health"),
                json!("accent"),
            ),
        ],
        reads: None,
        fixture: json!({
            feed::LOGIC: feed::logic(),
            "unit": {"kind": "mark.box@1", "visible": false, "params": {"size": [0.2, 0.2, 0.2]}},
            "units": instancer("places"),
            "units2": instancer("places2"),
            "it": {"kind": KIND, "params": {"anchor": "units", "fill": fill("levels")}},
        }),
    }
}

fn instancer(pos: &str) -> Value {
    json!({"kind": "instance@1", "params": {"of": ["unit"], "live": feed::column("flags", "bool"),
           "gen": feed::column("gens", "u32"), "pos": feed::column(pos, "f32")}})
}

pub(crate) fn readers(id: &str, item: &Value) -> Vec<Reader> {
    let fill = &item["params"]["fill"];
    if !arrays::is_array(fill) {
        return Vec::new();
    }
    vec![Reader {
        name: "fill".into(),
        path: format!("items/{id}/params/fill"),
        column: fill.clone(),
    }]
}

pub(crate) fn read(
    (map, logic): (&Map<String, Value>, Option<&Arrays>),
    ids: &[String],
    t: i64,
    look: &Look3,
) -> Result<Vec<Bar>, Refused> {
    let mut out: Vec<Bar> = Vec::with_capacity(ids.len());
    for id in ids {
        let item = map
            .get("items")
            .and_then(|i| i.get(id))
            .unwrap_or(&Value::Null);
        let params = &item["params"];
        let path = format!("items/{id}/params");
        let bad = |code: &'static str, field: &str| Refused {
            code,
            path: format!("{path}/{field}"),
        };
        let anchor = params["anchor"]
            .as_str()
            .ok_or_else(|| bad("out_of_range", "anchor"))?;
        let anchored = map.get("items").and_then(|i| i.get(anchor));
        if anchored.and_then(|a| a["kind"].as_str()) != Some("instance@1") {
            return Err(bad("ref_unresolved", "anchor"));
        }
        let stack = out.iter().filter(|b| b.anchor == anchor).count();
        if stack >= STACKED {
            return Err(bad("out_of_range", "anchor"));
        }
        let number = |field: &str, or: f64| match &params[field] {
            Value::Null => Ok(or),
            v => v
                .as_f64()
                .filter(|v| v.is_finite())
                .ok_or_else(|| bad("out_of_range", field)),
        };
        let role = params["role"].as_str().unwrap_or("health");
        let color = look.role(role).ok_or_else(|| bad("out_of_range", "role"))?;
        let reader = readers(id, item)
            .pop()
            .ok_or_else(|| bad("bad_column", "fill"))?;
        let m = arrays::at(map, logic, &reader, t)?;
        let fill = (0..m.hidden.len())
            .map(|row| match m.hidden[row] {
                true => None,
                false => m.values.get(row * m.per).copied(),
            })
            .collect();
        out.push(Bar {
            id: id.clone(),
            anchor: anchor.to_string(),
            offset: number("offset", OFFSET_PX)?,
            hide_at: number("hide_at", HIDE_AT)?,
            color,
            stack,
            fill,
        });
    }
    Ok(out)
}

fn fill_of(bar: &Bar, u: &Unit) -> Option<f64> {
    bar.fill.get(u.slot as usize).copied().flatten()
}

fn shown(bar: &Bar, u: &Unit, units: &Units) -> bool {
    fill_of(bar, u).is_some_and(|f| f < bar.hide_at || units.selected.contains(&u.id))
}

fn lift(bar: &Bar) -> f64 {
    bar.offset + HEIGHT_PX / 2.0 + bar.stack as f64 * (HEIGHT_PX + GAP_PX)
}

fn rect(camera: &Camera, u: &Unit, bar: &Bar, ps: f64) -> Option<[f64; 4]> {
    let p = camera.project(u.top)?;
    let (cx, cy) = (p[0] / ps, p[1] / ps - lift(bar));
    Some([
        cx - WIDTH_PX / 2.0,
        cy - HEIGHT_PX / 2.0,
        WIDTH_PX,
        HEIGHT_PX,
    ])
}

fn toward_eye(camera: &Camera, u: &Unit, by: f64) -> [f64; 3] {
    let d = [0, 1, 2].map(|k| camera.eye[k] - u.top[k]);
    let n = deep_canvas::ops::sqrt(d.iter().map(|v| v * v).sum::<f64>()).max(1e-9);
    let reach = u.extent.max(0.5) * by;
    [0, 1, 2].map(|k| u.top[k] + d[k] / n * reach)
}

fn quad(id: String, pos: [f64; 3], size: [f64; 2], offset: [f64; 2], tint: [u8; 3]) -> Image {
    Image {
        id,
        asset: String::new(),
        pos,
        size,
        world: false,
        facing: Facing::Camera,
        axes: [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0]],
        fog: false,
        tint,
        offset,
        pick: ImagePick::None,
        mask: None,
    }
}

pub(crate) fn draw(layers: &mut [Layer3], units: &Units, camera: &Camera) {
    let owner = |id: &str| id.split('#').next().unwrap_or(id).to_string();
    let ours: std::collections::BTreeSet<String> =
        units.bars.iter().map(|b| b.id.clone()).collect();
    for layer in layers.iter_mut() {
        layer.images.retain(|i| !ours.contains(&owner(&i.id)));
    }
    let ps = units.pixel_scale.max(1.0);
    for bar in &units.bars {
        let Some(fed) = units.feds.iter().find(|f| f.id == bar.anchor) else {
            continue;
        };
        let held = format!("{}#", bar.anchor);
        let holds = |l: &Layer3| {
            l.solids.iter().any(|s| s.id.starts_with(&held))
                || l.images.iter().any(|i| i.id.starts_with(&held))
        };
        let Some(at) = layers
            .iter()
            .position(holds)
            .or(layers.len().checked_sub(1))
        else {
            continue;
        };
        let dark = bar.color.map(|c| c / 4);
        for u in fed.units.iter().filter(|u| shown(bar, u, units)) {
            let id = format!("{}#{}", bar.id, u.slot);
            let up = -lift(bar) * ps;
            let [w, h] = [WIDTH_PX * ps, HEIGHT_PX * ps];
            let track = quad(
                id.clone(),
                toward_eye(camera, u, 1.0),
                [w, h],
                [0.0, up],
                dark,
            );
            layers[at].images.push(track);
            let f = fill_of(bar, u).unwrap_or(0.0).clamp(0.0, 1.0);
            if f * w >= 0.5 {
                let front = toward_eye(camera, u, 1.01);
                let x = (f - 1.0) * w / 2.0;
                layers[at]
                    .images
                    .push(quad(id, front, [f * w, h], [x, up], bar.color));
            }
        }
    }
}

pub fn reading(scene: &Scene, id: &str) -> Option<Value> {
    let units = &scene.units;
    let bar = units.bars.iter().find(|b| b.id == id)?;
    let fed = units.feds.iter().find(|f| f.id == bar.anchor)?;
    let ps = units.pixel_scale.max(1.0);
    let mut out = vec![Value::Null; fed.slots];
    for u in &fed.units {
        let fill = fill_of(bar, u).map_or(0.0, |f| f.clamp(0.0, 1.0));
        out[u.slot as usize] = json!({
            "slot": u.slot, "id": u.id, "shown": shown(bar, u, units),
            "rect": rect(&scene.camera, u, bar, ps), "fill_px": fill * WIDTH_PX,
        });
    }
    Some(Value::Array(out))
}

pub fn plant_previous_step(doc: &Value, arrays: &mut Arrays) {
    let items = doc
        .get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten();
    for (_, bar) in items.filter(|(_, i)| i["kind"] == KIND) {
        let form = bar.pointer("/params/fill/array").and_then(Value::as_str);
        for s in form
            .and_then(|f| arrays.get_mut(f))
            .into_iter()
            .flat_map(|a| &mut a.steps)
        {
            s.step += 1;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::frames::Frames;
    use crate::scene::Labels;

    fn bar_over_two_units() -> Value {
        let array = |ty: &str, values: Value| {
            json!({"type": ty, "count": 2, "every": 1, "linear": false,
                "steps": [{"step": 0, "changed": [[0, 2]], "values": [[0, values]]}]})
        };
        json!({
            "format": 1, "profile": "figure", "title": "A bar over a damaged unit",
            "description": "Two units of a logic-fed instancer, one at full health and one at half, with a health bar.",
            "size": [480, 360], "camera": "cam", "requires": {"modules": {"scene3d": "^1"}},
            "arrays": {
                "army.live": array("bool", json!([true, true])),
                "army.gen": array("i32", json!([0, 0])),
                "army.pos": array("vec3", json!([[-1, 0, 0], [1, 0, 0]])),
                "army.hp": array("f64", json!([1.0, 0.5])),
            },
            "items": {
                "cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
                        "params": {"projection": "perspective", "position": [0, 3, 6], "target": [0, 0, 0], "fov": 40}},
                "tank": {"id": "tank", "kind": "mark.box@1", "name": "Tank", "order": "a1", "visible": false,
                         "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "ink"}}}},
                "units": {"id": "units", "kind": "instance@1", "name": "Units", "order": "a2",
                          "params": {"of": ["tank"],
                                     "live": {"array": "army.live", "as": "bool"},
                                     "gen": {"array": "army.gen", "as": "u32"},
                                     "pos": {"array": "army.pos", "as": "f32"}}},
                "health": {"id": "health", "kind": KIND, "name": "Health", "order": "a3",
                           "params": {"anchor": "units", "fill": {"array": "army.hp", "as": "f64"}}},
            },
        })
    }

    #[test]
    fn a_bar_draws_over_the_damaged_unit_only() {
        let look = Look3::read(&json!({"roles": {"ink": "#202020", "health": "#2fbf5f"}})).unwrap();
        let mut labels = Labels::new();
        let mut frames = Frames::new(&bar_over_two_units(), &look, &mut labels).unwrap();
        frames
            .at(0, [480, 360], &Default::default(), &mut labels)
            .unwrap();
        let scene = frames.scene();
        let drawn: Vec<&str> = (scene.layers.iter().flat_map(|l| &l.images))
            .map(|i| i.id.as_str())
            .collect();
        assert!(
            drawn.contains(&"health#1"),
            "a bar over the unit at half health: {drawn:?}"
        );
        assert!(
            !drawn.contains(&"health#0"),
            "none over the unit at full health: {drawn:?}"
        );
        let slots = reading(scene, "health").expect("the bar's reading");
        assert_eq!(slots[1]["fill_px"], json!(WIDTH_PX / 2.0));
    }

    #[test]
    fn the_bars_schema_gives_its_defaults() {
        let spec = spec();
        let default = |name: &str| {
            spec.params
                .iter()
                .find(|q| q.name == name)
                .map(|q| q.default.clone())
        };
        assert_eq!(default("offset"), Some(json!(OFFSET_PX)));
        assert_eq!(default("hide_at"), Some(json!(HIDE_AT)));
        assert_eq!(default("role"), Some(json!("health")));
        assert_eq!(default("anchor"), Some(Value::Null));
        assert_eq!(default("fill"), Some(Value::Null));
    }
}
