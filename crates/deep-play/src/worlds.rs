//! #1918: each world a scene lists baked into the form its readers read, as the app and the web
//! player both bake it (#172). A world runs inside the scene that lists it (World and backend): it
//! is baked over the transport's span on the pinned backend, each path it reads evaluated by the
//! scene's motion at each step's time; its occurrence list reaches `occurrences` only through the
//! core's column view; and each output with a `to` path becomes a channel on that path, keyed at
//! every frame from the bake, so the scene's item moves as the body does and seeking equals
//! playing.

use std::sync::Mutex;

use deep_canvas::document::Issue;
use deep_canvas::registry::Sealed;
use deep_canvas::schedule::Pool;
use deep_canvas_physics::bake::read::Poses;
use deep_canvas_physics::caps::RAPIER3D;
use deep_canvas_physics::check::check;
use deep_canvas_physics::doc::World;
use deep_canvas_physics::module::changed;
use deep_canvas_physics::occurrence::{step_flicks, timed};
use deep_canvas_physics::written;
use deep_physics_rapier::channels::output_channels;
use deep_physics_rapier::runner::Run;
use serde_json::{json, Map, Value};

use crate::derive::Fired;
use crate::slowed::Slowed;

/// What the host bakes with beyond the document: the entries its canvas modules fire, their
/// order, a planted output that writes a body's whole transform, and the store it reads the
/// mesh assets its worlds' soft volumes are built from (#2457).
pub struct Host<'a> {
    pub fired: &'a dyn Fn(&Value) -> Vec<Fired>,
    pub modules_first: bool,
    pub whole_transform: bool,
    pub planted: deep_canvas_physics::Planted,
    pub assets: Option<deep_physics_rapier::source::Assets<'a>>,
    pub pool: Option<(&'a dyn Pool, usize)>,
}

impl Default for Host<'_> {
    fn default() -> Self {
        Host {
            fired: &|_| Vec::new(),
            modules_first: false,
            whole_transform: false,
            planted: deep_canvas_physics::Planted::default(),
            assets: None,
            pool: None,
        }
    }
}

pub fn bakes(
    pool: Option<(&dyn Pool, usize)>,
    calls: &[Value],
    planted: deep_canvas_physics::Planted,
) -> Vec<(Value, Poses)> {
    let answer = |call: &Value| {
        let run = Run::new(None)
            .expect("the unplanted runner")
            .planting(planted);
        run.answer_posed(call).unwrap_or_default()
    };
    let Some((pool, threads)) = pool else {
        return calls.iter().map(answer).collect();
    };
    let out: Vec<Mutex<(Value, Poses)>> = calls.iter().map(|_| Mutex::default()).collect();
    pool.run(threads, calls.len(), &|k, _| {
        *out[k].lock().expect("a bake's own slot") = answer(&calls[k]);
    });
    out.into_iter()
        .map(|m| m.into_inner().expect("a bake's own slot"))
        .collect()
}

/// World `id` of a scene the physics module refuses, as the revision's issue (#182: also the
/// app's logic readings, deep-show physics.rs).
pub fn refused(id: &str, what: Value) -> Issue {
    let msg = "the physics module refuses this world in its scene";
    Issue::error("physics_refused", id, format!("worlds/{id}"), what, msg)
}

/// A world's span: its own `span`, within the transport's.
pub fn span_of(doc: &Value, world: &Value, transport: i64) -> i64 {
    world
        .get("span")
        .and_then(|s| deep_canvas_media::doc::time(doc, Some(s)))
        .map_or(transport, |s| s.min(transport))
}

/// The steps a world of `form` bakes over: its span's, within the transport's.
pub fn steps_of(form: &Value, world: &Value, transport: i64, step: i64) -> i64 {
    (span_of(form, world, transport) + step - 1) / step
}

fn named(form: &Value, id: &str) -> std::collections::BTreeSet<String> {
    let mut named = std::collections::BTreeSet::new();
    for p in form["items"]
        .as_object()
        .into_iter()
        .flatten()
        .map(|(_, i)| &i["params"])
    {
        let columns = p["columns"]
            .as_object()
            .into_iter()
            .flatten()
            .map(|(_, c)| &c["array"]);
        for a in columns
            .chain([&p["alive"]["array"]])
            .filter_map(Value::as_str)
        {
            if a.strip_prefix(id).is_some_and(|r| r.starts_with('.')) {
                named.insert(a.to_string());
            }
        }
    }
    named
}

#[cfg(feature = "logic")]
pub(crate) fn readings_declared(form: &Value, id: &str) -> Vec<[String; 3]> {
    let named = deep_logic::play::world_reads(form)
        .into_iter()
        .filter_map(|n| {
            let (body, read) = n.strip_prefix(id)?.strip_prefix('.')?.rsplit_once('.')?;
            Some([n.clone(), body.to_string(), read.to_string()])
        });
    let mut names: Vec<[String; 3]> = named.collect();
    names.sort();
    names.dedup();
    names
}

#[cfg(feature = "logic")]
pub(crate) fn read_by_items(form: &Value, id: &str) -> Vec<[String; 3]> {
    let mut names = readings_declared(form, id);
    names.retain(|[name, _, _]| crate::beside::read_by_logic(form, name));
    names
}

#[cfg(feature = "logic")]
pub fn values_read(reply: &Value, body: &str, read: &str) -> Vec<deep_logic::world::Given> {
    use deep_logic::world::Given;
    let num = |v: &Value| v.as_f64().unwrap_or(0.0);
    let nums = |v: &Value| -> Vec<f64> { v.as_array().into_iter().flatten().map(num).collect() };
    let states = match read {
        "engine_speed" | "gear" => &reply["vehicles"][body],
        "lift" | "drag" | "alpha" => &reply["wings"][body],
        _ => &reply["bodies"][body],
    };
    let value = |s: &Value| match read {
        "engine_speed" | "gear" | "lift" | "drag" | "alpha" => Given::Number(num(&s[read])),
        "pos" => Given::Vector(nums(&s["pos"])),
        "speed" => Given::Number(deep_canvas::ops::sqrt(
            nums(&s["linear"]).iter().map(|x| x * x).sum(),
        )),
        "yaw" | "lean" => {
            let q = nums(&s["rot"]);
            let at = |i: usize| q.get(i).copied().unwrap_or(0.0);
            let angle = match read {
                "lean" => deep_canvas_physics::reading::lean,
                _ => deep_canvas_physics::reading::yaw,
            };
            Given::Number(angle([0, 1, 2, 3].map(at)))
        }
        _ => {
            let off = matches!(s["character"][read], Value::Null | Value::Bool(false));
            Given::Number(f64::from(u8::from(!off)))
        }
    };
    (states.as_array().into_iter().flatten())
        .map(value)
        .collect()
}

pub fn kept_series(
    form: &Value,
    id: &str,
    w: &World,
    planted: deep_canvas_physics::Planted,
) -> (Value, Value) {
    let (soft, mut posed) = written::kept(w, form);
    let mut read: std::collections::BTreeSet<String> = named(form, id)
        .iter()
        .filter_map(|n| Some(n[id.len() + 1..].rsplit_once('.')?.0.to_string()))
        .filter(|b| w.bodies.contains_key(b))
        .collect();
    #[cfg(feature = "logic")]
    read.extend(read_by_items(form, id).into_iter().map(|[_, body, _]| body));
    read.extend(soft);
    let every = || w.bodies.keys().cloned().collect();
    if planted.is("play_bake_keeps_every_body") {
        read = every();
    }
    if planted.is("play_bake_poses_only") {
        (read, posed) = (Default::default(), every().into_iter().collect());
    }
    (json!(read), json!(posed))
}

/// The readings `form`'s mark-set columns read of world `id` (`<id>.<ID>.<read>`), each baked
/// from the body's state after every step in the shape the core's column view folds: one vec3
/// element, held between steps, each step that changes it with the range it hands the view. A
/// reading of no body of the world is left to the view, which names it; a read this host can't
/// bake from a body's states is refused, naming #2248.
pub fn readings(
    form: &Value,
    id: &str,
    w: &World,
    bodies: &Value,
) -> Result<Map<String, Value>, Value> {
    let mut out = Map::new();
    for name in named(form, id) {
        let Some((body, read)) = name[id.len() + 1..].rsplit_once('.') else {
            continue;
        };
        if !w.bodies.contains_key(body) {
            continue;
        }
        let field = match read {
            "position" => "pos",
            "velocity" => "linear",
            _ => {
                let what = format!(
                    "the reading {read} isn't baked for a column by this host yet; #2248 brings it"
                );
                return Err(json!({"code": "physics.unsupported", "path": name, "what": what}));
            }
        };
        let (mut prev, mut steps) = (Vec::new(), Vec::new());
        for (k, state) in bodies[body].as_array().into_iter().flatten().enumerate() {
            let now = vec![state[field].clone()];
            let ranges = changed(&prev, &now);
            if !ranges.is_empty() {
                steps.push(json!({"step": k, "changed": ranges, "values": [[0, now]]}));
            }
            prev = now;
        }
        let baked = json!({"type": "vec3", "count": 1, "every": step_flicks(w), "linear": false, "steps": steps});
        out.insert(name, baked);
    }
    Ok(out)
}

/// Each world `form` lists under `worlds`, baked over the transport's span in its scene: its
/// occurrence list, each row stamped with its step's time, written through the core's column
/// view into `occurrences` (`<world ID>.occurrences`), and its outputs' channels into
/// `channels`. A world or a scene the physics module refuses is the revision's issue. Each
/// world takes the entries it derives from the core's input track `track` and the entries
/// canvas modules fire (#522); a world input on a module the build lacks is `module_missing`.
pub fn inline(
    sealed: &Sealed,
    form: &mut Value,
    track: &[Value],
    host: &Host<'_>,
) -> Result<(), Box<Issue>> {
    let Some(worlds) = form.get("worlds").and_then(Value::as_object).cloned() else {
        return Ok(());
    };
    let span = deep_canvas_media::doc::time(form, form.pointer("/transport/span"))
        .unwrap_or(0)
        .max(0);
    let rate = form
        .pointer("/transport/frame_rate")
        .cloned()
        .unwrap_or(json!([60, 1]));
    let Ok((_, frame)) = deep_canvas_physics::bake::frame_rate(&rate) else {
        return Ok(());
    };
    let frames: Vec<i64> = (0..)
        .map(|f: i64| f * frame)
        .take_while(|t| *t <= span)
        .collect();
    // The core input track: the caller's, else the one the form carries (#525: a document's
    // recorded track, or the one a mixdown's replay sets).
    let own: Vec<Value> = form
        .get("track")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let core = if track.is_empty() { &own[..] } else { track };
    let (mut lists, mut channels, mut arrays) = (Map::new(), Map::new(), Map::new());
    let (mut sampled, mut world_steps) = (Map::new(), Map::new());
    #[cfg(feature = "logic")]
    let mut logic_reads = Vec::new();
    let slows = crate::slowed::any(form);
    let whole = host.whole_transform;
    // The scene its worlds are read in: the form, with the assets the host's store holds.
    let scene = match host.assets {
        Some(read) => deep_physics_rapier::source::sourced(form, read),
        None => std::borrow::Cow::Borrowed(&*form),
    };
    let mut baking = Vec::new();
    let mut stopped = None;
    for (id, doc) in &worlds {
        let w = deep_physics_rapier::bound::expand(Some(&scene), doc);
        let w = w.and_then(|d| check(&d, &RAPIER3D, &deep_canvas_physics::roles::TABLE));
        // #524: a skin off its soft body's lattice is the world's refusal too.
        let w = w.and_then(|w| match deep_canvas_physics::skin::check(&w, form) {
            e if e.is_empty() => Ok(w),
            e => Err(e),
        });
        let w = match w {
            Ok(w) => w,
            Err(e) => {
                stopped = Some(refused(
                    id,
                    json!(e
                        .iter()
                        .map(|r| json!({"code": r.code, "path": r.path, "what": r.what}))
                        .collect::<Vec<_>>()),
                ));
                break;
            }
        };
        let held = |m: &str| sealed.modules.iter().any(|x| x.name == m);
        if let Some(i) = crate::derive::missing(id, &w, held) {
            stopped = Some(i);
            break;
        }
        let fired = (host.fired)(form);
        let kept =
            match crate::derive::kept(form, id, &w, core, &fired, host.modules_first, host.planted)
            {
                Ok(k) => k,
                Err(r) => {
                    stopped = Some(refused(
                        id,
                        json!([{"code": r.code, "path": r.path, "what": r.what}]),
                    ));
                    break;
                }
            };
        let step = step_flicks(&w);
        // #525: over its own span; its inputs the ones the core input track derives (#522).
        let steps = steps_of(form, doc, span, step);
        let mut call = json!({"call": "bake", "scene": &*scene, "world": id, "steps": steps, "frame_rate": rate,
                          "track": crate::derive::track_of(&kept)});
        (call["read"], call["poses"]) = kept_series(form, id, &w, host.planted);
        if deep_canvas_physics::plot::plots(form) {
            call["values"] = json!(true);
        }
        let slowed = Slowed::of(form, id, &w, step, steps, host.planted);
        if let Some(s) = &slowed {
            s.clocked(&mut call, &kept);
        }
        baking.push((id, w, call, slowed));
    }
    let calls: Vec<Value> = baking.iter().map(|(_, _, c, _)| c.clone()).collect();
    for ((id, w, _, slowed), (reply, poses)) in
        baking.iter().zip(bakes(host.pool, &calls, host.planted))
    {
        if reply["ok"] != json!(true) {
            return Err(Box::new(refused(id, reply)));
        }
        let rows = reply["occurrences"]
            .as_array()
            .map_or(&[][..], Vec::as_slice);
        if slows {
            let held = crate::slowed::held(step_flicks(w), &reply);
            world_steps.insert(id.to_string(), held);
        }
        let stamped = slowed.as_ref().map(|s| s.stamped(rows));
        let rows = stamped.as_deref().unwrap_or(rows);
        lists.insert(format!("{id}.occurrences"), Value::Array(timed(rows, w)));
        #[cfg(feature = "logic")]
        {
            let names = read_by_items(form, id);
            let by_clock = slowed.as_ref().filter(|_| !names.is_empty());
            let by_clock = by_clock.map(|s| s.by_document(&reply));
            let states = by_clock.as_ref().unwrap_or(&reply);
            logic_reads.extend(names.iter().map(|[name, body, read]| {
                let values = values_read(states, body, read);
                deep_logic::track::packed(name, step_flicks(w), &values)
            }));
        }
        let refuse = |e| refused(id, e);
        let mut posed = deep_physics_rapier::ragdoll::arrays(&scene, id, step_flicks(w), &reply);
        match slowed {
            None => {
                output_channels(
                    id,
                    w,
                    &reply,
                    &poses,
                    &frames,
                    whole,
                    host.planted,
                    &mut channels,
                )
                .map_err(refuse)?;
                arrays.extend(readings(form, id, w, &reply["bodies"]).map_err(refuse)?);
                arrays.extend(written::arrays(id, w, form, &reply, &poses));
                arrays.extend(deep_canvas_physics::skin::arrays(
                    id,
                    w,
                    &reply["particles"],
                ));
                sampled.extend(deep_canvas_physics::plot::sampled(id, w, form, &reply));
            }
            Some(s) => {
                let part = s.channels((id, w), (&reply, &poses), &frames, whole);
                channels.extend(part.map_err(refuse)?);
                let walked = s.document_reply(&reply);
                let mut read = readings(form, id, w, &walked["bodies"]).map_err(refuse)?;
                s.restamp_readings(&mut read);
                s.restamp_readings(&mut posed);
                arrays.extend(read);
                arrays.extend(s.arrays((id, w), form, (&reply, &poses)));
                sampled.extend(s.sampled((id, w), form, &reply));
            }
        }
        arrays.extend(posed);
    }
    if let Some(i) = stopped {
        return Err(Box::new(i));
    }
    let entries = sealed.registry(deep_canvas::columns::REGISTRY);
    let entries = entries.map_or(&[][..], |r| r.entries.as_slice());
    if let Some(i) = deep_canvas::columns::lists(form, entries, lists)
        .into_iter()
        .next()
    {
        return Err(Box::new(i));
    }
    if let Some(doc) = form.as_object_mut() {
        for (key, add) in [("channels", channels), ("arrays", arrays)] {
            if let Some(all) = doc.entry(key).or_insert_with(|| json!({})).as_object_mut() {
                all.extend(add);
            }
        }
        if !sampled.is_empty() {
            doc.insert("sampled".into(), Value::Object(sampled));
        }
        if slows {
            doc.insert("world_steps".into(), Value::Object(world_steps));
        }
        #[cfg(feature = "logic")]
        if !logic_reads.is_empty() {
            doc.insert(deep_logic::track::LOGIC_READS.into(), json!(logic_reads));
        }
    }
    deep_canvas_physics::plot::write(form, 0, None);
    Ok(())
}
