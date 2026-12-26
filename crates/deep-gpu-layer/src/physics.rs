//! #1921: a scene's physics worlds in `view3d`. Each world the document lists is baked by the
//! physics module behind the backend interface over the transport's span, in its scene, and each
//! `<body>#*` output's columns go into the document's `arrays`; every frame writes them into its
//! instancers at the frame's time (deep-canvas-physics: written.rs), so hundreds of bodies draw as
//! one instanced draw per prototype and material and a frame uploads only the rows that moved.
//! #524: an output to an item path writes the channels deep_show writes for it (deep-physics-
//! rapier: channels.rs), and a skin's array draws its soft body (deep-canvas-physics: skin.rs).
//! #251: the call's `tracks` give each world, by ID, the input track its bake applies.

use deep_canvas_physics::caps::RAPIER3D;
use deep_canvas_physics::check::check;
use deep_canvas_physics::doc::World;
use deep_canvas_physics::occurrence::{step_flicks, timed};
use deep_canvas_physics::roles::TABLE;
use deep_canvas_physics::written;
use deep_physics_rapier::runner::Run;
use serde_json::{json, Map, Value};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

type Baked = (Map<String, Value>, BTreeMap<String, World>);

/// Bakes each world `doc` lists, with its track from `tracks` (#251), into the arrays its
/// `<body>#*` outputs and skins write and the channels its outputs to item paths write; a world
/// the physics module refuses refuses the call. `assets` are the call's files by hash, which a
/// soft volume built from a mesh asset is read from (#2457).
pub(crate) fn bake(
    doc: &mut Value,
    tracks: &Value,
    assets: &mut BTreeMap<String, PathBuf>,
    evidence: Option<&Path>,
) -> Result<Baked, Value> {
    let Some(worlds) = doc.get("worlds").and_then(Value::as_object).cloned() else {
        return Ok(Default::default());
    };
    let span = doc.pointer("/transport/span").cloned().unwrap_or(json!(0));
    let span = deep_canvas::document::duration(doc, &span)
        .unwrap_or(0)
        .max(0);
    let rate = doc
        .pointer("/transport/frame_rate")
        .cloned()
        .unwrap_or(json!([60, 1]));
    let run = Run::new(None).expect("the unplanted runner");
    let (mut arrays, mut channels, mut drawn) = (Map::new(), Map::new(), Map::new());
    let mut baked = BTreeMap::new();
    // #449: each world's occurrence list, as the column view reads it, for particles' bursts.
    let mut lists = Map::new();
    let read = |sha: &str| match assets.get(sha) {
        Some(path) => std::fs::read(path).ok(),
        None => deep_physics_rapier::source::stored(evidence?, sha),
    };
    let mut scene = deep_physics_rapier::source::sourced(doc, &read).into_owned();
    for (id, world) in &worlds {
        scene["worlds"][id] = deep_physics_rapier::breakable::inlined(world, &read).into_owned();
    }
    for id in worlds.keys() {
        let w = deep_physics_rapier::bound::expand(Some(&scene), &scene["worlds"][id])
            .and_then(|d| check(&d, &RAPIER3D, &TABLE))
            .map_err(|e| {
                let issues: Vec<Value> = e.iter().map(|r| json!({"code": r.code, "path": r.path, "what": r.what})).collect();
                json!({"code": "physics_refused", "reason": format!("worlds/{id}"), "issues": issues})
            })?;
        let step = step_flicks(&w);
        let mut call = json!({"call": "bake", "scene": &scene, "world": id, "steps": (span + step - 1) / step, "frame_rate": rate});
        if let Some(track) = tracks.get(id) {
            call["track"] = track.clone();
        }
        let (soft, mut posed) = written::kept(&w, doc);
        for (bid, b) in &w.breakables {
            let pool = (b.max_active as usize).min(b.fracture.pieces.len());
            posed.extend((0..=pool).map(|k| deep_physics_rapier::breakable::slot_name(bid, k)));
        }
        (call["read"], call["poses"]) = (json!(soft), json!(posed));
        let (reply, poses) = run.answer_posed(&call).unwrap_or_default();
        if reply["ok"] != json!(true) {
            return Err(
                json!({"code": "physics_refused", "reason": format!("worlds/{id}"), "bake": reply}),
            );
        }
        arrays.extend(written::arrays(id, &w, doc, &reply, &poses));
        arrays.extend(deep_physics_rapier::ragdoll::arrays(
            &scene, id, step, &reply,
        ));
        // #524: an output to an item path draws as the channels deep_show writes for it.
        let frame = deep_canvas_physics::bake::frame_rate(&rate).map_or(step, |(_, f)| f);
        let frames: Vec<i64> = (0..)
            .map(|f: i64| f * frame)
            .take_while(|t| *t <= span)
            .collect();
        deep_physics_rapier::channels::output_channels(
            id,
            &w,
            &reply,
            &poses,
            &frames,
            false,
            Default::default(),
            &mut channels,
        )
        .map_err(
            |e| json!({"code": "physics_refused", "reason": format!("worlds/{id}"), "what": e}),
        )?;
        arrays.extend(deep_canvas_physics::skin::arrays(
            id,
            &w,
            &reply["particles"],
        ));
        let mut items = doc["items"].as_object().cloned().unwrap_or_default();
        let shown = deep_physics_rapier::channels::breakables(
            id,
            &w,
            &reply,
            &poses,
            &frames,
            &mut items,
            &mut channels,
        );
        for sha in w
            .breakables
            .values()
            .filter_map(|b| b.fracture.source.as_ref())
        {
            if let (Some(root), false) = (evidence, assets.contains_key(sha)) {
                assets.insert(sha.clone(), root.join(&sha[..2]).join(&sha[2..]));
            }
        }
        if !shown.is_empty() {
            doc["items"] = Value::Object(items);
            drawn.extend(shown);
        }
        let rows = reply["occurrences"].as_array().cloned().unwrap_or_default();
        lists.insert(format!("{id}.occurrences"), json!(timed(&rows, &w)));
        baked.insert(id.clone(), w);
    }
    if let Some(doc) = doc.as_object_mut() {
        for (key, add) in [
            ("arrays", arrays),
            ("occurrences", lists),
            ("channels", channels),
        ] {
            if let Some(all) = doc.entry(key).or_insert_with(|| json!({})).as_object_mut() {
                all.extend(add);
            }
        }
    }
    Ok((drawn, baked))
}

pub(crate) fn report(drawn: &Map<String, Value>, t: i64, frame: &mut Map<String, Value>) {
    let mut out = Map::new();
    for (name, d) in drawn {
        let k = t / d["step"].as_i64().unwrap_or(1).max(1);
        let pieces = d["states"].get(k as usize).and_then(Value::as_bool) == Some(true);
        let draws = if pieces {
            d["pieces"].clone()
        } else {
            json!(1)
        };
        out.insert(
            name.clone(),
            json!({"drawn": if pieces { "pieces" } else { "source" }, "draws": draws}),
        );
    }
    if !out.is_empty() {
        frame.insert("breakables".into(), Value::Object(out));
    }
}
