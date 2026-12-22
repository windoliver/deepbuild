//! #1918: the physics module in the full build set, and each world a scene lists baked into the
//! form its readers read. A world runs inside the scene that lists it (World and backend): it is
//! baked over the transport's span on the pinned backend, each path it reads evaluated by the
//! scene's motion at each step's time; its occurrence list reaches `occurrences` only through the
//! core's column view, so a driver or a spawn reads `<world ID>.occurrences` by its form; and each
//! output with a `to` path becomes a channel on that path, keyed at every frame from the bake, so
//! the scene's item moves as the body does and seeking equals playing.

use deep_canvas::document::Issue;
use deep_canvas::registry::Module;
use deep_canvas::schedule::CarriedState;
use deep_canvas_physics::caps::RAPIER3D;
use deep_canvas_physics::check::check;
use deep_canvas_physics::doc::World;
use deep_canvas_physics::occurrence::step_flicks;
use deep_physics_rapier::channels::pose_at;
use deep_physics_rapier::runner::Run;
use serde_json::{json, Value};

use crate::hub::Hub;

pub(crate) mod cast;
pub(crate) mod defaults;
mod derive;
pub(crate) mod kit;
mod lap;
pub(crate) mod saves;
pub(crate) use derive::{parse, Bake};

#[derive(Clone, Copy)]
pub(crate) enum Series {
    None,
    All,
    Play,
}

fn kept_fields(reply: &Value) -> Value {
    let mut kept = serde_json::Map::new();
    for (id, states) in reply["bodies"].as_object().into_iter().flatten() {
        let first = states.get(0).and_then(Value::as_object);
        let fields: Vec<&String> = first.into_iter().flat_map(|s| s.keys()).collect();
        kept.insert(id.clone(), json!(fields));
    }
    for id in reply["poses"]
        .as_object()
        .into_iter()
        .flatten()
        .map(|(id, _)| id)
    {
        kept.entry(id.clone())
            .or_insert_with(|| json!(["pos", "rot"]));
    }
    Value::Object(kept)
}

/// The physics module the full set seals, on the Rapier backend this build links, its pins as
/// cargo resolved them (#1920); `test-physics-hands-no-changes` seals #1918's planted one, whose
/// readings entry hands the column view no changed ranges; `test-physics-rapier-patch` the same
/// module with rapier3d's pin moved one patch and nothing else changed; #1919's
/// `test-leave-out-physics` seals none. The shipped module also carries its stepper and kit
/// fixture (#522, physics/kit.rs); `test-physics-needs-logic` seals one whose manifest declares
/// logic among its required dependencies, which a build without logic refuses at its seal.
pub(crate) fn module(shipped: Module) -> Option<Module> {
    let mut build = deep_physics_rapier::build();
    if cfg!(feature = "test-physics-rapier-patch") {
        build.backend.version = "0.36.2".into();
    }
    if cfg!(feature = "test-leave-out-physics") {
        None
    } else if cfg!(feature = "test-physics-hands-no-changes") {
        Some(deep_canvas_physics::module::hands_no_changes(&build))
    } else {
        let mut m = if cfg!(feature = "test-physics-rapier-patch") {
            deep_canvas_physics::module::module(&build)
        } else {
            shipped
        };
        m.register = |r| {
            (deep_canvas_physics::module::module(&deep_physics_rapier::build()).register)(r);
            kit::register(r);
            lap::register(r);
            cast::register(r);
        };
        if cfg!(feature = "test-physics-needs-logic") {
            let range = deep_canvas::registry::Range::parse("^1").expect("a range");
            let logic = deep_canvas::registry::Dependency {
                range,
                optional: false,
            };
            m.manifest.depends_on.insert("logic".into(), logic);
        }
        Some(m)
    }
}

/// The motion module; `test-motion-reads-physics-array` seals #1918's planted one, the shipped
/// module with one more operator that reads the physics module's occurrence list by its array
/// name instead of by its form through the column view. Motion declares no dependency on physics,
/// so the seal refuses the read, naming both modules and the array.
pub(crate) fn motion(mut m: Module) -> Module {
    if cfg!(feature = "test-motion-reads-physics-array") {
        m.register = |r| {
            (deep_canvas_motion::module::module().register)(r);
            r.array("motion.hits", "count", "item", "time", "items");
            r.operator("hits", "items", &["physics.occurrences"], &["motion.hits"])
                .run(|_| Ok(()));
        };
    }
    m
}

/// #1921's wrong programs for a world's outputs, by the names its acceptance suite gives them.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Planted {
    /// An output to an item's `at` writes the body's whole transform: its position, its rotation
    /// and a scale of 1, so the item's own scale is reset.
    WholeTransform,
    /// A `<body>#*` output writes, at each frame, the columns of the frame its session drew before.
    PreviousColumns,
    /// #213: physics.cast@1 answers from each world after its next step.
    CastAnswersLate,
    /// #213: the logic module writes services' results after the checkpoint that follows a step.
    ResultsAfterCheckpoint,
    QuerySyncReadsLive,
    /// #189: a save whose runtime digest alone differs opens straight, its world's backend bytes
    /// loaded into this build's world, with no re-derivation.
    RestoreLoadsOldWorld,
    /// #189: the content a save binds, and the piece's it is matched against, hold the piece's
    /// data assets only, never a world.
    ContentLeavesOutWorlds,
}

pub(crate) fn planted(name: &str) -> Option<crate::hub::Planted> {
    Some(crate::hub::Planted::Physics(match name {
        "output_writes_whole_transform" => Planted::WholeTransform,
        "output_keeps_previous_columns" => Planted::PreviousColumns,
        "cast_answers_after_next_step" => Planted::CastAnswersLate,
        "results_after_checkpoint" => Planted::ResultsAfterCheckpoint,
        "query_sync_reads_live" => Planted::QuerySyncReadsLive,
        _ => return None,
    }))
}

/// Each character reading of `reads` (`(name, body, read)`) as logic track entries from a bake's or
/// a restore's body states, the first at step `from`: its value at the first state and after every
/// step that changes it, at that step's time.
fn character_reads(
    reply: &Value,
    reads: &[(&str, &str, &str)],
    step: i64,
    from: i64,
    out: &mut Vec<Value>,
) {
    for (name, body, read) in reads {
        if matches!(*read, "engine_speed" | "gear") {
            let states = reply["vehicles"][body].as_array().into_iter().flatten();
            for (k, s) in states.enumerate() {
                let value = s[*read].as_f64().unwrap_or(0.0);
                out.push(json!({"t": (from + k as i64) * step, "seq": 0, "control": name, "value": value, "writer": "physics", "player": 0}));
            }
            continue;
        }
        if matches!(*read, "speed" | "yaw") {
            for (k, s) in reply["bodies"][body]
                .as_array()
                .into_iter()
                .flatten()
                .enumerate()
            {
                let num = |v: &Value| v.as_f64().unwrap_or(0.0);
                let value = match *read {
                    "speed" => {
                        let v = s["linear"]
                            .as_array()
                            .map_or(0.0, |l| l.iter().map(|x| num(x) * num(x)).sum::<f64>());
                        deep_canvas::ops::sqrt(v)
                    }
                    _ => {
                        let r = s["rot"].as_array();
                        let q = |i: usize| r.and_then(|r| r.get(i)).map_or(0.0, num);
                        deep_canvas_physics::reading::yaw([q(0), q(1), q(2), q(3)])
                    }
                };
                out.push(json!({"t": (from + k as i64) * step, "seq": 0, "control": name, "value": value, "writer": "physics", "player": 0}));
            }
            continue;
        }
        let mut last = None;
        for (k, s) in reply["bodies"][body]
            .as_array()
            .into_iter()
            .flatten()
            .enumerate()
        {
            let on = s["character"][read] == json!(true);
            if last != Some(on) {
                out.push(json!({"t": (from + k as i64) * step, "seq": 0, "control": name, "value": u8::from(on), "writer": "physics", "player": 0}));
                last = Some(on);
            }
        }
    }
}

#[cfg(test)]
use deep_play::worlds::readings;
use deep_play::worlds::refused;

/// A world a scene lists, its reading and each body's pose at a time.
pub(crate) type Posed = (String, World, Vec<(String, ([f64; 3], [f64; 4]))>);

/// #1919: each world `form` lists, baked in its scene up to `t` flicks, with each body's pose at
/// `t` by Physics output's rule, so the physics shapes mode draws the frame the physics module
/// evaluates; or what refuses a world, naming it.
pub(crate) fn poses_at(
    form: &Value,
    t: i64,
    evidence: &std::path::Path,
) -> Result<Vec<Posed>, Value> {
    let run = Run::new(None).expect("the unplanted runner");
    let read = |sha: &str| deep_physics_rapier::source::stored(evidence, sha);
    let form = &*deep_physics_rapier::source::sourced(form, &read);
    let mut out = Vec::new();
    for (id, doc) in form
        .get("worlds")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
        let refuse = |what: Value| json!({"code": "physics_refused", "world": id, "what": what});
        let whats = |e: Vec<deep_canvas_physics::doc::Refusal>| {
            refuse(json!(e.iter().map(|r| &r.what).collect::<Vec<_>>()))
        };
        let doc = &deep_physics_rapier::bound::expand(Some(form), doc).map_err(whats)?;
        let w = check(doc, &RAPIER3D, &deep_canvas_physics::roles::TABLE).map_err(whats)?;
        let step = step_flicks(&w);
        let steps = t.max(0) / step + 1;
        let mut call = json!({"call": "bake", "scene": form, "world": id, "steps": steps});
        let slowed = deep_play::slowed::Slowed::of(form, id, &w, step, steps, Default::default());
        if let Some(s) = &slowed {
            s.clocked(&mut call, &[]);
        }
        let reply = run.answer(&call).unwrap_or(Value::Null);
        if reply["ok"] != json!(true) {
            return Err(refuse(reply));
        }
        let reply = slowed
            .as_ref()
            .map_or(reply.clone(), |s| s.document_reply(&reply));
        let poses = w
            .bodies
            .keys()
            .filter_map(|b| {
                let states = reply["bodies"][b].as_array()?;
                let cuts = deep_canvas_physics::cut::of(&reply["outputs"], b);
                let t = slowed.as_ref().map_or(t.max(0), |s| s.time(b, t.max(0)));
                Some((b.clone(), pose_at(states, t, step, false, &cuts)?))
            })
            .collect();
        out.push((id.clone(), w, poses));
    }
    Ok(out)
}

// fixed: the module --register-first names, set at start
static REGISTER_FIRST: std::sync::OnceLock<String> = std::sync::OnceLock::new();

pub(crate) fn register_first(args: &[String]) -> Vec<String> {
    let at = args.iter().position(|a| a == "--register-first");
    let named = at.and_then(|i| args.get(i + 1));
    match (
        at,
        named.filter(|m| matches!(m.as_str(), "logic" | "physics")),
    ) {
        (Some(i), Some(module)) => {
            let _ = REGISTER_FIRST.set(module.clone());
            [&args[..i], &args[i + 2..]].concat()
        }
        _ => args.to_vec(),
    }
}

pub(crate) fn physics_registered_first() -> bool {
    REGISTER_FIRST.get().is_some_and(|m| m == "physics")
}

pub(crate) fn ordered(mut held: Vec<Module>) -> Vec<Module> {
    let Some(first) = REGISTER_FIRST.get() else {
        return held;
    };
    let other = if first == "logic" { "physics" } else { "logic" };
    let at = |name: &str| held.iter().position(|m| m.manifest.name == name);
    if let (Some(a), Some(b)) = (at(first), at(other)) {
        if a > b {
            let moved = held.remove(a);
            held.insert(b, moved);
        }
    }
    held
}

pub(crate) const LAB_BALANCE: &str = "lab.balance";

fn balance_start(from: Option<&Value>, rows: &Value, step: i64, doc: &Value) -> Option<u64> {
    let Some(from) = from else { return Some(0) };
    if from.is_object() {
        let named = |row: &Value, field: &str| from.get(field).is_none_or(|id| row[field] == *id);
        let of_kind = |row: &Value| {
            let kinds = from.get("kinds").and_then(Value::as_array);
            kinds.is_none_or(|k| k.contains(&row["kind"]))
        };
        let matched = |row: &&Value| of_kind(row) && named(row, "a") && named(row, "b");
        return rows.as_array()?.iter().find(matched)?["step"].as_u64();
    }
    let t = deep_canvas_media::doc::time(doc, Some(from))?;
    Some(((t.max(0) + step - 1) / step) as u64)
}

fn balance_issues(id: &str, w: &World, bake: &Value, doc: &Value, most: f64) -> Vec<Issue> {
    use deep_canvas_physics::doc::Within;
    let mut out = Vec::new();
    for (i, b) in w.balances.iter().enumerate() {
        let path = format!("worlds/{id}/balance/{i}");
        if let Within::Relative(within) = b.within {
            if within > most {
                let what = format!(
                    "the balance {} declares within {within}, and its brief allows at most {most}",
                    b.name
                );
                let actual = json!({"balance": b.name, "within": within, "allowed": most});
                out.push(Issue::error("lab.balance_within", id, path, actual, &what));
                continue;
            }
        }
        let term = |name: &String, k: usize| bake["values"][name][k][0].as_f64();
        let steps = bake["step_hashes"].as_array().map_or(0, Vec::len);
        let start = balance_start(b.from.as_ref(), &bake["occurrences"], step_flicks(w), doc);
        let end = balance_start(b.until.as_ref(), &bake["occurrences"], step_flicks(w), doc)
            .filter(|_| b.until.is_some())
            .map_or(steps, |k| (k as usize + 1).min(steps));
        let Some(start) = start else { continue };
        let allowed = match b.within {
            Within::Relative(r) => r * b.equals.abs(),
            Within::Amount(a) => a,
        };
        for k in start as usize..end {
            let Some(sum) = b.terms.iter().map(|t| term(t, k)).sum::<Option<f64>>() else {
                continue;
            };
            if (sum - b.equals).abs() > allowed {
                let what = format!(
                    "the balance {} sums to {sum} at step {k}, not {} within {allowed}",
                    b.name, b.equals
                );
                let actual = json!({"balance": b.name, "step": k, "sum": sum, "equals": b.equals, "within": allowed});
                out.push(Issue::error(LAB_BALANCE, id, path, actual, &what));
                break;
            }
        }
    }
    out
}

const REPLAY_DEFAULT_RUN: i64 = 10 * deep_canvas::grammar::FLICKS_PER_SECOND;

fn first_replayed_step(doc: &Value, rows: &Value) -> Option<usize> {
    let remaps = doc.get("time_remaps")?.as_object()?;
    let on = remaps.values().find_map(|r| r.pointer("/map/replay/on"))?;
    let named = |row: &Value, field: &str| on.get(field).is_none_or(|id| row[field] == *id);
    let of_kind = |row: &Value| {
        let kinds = on.get("kinds").and_then(Value::as_array);
        kinds.is_none_or(|k| k.contains(&row["kind"]))
    };
    let matched = |row: &&Value| of_kind(row) && named(row, "a") && named(row, "b");
    let first = rows.as_array()?.iter().find(matched)?;
    Some(first["step"].as_u64()? as usize)
}

pub(crate) fn derives_inputs(form: &Value) -> bool {
    let worlds = form.get("worlds").and_then(Value::as_object);
    worlds.into_iter().flatten().any(|(_, w)| {
        let inputs = w.get("inputs").and_then(Value::as_object);
        inputs
            .into_iter()
            .flatten()
            .any(|(_, i)| i.get("on").is_some())
    })
}

impl Hub<'_> {
    pub(crate) fn physics_planted(&self) -> deep_canvas_physics::Planted {
        deep_canvas_physics::Planted::module(self.scenario.module_planted.as_deref())
    }

    /// Each world `form` lists under `worlds`, baked over the transport's span in its scene, as
    /// [`deep_play::worlds::inline`] bakes it, with this build's fired entries and plants.
    pub(crate) fn inline_worlds(
        &self,
        form: &mut Value,
        track: &[Value],
    ) -> Result<(), Box<Issue>> {
        let root = &self.scenario.evidence;
        let host = deep_play::worlds::Host {
            fired: &derive::fired,
            modules_first: derive::MODULES_FIRST,
            whole_transform: self.planted(crate::hub::Planted::Physics(Planted::WholeTransform)),
            planted: self.physics_planted(),
            assets: Some(&|sha| crate::evidence::read(root, sha)),
            pool: self.sched.options.pool.as_deref().map(|p| {
                let threads = self.sched.options.threads;
                (p, threads.unwrap_or_else(|| p.performance_cores()))
            }),
        };
        deep_play::worlds::inline(&self.startup.sealed, form, track, &host)
    }

    pub(crate) fn with_logic_arrays(&self, mut form: Value, track: &[Value]) -> Value {
        let meshes = !deep_canvas_scene3d::logic_mesh::forms(&form).is_empty();
        let poses = !deep_canvas_scene3d::skinning::pose::paths(&form).is_empty();
        if meshes || poses || deep_canvas_motion::blend2::reads_arrays(&form) {
            let _ = self.inline_occurrences(&mut form, track);
        }
        form
    }

    pub(crate) fn plant_colliders(
        &self,
        form: &mut Value,
        track: &[Value],
    ) -> Result<(), Box<Issue>> {
        let planted = deep_canvas_scene3d::logic_mesh::REGISTERS_COLLIDER;
        if self.scenario.module_planted.as_deref() != Some(planted) || form.get("worlds").is_none()
        {
            return Ok(());
        }
        let mut alone = form.clone();
        if let Some(fields) = alone.as_object_mut() {
            fields.remove("worlds");
        }
        let piece = self.logic_piece(&alone, track)?;
        let planted = self.scenario.logic_planted.unwrap_or_default();
        deep_play::logic::inline_logic(&mut alone, piece, track, false, planted)?;
        let shapes = deep_canvas_scene3d::logic_mesh::colliders(&alone);
        let worlds = form["worlds"].as_object_mut().into_iter().flatten();
        for (_, world) in worlds {
            for (name, shape) in &shapes {
                world["shapes"][name] = shape.clone();
                world["bodies"][name] = json!({"kind": "static", "shapes": [{"shape": name}]});
            }
            for held in ["bodies", "shapes"] {
                let room = world["capacity"][held].as_u64().unwrap_or(0);
                world["capacity"][held] = json!(room + shapes.len() as u64);
            }
        }
        Ok(())
    }

    /// #2457: `form` as the physics module reads it, which reads no store: with the mesh assets
    /// its worlds' soft volumes are built from, read from the evidence store.
    pub(crate) fn sourced<'a>(&self, form: &'a Value) -> std::borrow::Cow<'a, Value> {
        let root = &self.scenario.evidence;
        let mut out =
            deep_physics_rapier::source::sourced(form, &|sha| crate::evidence::read(root, sha));
        // #189's test builds: each world as if its document declared its gravity times this.
        if let Some(times) = deep_physics_rapier::GRAVITY_TIMES {
            for w in out.to_mut()["worlds"]
                .as_object_mut()
                .into_iter()
                .flat_map(|m| m.values_mut())
            {
                for g in w["gravity"].as_array_mut().into_iter().flatten() {
                    *g = json!(g.as_f64().unwrap_or(0.0) * times);
                }
            }
        }
        out
    }

    /// #182: the values a logic item's reads of a world's character readings take,
    /// `<world ID>.<body ID>.<read>` of `names`, as logic track entries: each world baked over the
    /// transport's span on the core input track `core`, and each reading's value (1 or 0) after
    /// every step that changes it, at the step's time, from the state the bake left before any step.
    /// A logic step reads the last value recorded before its own time.
    pub(crate) fn logic_readings(
        &self,
        form: &Value,
        core: &[Value],
        names: &[String],
    ) -> Result<Vec<Value>, Box<Issue>> {
        Ok(self.world_runs(form, core, names)?.0)
    }

    /// [`Hub::logic_readings`], with each world's bake as a save keeps it (#189): its checkpoints,
    /// their states included, and its step's length.
    pub(crate) fn world_runs(
        &self,
        form: &Value,
        core: &[Value],
        names: &[String],
    ) -> Result<(Vec<Value>, Vec<saves::Baked>), Box<Issue>> {
        let mut baked = Vec::new();
        let sourced = self.sourced(form);
        let form = &*sourced;
        let mut out = Vec::new();
        let span = deep_canvas_media::doc::time(form, form.pointer("/transport/span"))
            .unwrap_or(0)
            .max(0);
        let run = Run::new(None)
            .expect("the unplanted runner")
            .planting(self.physics_planted());
        let mut by_world: std::collections::BTreeMap<&str, Vec<(&str, &str, &str)>> =
            Default::default();
        for n in names {
            let mut parts = n.splitn(3, '.');
            if let (Some(w), Some(b), Some(r)) = (parts.next(), parts.next(), parts.next()) {
                by_world.entry(w).or_default().push((n.as_str(), b, r));
            }
        }
        for (id, reads) in by_world {
            let Some(doc) = form.pointer(&format!("/worlds/{id}")) else {
                continue;
            };
            let w = deep_physics_rapier::bound::expand(Some(form), doc)
                .and_then(|d| check(&d, &RAPIER3D, &deep_canvas_physics::roles::TABLE))
                .map_err(|e| {
                    refused(
                        id,
                        json!(e
                            .iter()
                            .map(|r| json!({"code": r.code, "path": r.path, "what": r.what}))
                            .collect::<Vec<_>>()),
                    )
                })?;
            let kept = derive::kept(form, id, &w, core, self.physics_planted()).map_err(|r| {
                refused(
                    id,
                    json!([{"code": r.code, "path": r.path, "what": r.what}]),
                )
            })?;
            let step = step_flicks(&w);
            let steps = crate::stepped::steps_of(form, doc, span, step);
            let bodies: Vec<&str> = reads.iter().map(|r| r.1).collect();
            let slowed =
                deep_play::slowed::Slowed::of(form, id, &w, step, steps, self.physics_planted());
            let mut call = json!({"call": "bake", "scene": form, "world": id, "steps": steps, "read": bodies,
                              "track": derive::track_of(&kept), "checkpoints": true});
            if let Some(s) = &slowed {
                s.clocked(&mut call, &kept);
            }
            let reply = run.answer(&call).unwrap_or(Value::Null);
            if reply["ok"] != json!(true) {
                return Err(Box::new(refused(id, reply)));
            }
            let by_document = slowed.as_ref().map(|s| s.by_document(&reply));
            let reply = by_document.unwrap_or(reply);
            character_reads(&reply, &reads, step, 0, &mut out);
            baked.push(saves::Baked {
                id: id.to_string(),
                step,
                checkpoints: reply["checkpoints"].as_array().cloned().unwrap_or_default(),
                runs: slowed.map(|s| s.runs),
            });
        }
        Ok((out, baked))
    }

    /// `physics_bake` (#522): the bake of world `b.world` of the document `b.doc` presents, over
    /// its transport's span in its scene, on the core's input track `b.track` with every entry a
    /// canvas module fires: its key, steps, step hashes, bodies, occurrences and kept entries.
    pub(crate) fn physics_bake(&self, b: &Bake) -> Value {
        self.physics_bake_read(b, Series::None)
    }

    pub(crate) fn balances_judged(&mut self, doc_id: &str, most: f64) -> Option<Vec<Value>> {
        let doc = self.sessions.get(doc_id).and_then(|s| s.document())?;
        let doc = self.sourced(doc).into_owned();
        let mut judged = None;
        for (id, world) in doc["worlds"].as_object().into_iter().flatten() {
            let checked = deep_physics_rapier::bound::expand(Some(&doc), world)
                .and_then(|d| check(&d, &RAPIER3D, &deep_canvas_physics::roles::TABLE));
            let Ok(w) = checked else { continue };
            if w.balances.is_empty() {
                continue;
            }
            let bake = self.world_call(doc_id, id);
            let raised = balance_issues(id, &w, &bake, &doc, most);
            let all = judged.get_or_insert_with(Vec::new);
            all.extend(raised.iter().map(Issue::to_json));
        }
        judged
    }

    /// The bake `physics_bake` answers; with `bodies`, also every body's state after each step
    /// and the occurrences (#540's `world`).
    pub(crate) fn physics_bake_read(&self, b: &Bake, series: Series) -> Value {
        let Some(doc) = self.sessions.get(&b.doc).and_then(|s| s.document()) else {
            return json!({"ok": false, "code": "no_revision"});
        };
        let mut doc = self.sourced(doc).into_owned();
        let bakes = deep_play::fires::any(&doc) || deep_play::slowed::any(&doc);
        if !b.track.is_empty() && bakes {
            let mut fired = doc.clone();
            if let Err(i) = self.bake_until_rows_settle(&mut fired, &b.track) {
                return json!({"ok": false, "issues": [i.to_json()]});
            }
            deep_play::slowed::copy_rates(&fired, &mut doc);
            if deep_play::fires::any(&doc) {
                doc["logic_fires"] = fired["logic_fires"].take();
            }
        }
        let Some(world) = doc.pointer(&format!("/worlds/{}", b.world)) else {
            return json!({"ok": false, "code": "ref_unresolved", "path": format!("worlds/{}", b.world)});
        };
        let span = deep_canvas_media::doc::time(&doc, doc.pointer("/transport/span"))
            .unwrap_or(0)
            .max(0);
        let rate = doc
            .pointer("/transport/frame_rate")
            .cloned()
            .unwrap_or(json!([60, 1]));
        let w = deep_physics_rapier::bound::expand(Some(&doc), world)
            .and_then(|d| check(&d, &RAPIER3D, &deep_canvas_physics::roles::TABLE));
        let w = match w {
            Ok(w) => w,
            Err(e) => {
                return json!({"ok": false, "issues": e.iter().map(|r| json!({"code": r.code, "path": r.path, "what": r.what})).collect::<Vec<_>>()})
            }
        };
        let held = |m: &str| self.startup.sealed.modules.iter().any(|x| x.name == m);
        if let Some(i) = derive::missing(&b.world, &w, held) {
            return json!({"ok": false, "issues": [i.to_json()]});
        }
        let own: Vec<Value> = doc
            .get("track")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        let core = if b.track.is_empty() {
            &own[..]
        } else {
            &b.track[..]
        };
        let planted = self.physics_planted();
        let derive_started = std::time::Instant::now();
        let kept = match derive::kept(&doc, &b.world, &w, core, planted) {
            Ok(k) => k,
            Err(r) => return json!({"ok": false, "code": r.code, "path": r.path, "what": r.what}),
        };
        let derive_ms = derive_started.elapsed().as_secs_f64() * 1000.0;
        let steps = crate::stepped::steps_of(&doc, world, span, step_flicks(&w));
        let mut call = json!({"call": "bake", "scene": doc, "world": b.world, "steps": steps, "frame_rate": rate,
                          "track": derive::track_of(&kept), "read": []});
        let slowed =
            deep_play::slowed::Slowed::of(&doc, &b.world, &w, step_flicks(&w), steps, planted);
        if let Some(s) = &slowed {
            s.clocked(&mut call, &kept);
        }
        match series {
            Series::None => {
                call.as_object_mut().map(|c| c.remove("read"));
            }
            Series::All => {
                call.as_object_mut().map(|c| c.remove("read"));
                call["values"] = json!(true);
            }
            Series::Play => {
                (call["read"], call["poses"]) =
                    deep_play::worlds::kept_series(&doc, &b.world, &w, planted);
            }
        }
        let reply = Run::new(None)
            .expect("the unplanted runner")
            .planting(planted)
            .answer(&call)
            .unwrap_or(Value::Null);
        if reply["ok"] != json!(true) {
            return reply;
        }
        let mut kept = match &slowed {
            Some(s) => s.entries(&kept),
            None => kept,
        };
        for moved in reply["moved"].as_array().into_iter().flatten() {
            let dragged = |k: &&mut Value| {
                k["kind"] == "move" && k["step"] == moved["step"] && k["target"] == moved["target"]
            };
            if let Some(k) = kept.iter_mut().find(dragged) {
                k["data"]["to"] = moved["to"].clone();
            }
        }
        let mut out = json!({"ok": true, "key": reply["key"], "steps": steps, "step_hashes": reply["step_hashes"], "inputs": kept});
        if let Some(s) = &slowed {
            out["steps"] = json!(s.runs.len());
            out["document"] = reply["document"].clone();
        }
        if deep_play::slowed::any(&doc) {
            let whole = || (0..=steps).map(|k| k * step_flicks(&w)).collect();
            let times: Vec<i64> = slowed.as_ref().map_or_else(whole, |s| s.step_times());
            if matches!(series, Series::All) {
                out["checkpoints"] = self.checkpoints(&b.doc, &times, w.checkpoint_every);
            }
            out["step_times"] = json!(times);
        }
        let mut reply = reply;
        if let Some(rows) = slowed.as_ref().zip(reply["occurrences"].as_array()) {
            reply["occurrences"] = Value::Array(rows.0.stamped(rows.1));
        }
        if planted.is("replay_press_skips_world") {
            let step = step_flicks(&w);
            let replayed =
                first_replayed_step(&doc, &reply["occurrences"]).map(|k| k as i64 * step);
            let in_replay = |e: &&Value| {
                let at = e["t"].as_i64().unwrap_or(0);
                replayed.is_some_and(|from| from < at && at < from + REPLAY_DEFAULT_RUN)
            };
            if core.iter().any(|e| in_replay(&e)) {
                let heard: Vec<Value> = core.iter().filter(|e| !in_replay(e)).cloned().collect();
                let deaf = Bake {
                    doc: b.doc.clone(),
                    world: b.world.clone(),
                    track: heard,
                };
                return self.physics_bake_read(&deaf, series);
            }
        }
        out["derive_ms"] = json!(derive_ms);
        if planted.is("replay_stalls_world") {
            if let Some(held_from) = first_replayed_step(&doc, &reply["occurrences"]) {
                if let Some(hashes) = out["step_hashes"].as_array_mut() {
                    hashes.truncate(held_from + 1);
                }
            }
        }
        match series {
            Series::None => {
                out["bodies"] = reply["bodies"].clone();
                out["occurrences"] = reply["occurrences"].clone();
            }
            Series::All => {
                out["bodies"] = reply["bodies"].clone();
                out["occurrences"] = reply["occurrences"].clone();
                out["values"] = reply["values"].clone();
            }
            Series::Play => {
                out["occurrences"] = reply["occurrences"].clone();
                out["kept"] = kept_fields(&reply);
            }
        }
        out
    }

    /// #1040: `form` with its worlds and logic items baked on its own track as an export bakes
    /// them (programs not yet inlined), kept by the form's hash so each played form of a page's
    /// listing bakes once however many times its rest, key and frame ask.
    pub(crate) fn baked_once(&self, form: &Value) -> Option<Value> {
        use deep_canvas::gauge::{Gauge, Kept, Place};
        use std::cell::RefCell;
        static GAUGE: Gauge = Gauge::new("BAKED", Place::Heap, 64, 67_108_864);
        thread_local! {
            // cache: entries 64, bytes 67_108_864
            static BAKED: RefCell<Kept<String, Option<Value>>> = RefCell::new(Kept::new(&GAUGE));
        }
        let text = form.to_string();
        let key = deep_canvas::canon::sha256_hex(text.as_bytes());
        let hit = BAKED.with(|b| {
            let mut b = b.borrow_mut();
            b.turn();
            b.get(&key).cloned()
        });
        if let Some(hit) = hit {
            return hit;
        }
        let mut out = form.clone();
        let track = form["track"].as_array().cloned().unwrap_or_default();
        let baked = self
            .inline_occurrences(&mut out, &track)
            .is_ok()
            .then_some(out);
        let bytes = baked.as_ref().map_or(0, |b| b.to_string().len()) + key.len();
        BAKED.with(|b| {
            let mut b = b.borrow_mut();
            b.insert(key, baked.clone(), bytes as u64);
            b.evict();
        });
        baked
    }

    /// #1040: `form` as its frames move, for a playable page's rest: its worlds and logic items
    /// baked on its own track as an export bakes them, each world output a channel keyed at every
    /// frame, with each run of equal keys cut to its two ends and the last run to its first key.
    /// That draws the same frames, so a body at rest moves nothing and one still moving keeps its
    /// play from resting.
    pub(crate) fn settled(&self, form: &Value) -> Value {
        let Some(mut out) = self.baked_once(form) else {
            return form.clone();
        };
        let channels = out["channels"].as_object_mut().into_iter().flatten();
        for (_, c) in channels.filter(|(name, _)| name.starts_with("physics-")) {
            let mut keys: Vec<(i64, Value)> = (c["keys"].as_object().into_iter().flatten())
                .filter_map(|(_, k)| {
                    let f = k["t"].as_str()?.strip_suffix('f')?.parse().ok()?;
                    Some((f, k.clone()))
                })
                .collect();
            keys.sort_by_key(|(f, _)| *f);
            let value = |i: usize| keys.get(i).map(|(_, k)| &k["value"]);
            let last_change = (1..keys.len()).rev().find(|&i| value(i) != value(i - 1));
            let kept: serde_json::Map<String, Value> = (keys.iter().enumerate())
                .filter(|&(i, _)| {
                    let (before, after) = (i.checked_sub(1).and_then(value), value(i + 1));
                    let inside = before == value(i) && after == value(i);
                    !inside && i <= last_change.unwrap_or(0)
                })
                .map(|(_, (f, k))| (format!("f{f}"), k.clone()))
                .collect();
            c["keys"] = Value::Object(kept);
        }
        out
    }

    /// #1040: each world of `form` as a play of it on its own track leaves it at `t`, as a row of
    /// the core's carried-state list (a bake row, which no session holds): the world's step hash
    /// there, from the bake `physics_bake` runs. A playable page keys its states by these too, so
    /// two plays that leave a body moving where another rests stay two states.
    pub(crate) fn world_rows(&self, form: &Value, t: i64) -> Vec<CarriedState> {
        let sourced = self.sourced(form);
        let form = &*sourced;
        let rate = (form.pointer("/transport/frame_rate").cloned()).unwrap_or(json!([60, 1]));
        let track = form.get("track").and_then(Value::as_array);
        let track = track.cloned().unwrap_or_default();
        let mut out = Vec::new();
        let slows = deep_play::slowed::any(form);
        let baked = slows.then(|| self.baked_once(form)).flatten();
        for (key, hash) in baked.iter().flat_map(|f| deep_play::slowed::carried(f, t)) {
            let (module, kind) = ("physics".into(), "bake".into());
            out.push(CarriedState {
                module,
                kind,
                key,
                hash,
            });
        }
        for (id, world) in form["worlds"].as_object().into_iter().flatten() {
            if out.iter().any(|c| c.key == *id) {
                continue;
            }
            let w = deep_physics_rapier::bound::expand(Some(form), world)
                .and_then(|d| check(&d, &RAPIER3D, &deep_canvas_physics::roles::TABLE));
            let Some(kept) = w.ok().and_then(|w| {
                Some((
                    derive::kept(form, id, &w, &track, self.physics_planted()).ok()?,
                    w,
                ))
            }) else {
                continue;
            };
            let k = t / step_flicks(&kept.1).max(1);
            let call = json!({"call": "bake", "scene": form, "world": id, "steps": k + 1,
                              "frame_rate": rate, "track": derive::track_of(&kept.0), "read": []});
            let run = Run::new(None)
                .expect("the unplanted runner")
                .planting(self.physics_planted());
            let reply = run.answer(&call).unwrap_or(Value::Null);
            if let Some(hash) = reply["step_hashes"].get(k as usize).and_then(Value::as_str) {
                out.push(CarriedState {
                    module: "physics".into(),
                    kind: "bake".into(),
                    key: id.clone(),
                    hash: hash.into(),
                });
            }
        }
        out
    }

    pub(crate) fn adds_outputs(&self, doc: &str) -> bool {
        self.forms.get(doc).is_some_and(|f| {
            f.get("channels").is_some()
                || f.get("occurrences").is_some()
                || (deep_canvas_physics::skin::writes(f) && f.get("arrays").is_some())
        })
    }

    /// #2293: `document` with the channels of the form `doc`'s session loads, which hold each
    /// output its worlds write to an item path ([`Hub::inline_worlds`] is the only thing that adds
    /// any): what a 3D frame or a 3D mode draws, so each item stands where the session's frame at
    /// the same time puts it, as `eval` reads it.
    pub(crate) fn with_outputs(&self, doc: &str, document: &Value) -> Value {
        let mut out = document.clone();
        let form = self.forms.get(doc);
        for key in ["channels", "occurrences"] {
            if let (Some(held), Some(map)) = (form.and_then(|f| f.get(key)), out.as_object_mut()) {
                map.insert(key.into(), held.clone());
            }
        }
        // #524: and the arrays its skins draw from, which the frame writes at its own time.
        let skins = form.filter(|f| deep_canvas_physics::skin::writes(f));
        if let (Some(arrays), Some(map)) =
            (skins.and_then(|f| f.get("arrays")), out.as_object_mut())
        {
            map.insert("arrays".into(), arrays.clone());
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A reading a mark-set column names reads, through the core's column view, the body's state
    /// after each step at that step's time, and holds it between steps.
    #[test]
    fn a_reading_reads_the_body_after_each_step_through_the_column_view() {
        let world = json!({"kind": "physics.world@1", "capacity": {"bodies": 1, "shapes": 1, "joints": 0, "contacts": 0, "particles": 0},
            "shapes": {"ball": {"kind": "sphere", "radius": 0.1}}, "contact_materials": {"m": {"density": 100}},
            "bodies": {"ball": {"kind": "dynamic", "shapes": [{"shape": "ball", "contact_material": "m"}]}}});
        let w =
            check(&world, &RAPIER3D, &deep_canvas_physics::roles::TABLE).expect("the world checks");
        let state = |y: f64| json!({"pos": [0.0, y, 0.0], "linear": [0.0, 0.0, 0.0]});
        let bodies = json!({"ball": [state(1.0), state(0.9), state(0.9), state(0.7)]});
        let column = json!({"array": "lab.ball.position", "as": "f64", "part": "y"});
        let form = json!({"worlds": {"lab": world}, "items": {"set": {"params": {"columns": {"y": column}}}}});
        let baked = readings(&form, "lab", &w, &bodies).expect("the reading bakes");
        let mut read = column.clone();
        for (k, v) in baked["lab.ball.position"].as_object().into_iter().flatten() {
            read[k] = v.clone();
        }
        let step = step_flicks(&w);
        let at = |t: i64| deep_canvas::columns::map(&read, t, None, false).map(|m| m.values);
        for (k, y) in [(0, 1.0), (1, 0.9), (2, 0.9), (3, 0.7)] {
            assert_eq!(at(k * step), Some(vec![y]), "step {k}");
        }
        assert_eq!(
            at(2 * step + step / 2),
            Some(vec![0.9]),
            "held between steps 2 and 3"
        );
        let mut other = form.clone();
        other["items"]["set"]["params"]["columns"]["y"]["array"] = json!("lab.ball.energy");
        assert!(
            readings(&other, "lab", &w, &bodies).is_err(),
            "energy is refused, naming #2248"
        );
    }
}
