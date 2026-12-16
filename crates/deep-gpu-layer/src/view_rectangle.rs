use std::sync::Arc;

use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::Scene;
use deep_gpu::device::Device;
use deep_scene3d_render::rect::{self, Rect};
use deep_scene3d_render::Renderer;
use serde_json::{json, Value};

use crate::session3::{lock, Drawn, On};
use crate::view3d_reply::{png, write_final, write_named};
use crate::{refused, view3d_args, App};

pub const PLANTED: [&str; 3] = [
    "bloom_clamps_to_target",
    "ao_scales_by_target",
    "clears_whole_target",
];

pub struct Rectangle {
    rect: Rect,
    seed: u32,
    from: u64,
    drawn: Option<[Targets; 3]>,
}

struct Targets {
    color: Vec<u8>,
    linear: Vec<u8>,
    ids: Vec<u8>,
    normal: Vec<u8>,
    depth: Vec<u8>,
    velocity: Vec<u8>,
}

pub fn call(app: &mut App, out: &str, call: &Value) -> Value {
    match run(app, out, call) {
        Ok(v) | Err(v) => v,
    }
}

fn run(app: &mut App, out: &str, call: &Value) -> Result<Value, Value> {
    let bad = |what: &str| refused("bad_input", what);
    let pair = |key: &str| {
        serde_json::from_value::<[u32; 2]>(call[key].clone())
            .map_err(|_| bad(&format!("{key} is [x, y] in whole px")))
    };
    let (size, target, at) = (pair("size")?, pair("target")?, pair("at")?);
    let seed = (call["seed"].as_u64())
        .and_then(|s| u32::try_from(s).ok())
        .ok_or_else(|| bad("seed is a whole number below 2^32"))?;
    let from = (call["from"].as_u64()).ok_or_else(|| bad("from is a whole number"))?;
    let inside = (0..2).all(|i| u64::from(at[i]) + u64::from(size[i]) <= u64::from(target[i]));
    if size.contains(&0) || !inside {
        return Err(bad("the rectangle at + size lies inside the target"));
    }
    let view = json!({
        "call": "view3d", "doc": call["doc"], "look": call["look"], "size": size, "fps": call["fps"],
        "from": from, "frames": 1, "capture": [from], "targets": ["final", "linear", "ids", "velocity"],
    });
    app.relation_reads.insert("geometry_normal");
    app.rectangle = Some(Rectangle {
        rect: Rect { target, at },
        seed,
        from,
        drawn: None,
    });
    let reply = view3d_args::call(app, out, &view);
    app.relation_reads.clear();
    let asked = app.rectangle.take();
    if reply.get("code").is_some() {
        return Err(reply);
    }
    let Some([alone, seeded, rectangle]) = asked.and_then(|a| a.drawn) else {
        return Err(refused("render_failed", "the frame drew no rectangle"));
    };
    Ok(json!({
        "alone": files(out, &alone, size)?,
        "seeded": files(out, &seeded, target)?,
        "rectangle": files(out, &rectangle, target)?,
    }))
}

fn files(out: &str, t: &Targets, size: [u32; 2]) -> Result<Value, Value> {
    Ok(json!({
        "final": write_final(out, &t.color, size)?,
        "linear": write_named(out, &t.linear, "f32")?,
        "ids": write_named(out, &png(&t.ids, size)?, "png")?,
        "normal": write_named(out, &t.normal, "f32")?,
        "depth": write_named(out, &t.depth, "f32")?,
        "velocity": write_named(out, &t.velocity, "f32")?,
    }))
}

fn three_lanes(rgba: Vec<u8>) -> Vec<u8> {
    rgba.as_chunks::<16>()
        .0
        .iter()
        .flat_map(|p| p[..12].to_vec())
        .collect()
}

fn read(r: &Renderer, device: &Device, color: Vec<u8>) -> Option<Targets> {
    let (linear, ids) = r.read_targets(device)?;
    Some(Targets {
        color,
        linear,
        ids,
        normal: three_lanes(r.read_geometry_normal(device)?),
        depth: r.read_depth(device)?,
        velocity: r.read_velocity(device)?,
    })
}

pub(crate) fn drawn(
    app: &mut App,
    frame: &Drawn,
    (scene, look): (Arc<Scene>, Look3),
    n: u64,
) -> Result<(), Value> {
    let Some(r) = app
        .rectangle
        .as_ref()
        .filter(|r| r.from == n && r.drawn.is_none())
    else {
        return Ok(());
    };
    let (rect, seed) = (r.rect, r.seed);
    let failed = |what: &str| refused("render_failed", what);
    let color = frame
        .bytes
        .clone()
        .ok_or_else(|| failed("the frame read no pixels"))?;
    let drew = On::of(app)
        .worker
        .run(move |state| -> Result<[Targets; 3], String> {
            let s = state.scene3d.as_mut().ok_or("no session")?;
            let device = s.view.device().clone();
            let mut shared = lock(&s.shared);
            let alone = (shared.renderer.as_ref())
                .and_then(|r| read(r, &device, color))
                .ok_or("the view alone read no targets")?;
            let slot = rect::slot(&device, rect.target);
            let mut seeded = None;
            rect::draw(
                &mut shared,
                &device,
                (&scene, &look),
                &slot,
                rect,
                seed,
                |r| {
                    seeded = rect::read_slot(&device, &slot).and_then(|c| read(r, &device, c));
                },
            )
            .ok_or("no renderer")?;
            let r = shared.renderer.as_mut().ok_or("no renderer")?;
            let drawn = rect::read_slot(&device, &slot).and_then(|c| read(r, &device, c));
            r.draw_into(None);
            let seeded = seeded.ok_or("the seeded targets read nothing")?;
            Ok([alone, seeded, drawn.ok_or("the rectangle read nothing")?])
        });
    let drew = drew.map_err(|e| failed(&e))?;
    if let Some(r) = app.rectangle.as_mut() {
        r.drawn = Some(drew);
    }
    Ok(())
}
