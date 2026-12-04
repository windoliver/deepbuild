use std::collections::BTreeMap;

use deep_canvas_scene3d::look::Look3;
use serde_json::{json, Value};

use crate::view3d_args::{self, Prepared, Shown, Sub};
use crate::{refused, view3d, App, Planted};

pub fn call(app: &mut App, out: &str, call: &Value) -> Value {
    match run(app, out, call) {
        Ok(v) | Err(v) => v,
    }
}

fn run(app: &mut App, out: &str, call: &Value) -> Result<Value, Value> {
    run_view(app, out, call, &mut None)
}

fn run_view(app: &mut App, out: &str, call: &Value, sub: &mut Option<Sub>) -> Result<Value, Value> {
    let started = std::time::Instant::now();
    let mut args = view3d_args::parse(call, app.planted)?;
    let mut named = crate::regions::looks_of(call, Some(&args.theme))?;
    let reduced_motion = args.reduced_motion;
    args.look.reduced_motion = reduced_motion;
    for n in named.values_mut() {
        n.look.reduced_motion = reduced_motion;
    }
    let mut timeline = crate::regions::Timeline::of(&args.doc, |n| named.get(n).map(|x| &x.json))?;
    let by_progress = app.planted == Some(Planted::MosaicRevealByProgress);
    let op_passes = crate::op_transition::passes(call, &args.doc, timeline.as_mut(), by_progress)?;
    let finishes = {
        let manifests = crate::op_transition::manifests(call)?;
        let of = |json: &Value, look: &Look3| {
            let roles = look
                .roles
                .iter()
                .map(|(k, c)| (k.clone(), c.map(|v| f64::from(v) / 255.0)))
                .collect();
            crate::look_ops::of(json, &manifests, &roles)
        };
        let mut f = BTreeMap::from([(None, of(&args.look_json, &args.look)?)]);
        for (name, n) in &named {
            f.insert(Some(name.clone()), of(&n.json, &n.look)?);
        }
        f
    };
    let text_floor = std::iter::once((None, view3d_args::text_floor(&args.look_json)))
        .chain(
            named
                .iter()
                .map(|(name, n)| (Some(name.clone()), view3d_args::text_floor(&n.json))),
        )
        .collect();
    let packs = view3d_args::install(&args.packs)?;
    let broken = deep_canvas_effects::module::binding_refusals(&args.doc);
    if !broken.is_empty() {
        return Err(json!({"code": "refused", "issues": broken}));
    }
    let broken = deep_canvas_scene3d::inset::refusals(&args.doc);
    if !broken.is_empty() {
        return Err(json!({"code": "refused", "issues": broken}));
    }
    let shown = match sub {
        None => run_all(app, out, call, &args.doc, args.size, &args.look)?,
        Some(_) => Vec::new(),
    };
    let broken = deep_canvas_effects::effect::issues(&args.doc);
    if !broken.is_empty() {
        return Err(json!({"code": "refused", "issues": broken}));
    }
    deep_canvas_effects::effect::lower(&mut args.doc);
    crate::physics::bake(&mut args.doc, &call["tracks"], &args.assets)?;
    let operators = crate::particles::refuse(app, call, &mut args.doc)?;
    crate::trails::refuse(&args.doc)?;
    let determinism = args.history.determinism.clone();
    let fps = args.fps;
    let prepared = Prepared {
        args,
        started,
        named,
        timeline,
        op_passes,
        finishes,
        text_floor,
        packs,
        operators,
        shown,
    };
    let played = view3d::play(app, out, prepared, sub).map_err(Value::from)?;
    let mut reply = played.reply();
    if let Some(at_times) = &determinism {
        let planted = app.planted == Some(Planted::DeterminismHashesLiveView);
        reply["determinism"] = determinism_of(
            app,
            out,
            call,
            at_times,
            fps,
            (planted, &played.hashes, played.azimuth),
        )?;
    }
    Ok(reply)
}

const MAIN_ONLY: [&str; 14] = [
    "window",
    "clicks",
    "capture",
    "targets",
    "timings",
    "cold",
    "latency",
    "determinism",
    "viewer",
    "overlays",
    "light_cut",
    "evaluate",
    "sway",
    "strokes",
];

fn run_all(
    app: &mut App,
    out: &str,
    call: &Value,
    doc: &Value,
    size: [u32; 2],
    look: &Look3,
) -> Result<Vec<Shown>, Value> {
    use deep_canvas_scene3d::views;
    let placed = views::placed(doc, size, Some(look)).map_err(|r| refused(r.code, r.path))?;
    let mut shown = Vec::new();
    for p in placed {
        let path = std::env::temp_dir().join(format!(
            "deep-gpu-view-{}-{}.json",
            std::process::id(),
            p.id
        ));
        std::fs::write(&path, views::document(doc, &p).to_string())
            .map_err(|e| refused("not_written", format!("{}: {e}", p.id)))?;
        let mut c = call.clone();
        if let Some(o) = c.as_object_mut() {
            for k in MAIN_ONLY {
                o.remove(k);
            }
            o.insert("doc".into(), json!(path));
            o.insert("size".into(), json!([p.rect[2], p.rect[3]]));
        }
        let dir =
            std::env::temp_dir().join(format!("deep-gpu-view-{}-{}", std::process::id(), p.id));
        std::fs::create_dir_all(&dir)
            .map_err(|e| refused("not_written", format!("{}: {e}", p.id)))?;
        let held = Shown {
            placed: p,
            dir: dir.clone(),
        };
        let mut sub = Some(Sub {
            dir,
            count: 0,
            main: doc.clone(),
        });
        let ran = run_view(app, out, &c, &mut sub);
        let _ = std::fs::remove_file(&path);
        ran?;
        shown.push(held);
    }
    Ok(shown)
}

fn determinism_of(
    app: &mut App,
    out: &str,
    call: &Value,
    at_times: &[i64],
    fps: u64,
    (planted, shown, azimuth): (bool, &BTreeMap<u64, String>, f64),
) -> Result<Value, Value> {
    let flicks = view3d::FLICKS_PER_SECOND as i128;
    let mut rows = Vec::new();
    let mut pass = true;
    for &t in at_times {
        let n = (i128::from(t) * i128::from(fps) / flicks) as u64;
        let side = |fields: Value| -> Value {
            let mut c = call.clone();
            if let (Some(o), Some(f)) = (c.as_object_mut(), fields.as_object()) {
                for k in [
                    "determinism",
                    "stalls",
                    "scrubs",
                    "capture",
                    "targets",
                    "timings",
                    "seeks",
                    "viewer",
                    "surface",
                    "class",
                    "from",
                    "frames",
                ] {
                    o.remove(k);
                }
                o.insert("hash128".into(), json!(true));
                o.extend(f.clone());
            }
            c
        };
        let seek = json!({"from": n + fps, "frames": 2, "seeks": [{"after": n + fps, "to": n}]});
        let mut hash_of = |c: Value| -> Result<String, Value> {
            let reply = run(app, out, &c)?;
            reply["frames"]
                .as_array()
                .and_then(|f| f.iter().rev().find(|f| f["frame"] == n))
                .and_then(|f| f["pixel_hash128"].as_str())
                .map(str::to_string)
                .ok_or_else(|| refused("render_failed", format!("determinism: no frame {n} drawn")))
        };
        let (play, seek) = if planted {
            let mut live = seek;
            live["viewer"] = json!([{"frame": 0, "camera": {"azimuth": azimuth}}]);
            let play = shown.get(&n).cloned();
            (
                play.ok_or_else(|| refused("render_failed", "determinism: frame not shown"))?,
                hash_of(side(live))?,
            )
        } else {
            let mut sought = seek;
            sought["class"] = json!("export");
            sought["draw_only"] = json!(n);
            let played = json!({"class": "export", "from": 0, "frames": n + 1, "draw_only": n});
            (hash_of(side(played))?, hash_of(side(sought))?)
        };
        pass &= play == seek;
        rows.push(json!({"t": t, "play": {"pixel_hash": play}, "seek": {"pixel_hash": seek}}));
    }
    Ok(json!({"result": if pass { "PASS" } else { "FAIL" }, "frames": rows}))
}
