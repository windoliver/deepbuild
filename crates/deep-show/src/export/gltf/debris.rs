use std::collections::BTreeMap;

use deep_canvas::camera::FLICKS_PER_SECOND;
use deep_canvas_physics::caps::RAPIER3D;
use deep_canvas_physics::check::check;
use deep_canvas_physics::occurrence::step_flicks;
use deep_canvas_physics::roles::TABLE;
use deep_canvas_physics::{written, Planted};
use deep_physics_rapier::runner::Run;
use deep_physics_rapier::{bound, breakable, channels, source};
use serde_json::{json, Map, Value};

use super::plan::{Channel, ClipOut, Plan};

pub(super) struct Shown {
    frame: i64,
    items: BTreeMap<String, Vec<bool>>,
}

fn breaks(world: &Value) -> bool {
    world
        .get("breakables")
        .and_then(Value::as_object)
        .is_some_and(|b| !b.is_empty())
}

fn moves_items(world: &Value) -> bool {
    (world.get("outputs").and_then(Value::as_object))
        .into_iter()
        .flatten()
        .any(|(_, o)| {
            o["to"]
                .as_str()
                .is_some_and(|to| to.starts_with("items/") && to.ends_with("/at"))
        })
}

pub(super) fn baked(
    doc: &Value,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
    t: i64,
    drawn: bool,
    planted: Planted,
) -> Result<(Value, Shown), Value> {
    let mut shown = Shown {
        frame: 1,
        items: BTreeMap::new(),
    };
    let worlds: Vec<(String, Value)> = doc
        .get("worlds")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .filter(|(_, w)| breaks(w) || (drawn && moves_items(w)))
        .map(|(id, w)| (id.clone(), w.clone()))
        .collect();
    if worlds.is_empty() {
        return Ok((doc.clone(), shown));
    }
    let span = doc.pointer("/transport/span").cloned().unwrap_or(json!(0));
    let span = deep_canvas::document::duration(doc, &span)
        .unwrap_or(0)
        .max(0);
    let rate = doc
        .pointer("/transport/frame_rate")
        .cloned()
        .unwrap_or(json!([60, 1]));
    let run = Run::new(None)
        .expect("the unplanted runner")
        .planting(planted);
    let mut scene = source::sourced(doc, read).into_owned();
    for (id, world) in &worlds {
        scene["worlds"][id] = breakable::inlined(world, read).into_owned();
    }
    let mut items = doc["items"].as_object().cloned().unwrap_or_default();
    let mut keyed = Map::new();
    for (id, _) in &worlds {
        let refuse = |what: Value| json!({"code": "physics_refused", "world": id, "what": what});
        let w = bound::expand(Some(&scene), &scene["worlds"][id])
            .and_then(|d| check(&d, &RAPIER3D, &TABLE))
            .map_err(|e| refuse(json!(e.iter().map(|r| &r.what).collect::<Vec<_>>())))?;
        let step = step_flicks(&w);
        shown.frame = deep_canvas_physics::bake::frame_rate(&rate).map_or(step, |(_, f)| f);
        let (_, mut poses) = written::kept(&w, &scene);
        poses.extend((w.breakables.iter()).flat_map(|(bid, b)| {
            let pool = (b.max_active as usize).min(b.fracture.pieces.len());
            (0..=pool).map(move |k| breakable::slot_name(bid, k))
        }));
        let call = json!({"call": "bake", "scene": &scene, "world": id,
            "steps": (span + step - 1) / step, "frame_rate": rate, "poses": poses});
        let (reply, posed) = run.answer_posed(&call).unwrap_or_default();
        if reply["ok"] != json!(true) {
            return Err(refuse(reply));
        }
        let frames: Vec<i64> = (0..)
            .map(|f: i64| f * shown.frame)
            .take_while(|f| *f <= span)
            .collect();
        if drawn {
            let none = Planted::default();
            channels::output_channels(id, &w, &reply, &posed, &frames, false, none, &mut keyed)
                .map_err(refuse)?;
        }
        channels::breakables(id, &w, &reply, &posed, &frames, &mut items, &mut keyed);
    }
    let mut out = doc.clone();
    let mut channels = out["channels"].as_object().cloned().unwrap_or_default();
    for (name, channel) in keyed {
        let item = channel["target"]
            .as_str()
            .and_then(|p| p.strip_prefix("items/"))
            .and_then(|p| p.strip_suffix("/visible"));
        let Some(item) = item.map(str::to_string) else {
            channels.insert(name, channel);
            continue;
        };
        let seen: Vec<bool> = (0..channel["keys"].as_object().map_or(0, Map::len))
            .map(|f| channel["keys"][format!("f{f}")]["value"] == json!(true))
            .collect();
        let at = (t.div_euclid(shown.frame) as usize).min(seen.len().saturating_sub(1));
        if let Some(drawn_item) = items.get_mut(&item) {
            drawn_item["visible"] = json!(drawn || seen.get(at).copied().unwrap_or(true));
        }
        shown.items.insert(item, seen);
    }
    out["items"] = Value::Object(items);
    out["channels"] = Value::Object(channels);
    Ok((out, shown))
}

pub(super) fn hide(plan: &Plan, clip: &mut ClipOut, shown: &Shown) {
    let flicks = FLICKS_PER_SECOND as f64;
    for (i, n) in plan.nodes.iter().enumerate() {
        let Some(seen) = shown.items.get(&n.item) else {
            continue;
        };
        let hidden: Vec<bool> = (clip.times.iter())
            .map(|t| {
                let at = ((clip.ask.from + t) * flicks).round() as i64;
                let f = (at.div_euclid(shown.frame) as usize).min(seen.len().saturating_sub(1));
                !seen.get(f).copied().unwrap_or(true)
            })
            .collect();
        if !hidden.contains(&true) || !n.rows.is_empty() {
            continue;
        }
        let at = match clip.channels.iter().position(|c| c.node == i) {
            Some(at) => at,
            None => {
                clip.channels.push(Channel {
                    node: i,
                    worlds: vec![n.world; clip.times.len()],
                    paths: [true; 3],
                });
                clip.channels.len() - 1
            }
        };
        for (w, gone) in clip.channels[at].worlds.iter_mut().zip(&hidden) {
            if *gone {
                for row in w.iter_mut() {
                    row[..3].fill(0.0);
                }
            }
        }
    }
}
