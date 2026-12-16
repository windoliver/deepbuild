use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::rc::Rc;

use deep_canvas::film_audit::{flashes, luminance, Count, Flicker};
use deep_canvas_marks::look::{self, Look};
use deep_logic::piece::{check_in, setting_read, History, Piece};
use deep_logic::shell::run::Screens;
use deep_logic::world::{track_of, Entry, Given, Record, World};
use deep_logic::Planted;
use serde_json::{json, Map, Value};

use super::game_shell::Canvas;

const GRID: [usize; 2] = [32, 18];
const FRAME: [f64; 2] = [1280.0, 720.0];

type Stored<'a> = &'a dyn Fn(&str) -> Option<Vec<u8>>;

fn object(v: Option<&Value>) -> Map<String, Value> {
    v.and_then(Value::as_object).cloned().unwrap_or_default()
}

fn texts(v: Option<&Value>) -> Vec<String> {
    v.and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|x| x.as_str().map(str::to_string))
        .collect()
}

fn hex(c: [u8; 3]) -> String {
    format!("#{:02x}{:02x}{:02x}", c[0], c[1], c[2])
}

fn look_of(doc: &Value, stored: Stored) -> Look {
    let bundled: Vec<&str> = deep_text::FACES.iter().map(|f| f.file).collect();
    let def = look::shipped("clean").expect("the clean look ships");
    let mut out = look::resolve(&def, &bundled).expect("the clean look resolves");
    let own = doc
        .pointer("/look/asset")
        .and_then(Value::as_str)
        .map(|a| a.split('@').next().unwrap_or(a))
        .and_then(|id| doc.pointer(&format!("/assets/{id}/sha256")))
        .and_then(Value::as_str)
        .and_then(stored)
        .and_then(|b| serde_json::from_slice::<Value>(&b).ok());
    if let Some(def) = own {
        if let Ok(full) = look::resolve_in(&def, &bundled, look::Distance::WhereStatusShows) {
            return full;
        }
        if let Ok(light) = look::light_roles(&def, &bundled) {
            out.light = light;
            out.status = None;
            out.data_distance = def
                .get("data_distance")
                .and_then(Value::as_f64)
                .unwrap_or(look::DATA_DISTANCE);
        }
    }
    out
}

fn shells(doc: &Value) -> Vec<Map<String, Value>> {
    object(doc.get("items"))
        .values()
        .filter(|i| i.get("kind").and_then(Value::as_str) == Some("shell@1"))
        .map(|i| object(i.get("params")))
        .collect()
}

fn settings_written(doc: &Value) -> Vec<String> {
    let mut out = Vec::new();
    for shell in shells(doc) {
        for screen in object(shell.get("screens")).values() {
            for row in object(screen.get("controls")).values() {
                if let Some(set) = row.pointer("/does/set").and_then(Value::as_str) {
                    out.push(set.to_string());
                }
            }
        }
    }
    out
}

fn text_sizes(doc: &Value) -> Vec<f64> {
    let sizes: Vec<f64> = shells(doc)
        .iter()
        .filter_map(|s| s.get("settings")?.get("text_size")?.as_array().cloned())
        .flatten()
        .filter_map(|x| x.as_f64())
        .collect();
    if sizes.is_empty() {
        vec![100.0]
    } else {
        sizes
    }
}

fn controls(doc: &Value) -> Value {
    let rows: Map<String, Value> = object(doc.get("controls"))
        .into_iter()
        .filter(|(_, c)| c.get("kind").and_then(Value::as_str) == Some("actions"))
        .map(|(id, c)| {
            let actions: Map<String, Value> = object(c.get("actions"))
                .into_iter()
                .map(|(a, x)| (a, json!({"release": x.get("release").and_then(Value::as_bool).unwrap_or(false)})))
                .collect();
            let field = |k: &str| c.get(k).and_then(Value::as_str).unwrap_or("none").to_string();
            (id, json!({"bindings": field("bindings"), "toggle": field("toggle"), "actions": actions}))
        })
        .collect();
    Value::Object(rows)
}

fn camera(doc: &Value) -> Option<Map<String, Value>> {
    let id = doc.get("camera").and_then(Value::as_str)?;
    doc.pointer(&format!("/items/{id}/params"))
        .and_then(Value::as_object)
        .cloned()
}

fn vec3(v: Option<&Value>) -> [f64; 3] {
    let a = v.and_then(Value::as_array);
    [0, 1, 2].map(|k| {
        a.and_then(|a| a.get(k))
            .and_then(Value::as_f64)
            .unwrap_or(0.0)
    })
}

fn tall(item: &Value) -> f64 {
    let p = item.get("params");
    let n = |v: Option<&Value>| match v {
        Some(Value::Array(s)) => s.iter().filter_map(Value::as_f64).fold(0.0, f64::max),
        Some(v) => v.as_f64().unwrap_or(0.0),
        None => 0.0,
    };
    match item.get("kind").and_then(Value::as_str) {
        Some("rect@1") => p
            .and_then(|p| p.pointer("/box/3"))
            .and_then(Value::as_f64)
            .unwrap_or(0.0),
        Some("text@1") => p
            .and_then(|p| p.pointer("/box/h"))
            .and_then(Value::as_f64)
            .unwrap_or(0.0),
        _ => n(p.and_then(|p| p.get("size"))),
    }
}

fn projected(doc: &Value, item: &Value) -> (f64, Option<f64>) {
    let size = vec3(doc.get("size"));
    let (w, h) = (size[0].max(1.0), size[1].max(1.0));
    let tall = tall(item);
    let Some(cam) = camera(doc) else {
        return (tall / h * 1080.0, None);
    };
    if cam.get("projection").and_then(Value::as_str) != Some("perspective") {
        let view = cam.get("view_width").and_then(Value::as_f64).unwrap_or(w);
        return (tall * (w / view) / h * 1080.0, None);
    }
    let eye = vec3(cam.get("position"));
    let at = vec3(item.pointer("/at/pos"));
    let d = ((eye[0] - at[0]).powi(2) + (eye[1] - at[1]).powi(2) + (eye[2] - at[2]).powi(2)).sqrt();
    let wide = cam
        .get("fov")
        .and_then(Value::as_f64)
        .unwrap_or(60.0)
        .to_radians();
    let (along, across) = if w >= h { (w, h) } else { (h, w) };
    let vfov = if w >= h {
        2.0 * ((wide / 2.0).tan() * across / along).atan()
    } else {
        wide
    };
    (tall / (2.0 * d * (vfov / 2.0).tan()) * 1080.0, Some(d))
}

fn classes(doc: &Value, asked: &[Value]) -> Vec<Value> {
    let items = object(doc.get("items"));
    let collections = object(doc.get("collections"));
    asked
        .iter()
        .map(|c| {
            let of = c.get("items").and_then(Value::as_str).unwrap_or("");
            let ids: Vec<String> = match collections.get(of) {
                Some(col) => texts(col.get("members")),
                None => items
                    .iter()
                    .filter(|(_, i)| i.get("kind").and_then(Value::as_str) == Some(of))
                    .map(|(id, _)| id.clone())
                    .collect(),
            };
            let sized: Vec<Value> = ids
                .iter()
                .filter_map(|id| items.get(id).map(|i| (id, projected(doc, i))))
                .map(|(id, (px, d))| json!({"id": id, "px": px, "distance": d}))
                .collect();
            json!({"name": c.get("name").cloned().unwrap_or(Value::Null), "items": sized})
        })
        .collect()
}

fn fits(doc: &Value, look: &Look, hud: &[String]) -> Vec<Value> {
    let items = object(doc.get("items"));
    let mut shaper = deep_text::Shaper::new();
    let mut out = Vec::new();
    for id in hud {
        let Some(params) = items
            .get(id)
            .and_then(|i| i.get("params"))
            .and_then(Value::as_object)
        else {
            out.push(json!({"item": id, "size": null, "fits": false, "why": "no such item"}));
            continue;
        };
        let base = params.get("size").and_then(Value::as_f64).unwrap_or(16.0);
        for pct in text_sizes(doc) {
            let mut scaled = params.clone();
            scaled.insert("size".into(), json!(base * pct / 100.0));
            let spec = deep_canvas_marks::scene::text_spec_in(id, &scaled, None, &look.light_type);
            let row = match spec
                .as_ref()
                .ok()
                .and_then(|s| s.shaper_spec().map(|sh| (s, sh)))
            {
                None => {
                    json!({"item": id, "size": pct, "fits": false, "why": "its font isn't one the shaper bundles"})
                }
                Some((s, sh)) => {
                    let fit = shaper.fit(&sh, None);
                    let line = (1.3 * s.size).round();
                    let high = params
                        .get("box")
                        .and_then(|b| b.get("h"))
                        .and_then(Value::as_f64);
                    let tall = fit.lines as f64 * line;
                    let ok = fit.fits && high.is_none_or(|h| tall <= h + 0.01);
                    json!({"item": id, "size": pct, "fits": ok, "width": fit.width, "box_w": s.width,
                           "height": tall, "box_h": high, "lines": fit.lines})
                }
            };
            out.push(row);
        }
    }
    out
}

fn world(piece: &Rc<Piece>, entries: &[Entry], steps: i64) -> Result<(World, Record), Value> {
    let mut rec = Record::default();
    let mut world = World::new(
        piece.clone(),
        track_of(entries),
        false,
        Planted::default(),
        &mut rec,
        None,
    )?;
    world.run(steps, &mut rec, &mut |_, _| {});
    Ok((world, rec))
}

fn captions(doc: &Value, piece: &Piece, rec: &Record, meaningful: &[String]) -> Vec<Value> {
    let spawns = object(doc.get("spawns"));
    let mut out = Vec::new();
    for (item, rows) in rec.occurrences(piece) {
        let list = format!("{item}.occurrences");
        for row in rows.as_array().into_iter().flatten() {
            let kind = row.get("kind").and_then(Value::as_str).unwrap_or("");
            if !meaningful.iter().any(|m| m == kind) {
                continue;
            }
            let step = row.get("step").cloned().unwrap_or(Value::Null);
            for (id, s) in spawns.iter().filter(|(_, s)| {
                s.pointer("/on/list").and_then(Value::as_str) == Some(list.as_str())
                    && texts(s.pointer("/on/kinds")).iter().any(|k| k == kind)
                    && s.get("play").is_some()
            }) {
                let caption = s.get("caption");
                out.push(json!({"kind": kind, "step": step, "spawn": id,
                    "text": caption.and_then(|c| c.get("text")).cloned().unwrap_or(Value::Null),
                    "shown": caption.and_then(|c| c.get("dur")).and_then(Value::as_f64).unwrap_or(0.0)}));
            }
        }
    }
    out
}

struct Flip {
    item: String,
    owner: usize,
    array: String,
    slot: usize,
    map: Map<String, Value>,
}

fn flips(doc: &Value, piece: &Piece) -> Vec<Flip> {
    let mut out = Vec::new();
    for (id, item) in object(doc.get("items")) {
        let Some(flip) = item.pointer("/params/flip").and_then(Value::as_object) else {
            continue;
        };
        let Some(path) = flip.get("array").and_then(Value::as_str) else {
            continue;
        };
        let (owner, rest) = path.split_once('.').unwrap_or((path, ""));
        let (array, slot) = match rest.split_once('[') {
            Some((a, k)) => (a, k.trim_end_matches(']').parse().unwrap_or(0)),
            None => (rest, 0),
        };
        let Some(owner) = piece.items.iter().position(|i| i.id == owner) else {
            continue;
        };
        out.push(Flip {
            item: id,
            owner,
            array: array.into(),
            slot,
            map: object(flip.get("map")),
        });
    }
    out
}

fn flashes_under_reduced(
    doc: &Value,
    look: &Look,
    piece: &Rc<Piece>,
    entries: &[Entry],
    steps: i64,
) -> Result<Vec<Value>, Value> {
    let flips = flips(doc, piece);
    if flips.is_empty() {
        return Ok(Vec::new());
    }
    let mut rects: Vec<(String, String, [f64; 4], bool)> = object(doc.get("items"))
        .into_iter()
        .filter(|(_, i)| i.get("kind").and_then(Value::as_str) == Some("rect@1"))
        .filter_map(|(id, i)| {
            let b = i.pointer("/params/box").and_then(Value::as_array)?;
            let v = |k: usize| b.get(k).and_then(Value::as_f64).unwrap_or(0.0);
            let role = i
                .pointer("/params/paint/fill/role")
                .and_then(Value::as_str)
                .unwrap_or("ground")
                .to_string();
            let order = i
                .get("order")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let shown = i.get("visible").and_then(Value::as_bool) != Some(false);
            Some((
                format!("{order}\u{0}{id}"),
                role,
                [v(0), v(1), v(2), v(3)],
                shown,
            ))
        })
        .collect();
    rects.sort_by(|a, b| a.0.cmp(&b.0));
    let size = vec3(doc.get("size"));
    let ground = look.light.get("ground").copied().unwrap_or([255; 3]);
    let lum = |c: [u8; 3]| luminance(c[0], c[1], c[2]);
    let mut reduced = vec![Entry {
        t: 0,
        seq: 0,
        control: setting_read("reduced_motion"),
        value: Given::Number(1.0),
        writer: "shell".into(),
        player: 1,
        as_of: None,
        arrived: 0,
    }];
    reduced.extend(entries.iter().filter(|e| e.writer != "shell").cloned());
    let mut rec = Record::default();
    let mut world = World::new(
        piece.clone(),
        track_of(&reduced),
        false,
        Planted::default(),
        &mut rec,
        None,
    )?;
    let step = piece.items.first().map_or(1, |i| i.step.max(1));
    let mut frames: Vec<Vec<f32>> = Vec::new();
    let mut picked: Vec<Vec<Option<String>>> = Vec::new();
    for k in 0..steps.max(1) {
        world.run_through(k * step, &mut rec);
        let now: Vec<Option<String>> = flips
            .iter()
            .map(|f| {
                let v = world.array(f.owner, &f.array)?.get(f.slot)?.as_f64()?;
                f.map
                    .get(&format!("{}", v as i64))
                    .and_then(Value::as_str)
                    .map(str::to_string)
            })
            .collect();
        let mut px = vec![lum(ground); GRID[0] * GRID[1]];
        for (key, role, b, shown) in &rects {
            let id = key.split('\u{0}').nth(1).unwrap_or("");
            let flipped = flips
                .iter()
                .any(|f| f.map.values().any(|m| m.as_str() == Some(id)));
            let on = if flipped {
                now.iter().any(|n| n.as_deref() == Some(id))
            } else {
                *shown
            };
            if !on {
                continue;
            }
            let c = look.light.get(role.as_str()).copied().unwrap_or(ground);
            for gy in 0..GRID[1] {
                for gx in 0..GRID[0] {
                    let x = (gx as f64 + 0.5) / GRID[0] as f64 * size[0];
                    let y = (gy as f64 + 0.5) / GRID[1] as f64 * size[1];
                    if x >= b[0] && x < b[0] + b[2] && y >= b[1] && y < b[1] + b[3] {
                        px[gy * GRID[0] + gx] = lum(c);
                    }
                }
            }
        }
        frames.push(px);
        picked.push(now);
    }
    let rate = (deep_canvas::grammar::FLICKS_PER_SECOND / step).max(1) as usize;
    let found = flashes(
        &frames,
        rate,
        &Flicker::from_input(&json!({})),
        Count::Pairs,
    );
    Ok(found
        .iter()
        .map(|f| {
            let k = f.frame;
            let items: Vec<&str> = flips
                .iter()
                .enumerate()
                .filter(|(n, _)| k > 0 && picked[k][*n] != picked[k - 1][*n])
                .map(|(_, fl)| fl.item.as_str())
                .collect();
            json!({"items": items, "step": k, "first": f.first, "window": f.window, "flashes": f.flashes})
        })
        .collect())
}

fn posed(doc: &Value, shaken: bool) -> Result<deep_canvas_motion::program::Program, Value> {
    let cam = doc.get("camera").and_then(Value::as_str).unwrap_or("");
    let mut items = Map::new();
    if let Some(c) = doc.pointer(&format!("/items/{cam}")) {
        items.insert(cam.into(), c.clone());
    }
    let shots: Map<String, Value> = object(doc.get("shots"))
        .into_iter()
        .map(|(id, mut s)| {
            s["move"] = json!("hold");
            if !shaken {
                if let Some(o) = s.as_object_mut() {
                    o.remove("shake");
                }
            }
            (id, s)
        })
        .collect();
    let mut d = figure(doc, "the camera's shots", items);
    d["transport"] = doc.get("transport").cloned().unwrap_or(Value::Null);
    d["shots"] = Value::Object(shots);
    let d = super::game_shell::stamped(&d)?;
    let map = d.as_object().cloned().unwrap_or_default();
    deep_canvas_motion::program::Program::compile(&map)
        .map_err(|r| json!({"ok": false, "code": r.code, "what": format!("the camera's shots don't compile: {}", r.path)}))
}

fn shakes_under_reduced(doc: &Value, steps: i64, step: i64) -> Result<Vec<Value>, Value> {
    use deep_canvas_motion::shots::At;
    if object(doc.get("shots"))
        .values()
        .all(|s| s.get("shake").is_none())
    {
        return Ok(Vec::new());
    }
    let (with, without) = (posed(doc, true)?, posed(doc, false)?);
    let (Some(a), Some(b)) = (with.shots.as_ref(), without.shots.as_ref()) else {
        return Ok(Vec::new());
    };
    let cam = doc
        .get("camera")
        .and_then(Value::as_str)
        .and_then(|c| a.camera(c))
        .unwrap_or(0);
    let at = At {
        reduced: true,
        planted: Default::default(),
        indexed: None,
        keyed: &|_| None,
    };
    let mut out = Vec::new();
    for k in 0..steps.max(1) {
        let t = k * step;
        let (p, q) = (a.shown(cam, t, &at).pose, b.shown(cam, t, &at).pose);
        let gap = (0..3)
            .map(|i| {
                (p.position[i] - q.position[i])
                    .abs()
                    .max((p.target[i] - q.target[i]).abs())
            })
            .fold((p.roll - q.roll).abs(), f64::max);
        if gap > 1e-6 {
            let shot = a.shot_at(cam, t).map(|s| a.shots[s].id.clone());
            out.push(json!({"shot": shot, "step": k, "by": gap}));
            break;
        }
    }
    Ok(out)
}

fn drawable(doc: &Value, scale: &BTreeMap<String, f64>) -> Map<String, Value> {
    let members: Vec<String> = object(doc.get("collections"))
        .values()
        .flat_map(|c| texts(c.get("members")))
        .collect();
    object(doc.get("items"))
        .into_iter()
        .filter(|(id, i)| {
            matches!(
                i.get("kind").and_then(Value::as_str),
                Some("rect@1" | "text@1" | "camera@1")
            ) && i.get("visible").and_then(Value::as_bool) != Some(false)
                && !members.contains(id)
        })
        .map(|(id, mut i)| {
            if let (Some(pct), Some(size)) = (
                scale.get(&id),
                i.pointer("/params/size").and_then(Value::as_f64),
            ) {
                i["params"]["size"] = json!(size * pct / 100.0);
            }
            (id, i)
        })
        .collect()
}

fn figure(doc: &Value, title: &str, items: Map<String, Value>) -> Value {
    json!({"format": 1, "profile": "figure", "title": title, "description": format!("access.game's picture: {title}"),
           "size": doc.get("size").cloned().unwrap_or(json!([1920, 1080])), "seed": 933,
           "camera": doc.get("camera").cloned().unwrap_or(Value::Null), "items": items})
}

fn frames(
    doc: &Value,
    look: &Look,
    out: &Path,
    evidence: PathBuf,
    hud: &[String],
    sides: &[Value],
    caption: Option<&Value>,
) -> Vec<Value> {
    let flat = camera(doc)
        .is_some_and(|c| c.get("projection").and_then(Value::as_str) != Some("perspective"));
    if !flat {
        return Vec::new();
    }
    let mut canvas = Canvas::in_look(out, evidence, look.clone());
    let mut shots = Vec::new();
    let mut keep = |what: String, d: Value| {
        if let Some(sha) = canvas.frame(&[], &d, FRAME, 0.0) {
            shots.push(json!({"what": what, "sha256": sha}));
        }
    };
    if !hud.is_empty() {
        for pct in text_sizes(doc) {
            let scale = hud.iter().map(|h| (h.clone(), pct)).collect();
            keep(
                format!("hud at {pct}%"),
                figure(doc, &format!("HUD at {pct}%"), drawable(doc, &scale)),
            );
        }
    }
    if let (Some(c), Some(profile)) = (caption, doc.get("captions")) {
        let mut items = drawable(doc, &BTreeMap::new());
        let b = vec3(profile.get("box")).to_vec();
        let full = profile
            .get("box")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        let at = |k: usize| {
            full.get(k)
                .and_then(Value::as_f64)
                .unwrap_or(b.get(k).copied().unwrap_or(0.0))
        };
        let size = profile.get("size").and_then(Value::as_f64).unwrap_or(32.0);
        let plate = profile
            .get("plate")
            .and_then(Value::as_str)
            .unwrap_or("raised");
        items.insert("access_caption_plate".into(), json!({"id": "access_caption_plate", "name": "access_caption_plate", "order": "z0000", "kind": "rect@1",
            "params": {"box": [at(0), at(1), at(2), at(3)], "radius": 12, "paint": {"fill": {"role": plate}}}}));
        items.insert("access_caption".into(), json!({"id": "access_caption", "name": "access_caption", "order": "z0001", "kind": "text@1",
            "params": {"text": c.get("text").cloned().unwrap_or(json!("")), "font": profile.get("font").cloned().unwrap_or(json!("body")), "size": size,
                       "box": {"w": at(2) - 48.0, "h": at(3) - 24.0}, "autosize": "none", "paint": {"fill": {"role": "ink"}}},
            "at": {"pos": [at(0) + 24.0, at(1) + 12.0 + (at(3) - 24.0 - 1.3 * size).max(0.0) / 2.0, 0]}}));
        keep(
            format!("caption of {}", c["kind"].as_str().unwrap_or("")),
            figure(doc, "a caption", items),
        );
    }
    if !sides.is_empty() {
        let size = vec3(doc.get("size"));
        let w = size[0] / sides.len() as f64;
        let mut items = Map::new();
        if let Some(cam) = doc.get("camera").and_then(Value::as_str) {
            if let Some(c) = doc.pointer(&format!("/items/{cam}")) {
                items.insert(cam.into(), c.clone());
            }
        }
        for (k, s) in sides.iter().enumerate() {
            let name = s.get("name").and_then(Value::as_str).unwrap_or("side");
            let role = s.get("role").and_then(Value::as_str).unwrap_or("ink");
            let id = format!("side_{k}");
            items.insert(id.clone(), json!({"id": id, "name": id, "order": format!("a{:04}", 2 * k), "kind": "rect@1",
                "params": {"box": [k as f64 * w + 40.0, 40, w - 80.0, size[1] - 200.0], "radius": 16, "paint": {"fill": {"role": role}}}}));
            let label = format!("side_{k}_label");
            items.insert(label.clone(), json!({"id": label, "name": label, "order": format!("a{:04}", 2 * k + 1), "kind": "text@1",
                "params": {"text": name, "font": "body", "size": 48, "box": {"w": w - 80.0, "h": 64}, "autosize": "none", "paint": {"fill": {"role": "ink"}}},
                "at": {"pos": [k as f64 * w + 40.0, size[1] - 140.0, 0]}}));
        }
        keep("the sides".into(), figure(doc, "the sides", items));
    }
    shots
}

pub(super) fn report(
    call: &Value,
    piece: &Value,
    stored: Stored,
    reply: &Value,
    out: &Path,
) -> Result<Value, Value> {
    let Some(doc) = call.get("document") else {
        return Ok(json!({"controls": {}, "settings": [], "roles": {}}));
    };
    let asked = &call["access"];
    let look = look_of(doc, stored);
    let roles: Map<String, Value> = look
        .light
        .iter()
        .map(|(r, c)| (r.clone(), json!(hex(*c))))
        .collect();
    let meaningful = texts(asked.get("meaningful"));
    let hud = texts(asked.get("hud"));
    let sides: Vec<Value> = asked
        .get("sides")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let listed: Vec<Value> = asked
        .get("classes")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let piece = Rc::new(
        check_in(piece, &Planted::default(), &mut History::new(), stored, &[]).map_err(|r| r.0)?,
    );
    let entries: Vec<Entry> = reply["entries"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Entry::parse)
        .collect();
    let steps = reply["steps"].as_i64().unwrap_or(0);
    let (_, rec) = world(&piece, &entries, steps)?;
    let shown = captions(doc, &piece, &rec, &meaningful);
    let flashed = flashes_under_reduced(doc, &look, &piece, &entries, steps)?;
    let step = piece.items.first().map_or(1, |i| i.step.max(1));
    let shaken = shakes_under_reduced(doc, steps, step)?;
    let mut report = json!({
        "controls": controls(doc),
        "settings": settings_written(doc),
        "text_sizes": text_sizes(doc),
        "roles": roles,
        "data_distance": look.data_distance,
        "classes": classes(doc, &listed),
        "captions": shown,
        "min_dur": doc.pointer("/captions/min_dur").cloned().unwrap_or(Value::Null),
        "fits": fits(doc, &look, &hud),
        "flashes": flashed,
        "shakes": shaken,
    });
    if asked.get("frames").and_then(Value::as_bool) == Some(true) {
        let caption = report["captions"]
            .as_array()
            .and_then(|c| c.iter().find(|c| c["text"].is_string()))
            .cloned();
        let evidence = call
            .get("evidence")
            .and_then(Value::as_str)
            .map_or_else(|| out.join("evidence"), PathBuf::from);
        report["frames"] = json!(frames(
            doc,
            &look,
            out,
            evidence,
            &hud,
            &sides,
            caption.as_ref()
        ));
    }
    Ok(report)
}
