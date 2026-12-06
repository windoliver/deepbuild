//! The frame's light clusters, level-of-detail masks and shadow maps as its report lists them
//! (#2360: moved out of `run_view` whole).

use deep_canvas_scene3d::lod::Choice;

use super::*;
use crate::session3::Drawn;

/// Names in `frame` the light clusters, blend masks, cascades and local shadow maps a frame's call
/// asks for, as `run_view` does for each frame it draws.
#[allow(clippy::too_many_arguments)]
pub(super) fn light_reports(
    frame: &mut Map<String, Value>,
    app: &mut App,
    out: &str,
    args: &Args,
    drawn: &Drawn,
    choices: &[Choice],
    capture: bool,
    noop: bool,
) -> Result<(), Value> {
    if args.clusters && capture {
        let rows: Vec<Value> = session3::clusters(app)
            .into_iter()
            .map(|(cluster, lights)| {
                let lights: Vec<Value> = lights
                    .into_iter()
                    .map(|(light, weight)| json!({"light": light, "weight": weight}))
                    .collect();
                json!({"cluster": cluster, "lights": lights})
            })
            .collect();
        frame.insert("clusters".into(), json!(rows));
    }
    if args.atmosphere {
        let counts = &drawn.counts;
        let names = [
            "transmittance",
            "multiple_scattering",
            "sky_view",
            "aerial_perspective",
        ];
        let tables: Map<String, Value> = (counts.air.iter())
            .flat_map(|t| names.iter().zip(t))
            .map(|(name, (key, built))| {
                (
                    name.to_string(),
                    json!({"key": format!("{key:016x}"), "built": built}),
                )
            })
            .collect();
        let sun = (counts.air_sun.as_ref()).map(|(light, transmittance, illuminance)| {
            json!({"light": light, "transmittance": transmittance, "illuminance": illuminance})
        });
        frame.insert("atmosphere".into(), json!({"tables": tables, "sun": sun}));
    }
    if args.environment {
        let e = drawn.counts.environment.map(|(key, fast, built, hash)| {
            json!({"key": format!("{key:016x}"), "filter": if fast { "fast" } else { "ggx" },
                   "built": built, "pixel_hash": hash.map(|h| format!("{h:016x}"))})
        });
        frame.insert("environment".into(), json!(e));
    }
    if args.masks && capture && !noop {
        let mut rows = Vec::new();
        for c in choices.iter().filter(|c| c.bands.len() == 2) {
            let (Some(level), Some(&(_, key))) =
                (c.blend, drawn.picks.iter().find(|(id, _)| *id == c.item))
            else {
                continue;
            };
            for (pass, size, bytes) in session3::masks(app, key, level) {
                let file = write_named(out, &bytes, "u8")?;
                rows.push(json!({"item": c.item, "pass": pass, "size": size, "file": file}));
            }
        }
        frame.insert("masks".into(), json!(rows));
    }
    if args.cascades {
        // Each shadow map the key sun draws: its key, which holds the planes that cut its
        // casters, and its texel in m (#424).
        let maps: Vec<Value> = drawn
            .counts
            .shadow_maps
            .iter()
            .enumerate()
            .map(|(i, (key, texel, clip))| {
                let drawn = drawn.counts.cascades_drawn.contains(&(i as u32));
                json!({"key": format!("{key:016x}"), "texel_m": texel, "clip": clip, "drawn": drawn})
            })
            .collect();
        frame.insert(
            "cascades".into(),
            json!({"splits": drawn.counts.cascade_splits, "maps": maps}),
        );
    }
    if args.shadows {
        let counts = &drawn.counts;
        // Shadow tiles' texels as this frame read them, on a captured frame (#2034).
        let texels: BTreeMap<String, Vec<u8>> = match capture && !noop {
            true => session3::tile_texels(app).into_iter().collect(),
            false => BTreeMap::new(),
        };
        let mut passes = counts.cascades_drawn.len() as u32;
        let maps: Vec<Value> = counts
            .local_maps
            .iter()
            .map(|m| {
                passes += if m.drawn { m.faces } else { 0 };
                let kind = match m.faces {
                    1 => "spot",
                    5 => "area",
                    _ => "point",
                };
                let mut row = json!({"light": m.light, "kind": kind, "key": format!("{:016x}", m.key), "drawn": m.drawn});
                if m.size > 0 {
                    row["size"] = json!(m.size);
                    row["slots"] = json!(m.slots);
                    row["pixel_hash"] = json!(texels.get(&m.light).map(|t| hex(t)));
                }
                row
            })
            .collect();
        frame.insert("shadows".into(), json!({"passes": passes, "maps": maps}));
    }
    Ok(())
}

/// #1634: what the light policy's scoring took and what the fill lights hold, with the cost
/// model's estimate of the frame, in a scene that holds a fill light.
pub(super) fn fill_lights(frame: &mut Map<String, Value>, drawn: &Drawn) {
    let c = &drawn.counts;
    if c.lists_bytes > 0 {
        let lights = json!({"scoring_ms": c.scoring_ms, "lists_bytes": c.lists_bytes});
        frame.insert("lights".into(), lights);
        let [gpu_ms, scoring_ms, lists_bytes] = c.light_estimate;
        let estimate =
            json!({"gpu_ms": gpu_ms, "scoring_ms": scoring_ms, "lists_bytes": lists_bytes});
        frame.insert("estimate".into(), estimate);
    }
}

pub(super) fn ground_reports(
    frame: &mut Map<String, Value>,
    args: &Args,
    scene: &Scene,
    app: &App,
    drawn: &Drawn,
    tiles: Option<&crate::lod::Tiles>,
    choices: &[Choice],
) {
    if args.lod {
        frame.insert("lod".into(), crate::lod::rows(choices));
    }
    if let Some((item, at)) = &args.cover_points {
        frame.insert(
            "cover_points".into(),
            cover_points(scene, item, at, app.planted),
        );
    }
    if let (Some((item, at)), Some(tiles)) = (&args.ground_points, tiles) {
        let light = crate::lod::Light {
            scene,
            last_split: drawn.counts.cascade_splits.last().copied(),
            unbaked: app.planted == Some(Planted::TerrainNoHorizonBake),
            by_slope: app.planted == Some(Planted::TerrainOcclusionFromSlope),
        };
        frame.insert(
            "ground_points".into(),
            crate::lod::ground_points(item, at, tiles, choices, &light),
        );
    }
}

fn cover_points(scene: &Scene, item: &str, at: &[[f64; 2]], planted: Option<Planted>) -> Value {
    use deep_canvas_scene3d::cover::Plant;
    let plant = match planted {
        Some(Planted::CoverKeepsPlanarUv) => Plant::PlanarUv,
        Some(Planted::TriplanarByShadedNormal) => Plant::ShadedNormal,
        _ => Plant::None,
    };
    let cover = scene.covers.iter().find(|c| c.plate == item);
    let rows = at.iter().map(|&[x, z]| {
        let Some(c) = cover else { return Value::Null };
        let m = deep_canvas_scene3d::cut::inverse(&c.model);
        let local = |r: usize| m[r][0] * x + m[r][2] * z + m[r][3];
        let Some(r) = c.reading(local(0), local(2), plant) else {
            return Value::Null;
        };
        let entry = |e: &deep_canvas_scene3d::cover::EntryAt| {
            json!({"weight": e.weight, "triplanar": e.triplanar})
        };
        json!({
            "at": [x, z],
            "curvature": r.curvature,
            "entries": r.entries.iter().map(entry).collect::<Vec<_>>(),
            "base_color": r.shading.base,
            "roughness": r.shading.roughness,
        })
    });
    Value::Array(rows.collect())
}

pub(super) fn cull_report(
    frame: &mut Map<String, Value>,
    app: &mut App,
    out: &str,
) -> Result<(), Value> {
    let mut rows = Vec::new();
    for r in session3::kept(app) {
        let bytes: Vec<u8> = r.ids.iter().flat_map(|w| w.to_le_bytes()).collect();
        let kept = write_named(out, &bytes, "u32")?;
        rows.push(json!({
            "item": r.item, "view": r.view, "batch": r.batch,
            "count": r.ids.len(), "kept": kept,
        }));
    }
    frame.insert("cull".into(), json!(rows));
    let mut items = Vec::new();
    for (view, kept) in session3::kept_items(app) {
        let file = write_named(out, &serde_json::to_vec(&kept).unwrap_or_default(), "json")?;
        items.push(json!({"view": view, "count": kept.len(), "kept": file}));
    }
    frame.insert("kept_items".into(), json!(items));
    Ok(())
}

pub(super) fn volumes_report(
    app: &App,
    frame: &mut serde_json::Map<String, Value>,
    args: &Args,
    noop: bool,
) -> Result<(), Value> {
    if args.volumes {
        let key = session3::volumes_key(app).unwrap_or_default();
        let items: serde_json::Map<String, Value> =
            key.items.into_iter().map(|(k, v)| (k, json!(v))).collect();
        frame.insert(
            "volumes".into(),
            json!({"on": key.on, "fog": if key.fog.is_empty() { "none" } else { key.fog }, "march": key.march, "items": items}),
        );
    }
    if let Some(at) = &args.fog_points {
        let read = if noop {
            vec![[0.0, 0.0, 0.0, 1.0]; at.len()]
        } else {
            session3::fog_points(app, at.clone(), args.size)?
        };
        let points: Vec<Value> = at
            .iter()
            .zip(read)
            .map(|(p, r)| json!({"at": p, "transmittance": [r[3], r[3], r[3]], "in_scatter": [r[0], r[1], r[2]]}))
            .collect();
        frame.insert("fog_points".into(), Value::Array(points));
    }
    Ok(())
}
