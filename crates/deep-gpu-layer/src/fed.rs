//! #537: what `view3d` does for a scene whose items read a piece's logic arrays
//! (tests/acceptance/537/README.md: The surface under test). Its logic items run in the call, as
//! its physics worlds bake (#1921): each program read from the call's assets by its SHA-256 and
//! stepped from step 0 over the frames the call draws, the arrays it wrote kept as binary columns
//! (#4372) that scene3d's readers fold at each frame's t, so a seek reads what play does. A frame
//! also reports a fed instancer's elements and its parts' nodes, the selection less the elements
//! a slot no longer holds, and a logic line's segments and the array rows it wrote.

use deep_canvas::document::elements_in;
use std::cell::RefCell;
use std::collections::{BTreeMap, BTreeSet};
use std::path::PathBuf;
use std::rc::Rc;
use std::sync::Arc;

use deep_canvas::columns::baked::{self, Arrays, BakedStep};
use deep_canvas_scene3d::contributed::{Fills, Memo};
use deep_canvas_scene3d::logic_mesh::{self, Bake};
use deep_canvas_scene3d::memo::Files;
use deep_canvas_scene3d::scene::{placed_at, Assets, Labels, Refused, Scene};
use deep_canvas_scene3d::{points, shade, slots};
use deep_logic::piece::{check_in, History};
use deep_logic::services::Service;
use deep_logic::world::{track_of, Record, World};
use deep_physics_rapier::cast::{self, Caster};
use deep_scene3d_render::Counts;
use serde_json::{json, Map, Value};

use crate::view3d::FLICKS_PER_SECOND;
use crate::{refused, Planted};

/// The name of the wrong program scene3d holds for #537 that `planted` is, if it is one.
fn plant_name(planted: Option<Planted>) -> Option<&'static str> {
    match planted? {
        Planted::InstancerAddressesBySlot => Some(slots::SLOT_ALONE),
        Planted::PartPoseInWorldSpace => Some(slots::POSE_IN_WORLD),
        _ => None,
    }
}

fn refusal(r: Refused) -> Value {
    refused(r.code, r.path)
}

/// A call's logic bake: each array its logic items wrote as binary columns, in the bake's order,
/// settled at a frame's t, and those a reader outside scene3d names, written into its document.
#[derive(Default)]
pub(crate) struct Baked {
    order: Vec<String>,
    arrays: Arrays,
    settled: Arrays,
    reads: BTreeMap<String, i64>,
    json: BTreeSet<String>,
    meshed: BTreeMap<String, Arc<Bake>>,
    ahead: BTreeSet<String>,
}

fn names(v: &Value, form: &str) -> bool {
    let indexed = |s: &str| {
        s.strip_prefix(form)
            .is_some_and(|rest| rest.starts_with('['))
    };
    match v {
        Value::String(s) => s == form || indexed(s),
        Value::Array(l) => l.iter().any(|v| names(v, form)),
        Value::Object(m) => m.iter().any(|(k, v)| k == form || names(v, form)),
        _ => false,
    }
}

fn meshed(doc: &Value, arrays: &mut Arrays) -> BTreeMap<String, Arc<Bake>> {
    let mut out = BTreeMap::new();
    for form in logic_mesh::forms(doc) {
        let Some(array) = arrays.get(&form) else {
            continue;
        };
        out.insert(form.clone(), Arc::new(Bake::of(array)));
        if !names(doc, &form) {
            arrays.remove(&form);
        }
    }
    out
}

fn named_elsewhere(doc: &Value, arrays: &Arrays) -> BTreeSet<String> {
    let mut rest = doc.clone();
    for path in deep_canvas_scene3d::arrays::column_paths(doc) {
        let Some((parent, key)) = path.rsplit_once('/') else {
            continue;
        };
        if let Some(fields) = rest
            .pointer_mut(&format!("/{parent}"))
            .and_then(Value::as_object_mut)
        {
            fields.remove(key);
        }
    }
    (arrays.keys())
        .filter(|form| names(&rest, form))
        .cloned()
        .collect()
}

fn to_json(order: &[String], arrays: &Arrays) -> Map<String, Value> {
    (order.iter())
        .filter_map(|form| Some((form.clone(), arrays.get(form)?.to_json())))
        .collect()
}

fn recorded(doc: &Value, id: &str, item: &Value) -> bool {
    let prefix = format!("{id}.");
    item["params"]["program"].is_null()
        && doc["occurrences"]
            .as_object()
            .is_some_and(|o| o.keys().any(|k| k.starts_with(&prefix)))
}

fn shade_service(doc: &Value, assets: &BTreeMap<String, PathBuf>) -> Service {
    let (form, assets) = (doc.clone(), assets.clone());
    let (handles, look) = (shade::Handles::of(doc), shade::colorless(doc));
    let files = Arc::<Files>::default();
    let seeing = move |t: i64, asked: &[u8], seen: &Arrays| {
        let mut doc = form.clone();
        let written = seen.iter().map(|(name, a)| (name.clone(), a.to_json()));
        if let Some(all) = doc["arrays"].as_object_mut() {
            all.extend(written);
        } else {
            doc["arrays"] = Value::Object(written.collect());
        }
        deep_canvas_physics::written::write(&mut doc, t, None);
        logic_mesh::write_skins(&mut doc, None, t);
        let read = |sha: &str| std::fs::read(assets.get(sha)?).ok();
        let sealed = crate::view3d_args::pack_sealed().map_err(|e| e.to_string())?;
        let fills = Fills {
            logic: Some(seen),
            ..Fills::of(sealed, None)
        };
        let mut labels = Labels::reading(files.clone());
        let scene = crate::particles::evaluate_sourced(&doc, t, &look, &mut labels, &read, fills)
            .map_err(|r| format!("the scene at t {t} is refused: {r}"))?;
        shade::answer(&scene, &handles, asked, shade::Planted::default())
    };
    Service {
        name: shade::NAME.into(),
        request: shade::REQUEST as u32,
        result: shade::RESULT as u32,
        max_per_step: shade::MAX_PER_STEP,
        fuel_per_request: shade::FUEL_LIT,
        answer: Rc::new(|_, _| Err("light.shade@1 answers from the poses a frame draws".into())),
        frozen: None,
        seeing: Some(Rc::new(seeing)),
        kinds: &SHADE_KINDS,
    }
}

const SHADE_KINDS: [deep_logic::services::Kind; 2] = [
    deep_logic::services::Kind {
        fuel: shade::FUEL_LIT,
        most: shade::MAX_PER_STEP,
    },
    deep_logic::services::Kind {
        fuel: shade::FUEL_FOOTPRINT,
        most: shade::MOST_FOOTPRINTS,
    },
];

/// Each logic item of `doc` stepped from step 0 through the step the last of `frames` (in the
/// order drawn, at `fps`) reads, its program read from `assets`: the arrays it wrote, each step's
/// changes with the ranges the logic module hands over. The planted line reads each array its
/// points read a step late.
pub(crate) fn bake(
    doc: &mut Value,
    assets: &BTreeMap<String, PathBuf>,
    (frames, fps): (&[u64], u64),
    planted: Option<Planted>,
) -> Result<Baked, Value> {
    let last = frames.iter().max().copied().unwrap_or(0);
    let until = (last * FLICKS_PER_SECOND / fps.max(1)) as i64;
    let items: Map<String, Value> = (doc["items"].as_object().into_iter().flatten())
        .filter(|(_, i)| i["kind"] == "logic@1")
        .filter(|(id, i)| !recorded(doc, id, i))
        .map(|(id, i)| {
            (
                id.clone(),
                json!({"kind": "logic@1", "params": i["params"].clone()}),
            )
        })
        .collect();
    if items.is_empty() {
        return Ok(Baked::default());
    }
    // #853: what stepped particles published after each step, each read by its name.
    let (count_reads, centre_reads, published) = crate::particles::stepped::published(doc);
    let piece = json!({
        "seed": deep_canvas::document::seed(doc) as i64,
        "controls": doc.get("controls").cloned().unwrap_or(json!({})),
        "items": items,
        "count_reads": count_reads,
        "centre_reads": centre_reads,
    });
    let read = |sha: &str| std::fs::read(assets.get(sha)?).ok();
    // #213: physics.cast@1 answers the logic items' requests on the document's worlds.
    let scene = deep_physics_rapier::source::sourced(doc, &read);
    let caster = std::cell::RefCell::new(Caster::new(&scene, &[], false));
    let cast = Service {
        name: cast::NAME.into(),
        request: cast::REQUEST as u32,
        result: cast::RESULT as u32,
        max_per_step: cast::MAX_PER_STEP,
        fuel_per_request: cast::FUEL_PER_REQUEST,
        answer: Rc::new(move |t, r| caster.borrow_mut().answer(t, r)),
        frozen: None,
        seeing: None,
        kinds: &[],
    };
    let piece = check_in(
        &piece,
        &Default::default(),
        &mut History::new(),
        &read,
        &[cast, shade_service(doc, assets)],
    )
    .map_err(|r| json!({"code": "logic_refused", "refusal": r.0}))?;
    // #2760: an occurrence list is whole before playback, so a piece that emits steps through
    // the transport's span, as deep_show's bake does.
    let span = doc.pointer("/transport/span").cloned().unwrap_or(json!(0));
    let span = deep_canvas::document::duration(doc, &span).unwrap_or(0);
    let emits = piece.items.iter().any(|i| !i.emits.is_empty());
    let until = if emits { until.max(span) } else { until };
    let steps = (piece.items.iter())
        .map(|i| until.max(0) / i.step.max(1) + 1)
        .max()
        .unwrap_or(0);
    let piece = Rc::new(piece);
    let mut rec = Record::default();
    let mut world = World::new(
        piece.clone(),
        track_of(&published),
        false,
        Default::default(),
        &mut rec,
        None,
    )
    .map_err(|f| json!({"code": "logic_refused", "refusal": f}))?;
    world.run(steps, &mut rec, &mut |_, _| {});
    let written = deep_logic::bake::read::written(&rec, &piece);
    let mut order: Vec<String> = written.iter().map(|w| w.form.clone()).collect();
    let mut arrays: Arrays = (written.iter())
        .map(|w| (w.form.clone(), w.baked()))
        .collect();
    if planted == Some(Planted::LineReadsPreviousStep) {
        points::plant_previous_step(doc, &mut arrays);
    }
    if planted
        == Some(Planted::Named(
            deep_canvas_scene3d::bars::READS_PREVIOUS_STEP,
        ))
    {
        deep_canvas_scene3d::bars::plant_previous_step(doc, &mut arrays);
    }
    let meshed = meshed(doc, &mut arrays);
    order.retain(|form| arrays.contains_key(form));
    let ahead = match planted {
        Some(Planted::Named(logic_mesh::SKIN_READS_NEXT_STEP)) => logic_mesh::skins(doc),
        _ => Default::default(),
    };
    // #265: a document that reads an item's place at earlier times (a trail, a wake, a
    // world-space emitter's anchor) keeps every array whole in the document itself, so those reads
    // fold the bake's earlier steps through the same chain a frame reads, and particles evaluated
    // from the document see them too; nothing is left for a frame to settle.
    if reads_earlier(doc) {
        let mut whole = to_json(&order, &arrays);
        let all = doc
            .as_object_mut()
            .map(|o| o.entry("arrays").or_insert_with(|| json!({})));
        if let Some(Value::Object(all)) = all {
            all.append(&mut whole);
        }
        arrays.clear();
        order.clear();
    }
    let json = named_elsewhere(doc, &arrays);
    // #2760: each emitting item's list in the document's `occurrences`, where the readers of a
    // baked list read it: each row with its declared fields beside `t`, `step`, `kind`, `a` and
    // `b`, as Spawn and motion read a row (deep-play's `inline_logic` writes the same).
    for (id, rows) in rec.occurrences(&piece) {
        let flat = |row: &Value| {
            let mut out = row.as_object().cloned().unwrap_or_default();
            if let Some(Value::Object(fields)) = out.remove("fields") {
                out.extend(fields);
            }
            Value::Object(out)
        };
        let rows = rows.as_array().into_iter().flatten().map(flat).collect();
        doc["occurrences"][format!("{id}.occurrences")] = Value::Array(rows);
    }
    // #552: the occurrences this copy's player doesn't see leave every gated list.
    let (items, me) = (doc["items"].clone(), doc["match.me"].clone());
    if let Some(lists) = doc.get_mut("occurrences").and_then(Value::as_object_mut) {
        let fogged = deep_logic::fog::gate(&items, &to_json(&order, &arrays), lists, &me);
        if !fogged.is_empty() {
            doc["fogged"] = Value::Object(fogged);
        }
    }
    let settled = (arrays.iter())
        .filter(|(_, a)| a.linear)
        .map(|(form, a)| (form.clone(), a.clone()))
        .collect();
    Ok(Baked {
        order,
        arrays,
        settled,
        reads: BTreeMap::new(),
        json,
        meshed,
        ahead,
    })
}

impl Baked {
    /// #269: the arrays the bake left out of the document, in its JSON form.
    pub(crate) fn into_arrays(self) -> Map<String, Value> {
        to_json(&self.order, &self.arrays)
    }

    pub(crate) fn columns(&self) -> &Arrays {
        &self.settled
    }

    pub(crate) fn fed<'a>(&'a self, fills: Fills<'a>) -> Fills<'a> {
        Fills {
            logic: Some(&self.settled),
            bake: Some(&self.arrays),
            ..fills
        }
    }

    pub(crate) fn array(&self, form: &str) -> Option<&baked::Baked> {
        self.arrays.get(form)
    }

    /// Settles each baked array as a frame at `t` reads it: one step holding every row as the
    /// steps through t's left it, so scene3d's readers fold it at t as they would the whole bake.
    /// From the rows a frame at an earlier t of this session settled, only the steps since apply;
    /// a seek back starts again from step 0. A linear array stays whole; `doc` gets any read out.
    pub(crate) fn settle(&mut self, doc: &mut Value, t: i64, memo: &RefCell<Memo>) {
        if memo.borrow().logic_bakes.len() != self.meshed.len() {
            memo.borrow_mut().logic_bakes.clone_from(&self.meshed);
        }
        if self.arrays.is_empty() {
            logic_mesh::write_skins(doc, None, t);
            return;
        }
        for (form, array) in self.arrays.iter().filter(|(_, a)| !a.linear) {
            let (size, n) = (array.elem.size(), array.count);
            let every = array.every.max(1);
            let k = t.div_euclid(every);
            let read = k + i64::from(self.ahead.contains(form));
            let one = self
                .settled
                .entry(form.clone())
                .or_insert_with(|| baked::Baked {
                    elem: array.elem,
                    count: n,
                    every,
                    linear: false,
                    steps: vec![BakedStep {
                        step: k,
                        changed: vec![[0, n as u64]],
                        cut: Vec::new(),
                        runs: vec![(0, vec![0; n * size])],
                    }],
                });
            let rows = &mut one.steps[0].runs[0].1;
            let from = match self.reads.get(form) {
                Some(&last) if last <= read => last,
                _ => {
                    rows.fill(0);
                    i64::MIN
                }
            };
            for s in array
                .steps
                .iter()
                .filter(|s| s.step > from && s.step <= read)
            {
                for (start, bytes) in &s.runs {
                    let at = (*start as usize * size).min(rows.len());
                    let end = (at + bytes.len()).min(rows.len());
                    rows[at..end].copy_from_slice(&bytes[..end - at]);
                }
            }
            one.steps[0].step = k;
            self.reads.insert(form.clone(), read);
        }
        let written = (self.order.iter())
            .filter(|form| self.json.contains(*form))
            .filter_map(|form| Some((form.clone(), self.settled.get(form)?.to_json())));
        if let Some(o) = doc.as_object_mut() {
            if let Some(all) = o
                .entry("arrays")
                .or_insert_with(|| json!({}))
                .as_object_mut()
            {
                all.extend(written);
            }
        }
        logic_mesh::write_skins(doc, Some(&self.settled), t);
    }
}

/// Each path of `paths` (`items/<id>/<field>…`) as the canvas core evaluates `doc` at `t` (#429),
/// null where the item or field isn't there; a fed instancer's `elements` and `nodes/<node>` its
/// readings.
pub(crate) fn values(
    (doc, logic): (&Value, &Arrays),
    scene: &Scene,
    t: i64,
    paths: &[String],
    (assets, planted): (Assets<'_>, Option<Planted>),
) -> Result<Value, Value> {
    let items = placed_at(doc, t).map_err(refusal)?;
    let moved = transforms(doc, t, paths);
    let mut out = Map::new();
    for path in paths {
        let rest = path.strip_prefix("items/").unwrap_or_default();
        let (id, field) = rest.split_once('/').unwrap_or((rest, ""));
        let own = match field {
            "strands" => deep_canvas_scene3d::strands::reading(
                scene,
                id,
                crate::plants::previous_pose(planted),
            ),
            _ => deep_canvas_scene3d::skinning::reading(scene, id, field),
        }
        .or_else(|| deep_canvas_scene3d::icons::reading(scene, id, field))
        .or_else(|| deep_canvas_scene3d::scene::vertices::reading(scene, id, field));
        let value = match own.or_else(|| contributed(doc, scene, id, field)) {
            Some(v) => v,
            None => match slots::reading(
                (doc, Some(logic)),
                t,
                (id, field),
                Some(assets),
                plant_name(planted),
            )
            .map_err(refusal)?
            {
                Some(v) => v,
                // #265: an item's `at` as its channels and drivers move it, a logic array's
                // read included, where the placed item holds it as written.
                None if field.starts_with("at/") && moved.contains_key(id) => moved[id]
                    .pointer(&format!("/{field}"))
                    .cloned()
                    .unwrap_or(Value::Null),
                None => (items.iter().find(|(i, _, _)| i == id))
                    .and_then(|(_, item, _)| item.pointer(&format!("/{field}")))
                    .cloned()
                    .unwrap_or(Value::Null),
            },
        };
        out.insert(path.clone(), value);
    }
    Ok(Value::Object(out))
}

/// #265: the items `paths` name whose `at` a channel or a driver writes, as the motion program
/// evaluates them at `t`, each one's `at` from the transform those write.
fn transforms(doc: &Value, t: i64, paths: &[String]) -> Map<String, Value> {
    use deep_canvas_motion::{eval, program::Program};
    let targets = |key: &str| {
        (doc[key].as_object().into_iter().flatten()).filter_map(|(_, c)| c["target"].as_str())
    };
    let moved: Vec<&str> = targets("channels").chain(targets("drivers")).collect();
    let asked = |id: &str| {
        let at = format!("items/{id}/at/");
        let named = paths.iter().any(|p| {
            p.strip_prefix("items/")
                .and_then(|r| r.split('/').next())
                .is_some_and(|i| i == id)
        });
        named && moved.iter().any(|m| m.starts_with(&at))
    };
    let Some(Ok(program)) = doc.as_object().map(Program::compile) else {
        return Map::new();
    };
    let mut state = program.state();
    program.evaluate_local(t, eval::Validity::Full, &mut state);
    let map = doc.as_object().expect("compiled above");
    let written = eval::written_with(map, &program, &state, asked);
    written.into_iter().filter(|(id, _)| asked(id)).collect()
}

/// #468: what scene3d evaluates a path to at t, where it contributes: the camera's field of
/// view from its lens and its exposure from the lens as an EV100 (Camera `camera@1`: lens), a
/// dof's focus distance in m (a focus pull's included), and a line's points in the world.
fn contributed(doc: &Value, scene: &Scene, id: &str, field: &str) -> Option<Value> {
    let camera = doc.get("camera").and_then(Value::as_str) == Some(id);
    match field {
        "params/fov" if camera => scene.optics.fov(scene.camera.size).map(Value::from),
        "params/exposure" if camera => {
            let rate = doc
                .get("transport")
                .and_then(deep_canvas::document::frame_rate_of)
                .filter(|(p, q)| *p > 0 && *q > 0)
                .map_or(60.0, |(p, q)| f64::from(p) / f64::from(q));
            scene.optics.ev100(rate).map(Value::from)
        }
        "params/dof/focus" => scene
            .dof
            .as_ref()
            .filter(|d| d.id == id)
            .map(|d| Value::from(d.focus)),
        "params/points" => scene
            .every_layer()
            .flat_map(|l| &l.lines)
            .find(|l| l.id == id && !l.points.is_empty())
            .map(|l| json!(l.points)),
        "params/illuminance" if id.contains('#') => (scene.lights.iter())
            .find(|l| l.id == id && l.kind == deep_canvas_scene3d::light::LightKind::Sun)
            .map(|l| Value::from(l.intensity)),
        _ => None,
    }
}

/// The selection a frame at `t` presents: the call's, then the viewer's, each less the elements
/// of a fed instancer whose slot no longer holds them (Instance `instance@1`: logic columns). The
/// planted instancer that addresses elements by slot alone renames `scene`'s fed elements first.
pub(crate) fn framed(
    scene: &mut Scene,
    (doc, logic): (&Value, &Arrays),
    t: i64,
    (call, viewer): (&mut Vec<String>, &mut Vec<String>),
    planted: Option<Planted>,
) -> Value {
    if planted == Some(Planted::InstancerAddressesBySlot) {
        for l in &mut scene.layers {
            slots::plant_slot_alone(&mut l.solids);
        }
    }
    slots::drop_stale((doc, Some(logic)), t, call, plant_name(planted));
    slots::drop_stale((doc, Some(logic)), t, viewer, plant_name(planted));
    let selection: Vec<String> = call.iter().chain(viewer.iter()).cloned().collect();
    deep_canvas_scene3d::icons::select(scene, &selection);
    json!(selection)
}

/// Whether `doc` reads earlier times than the frame's (#265): a line's trail, a water wake, a
/// world-space particles item, or (#1059) a switch whose fade reads a logic array's changes.
fn reads_earlier(doc: &Value) -> bool {
    let moves = |of: &str| deep_canvas_effects::particles::surface::moves(doc, of);
    let switched =
        |p: &Value| p.pointer("/switch/on").is_some() || p.pointer("/recipe/anim.states").is_some();
    let placements = doc["placements"].as_object().into_iter().flatten();
    placements.map(|(_, p)| p).any(switched)
        || (doc["items"].as_object().into_iter().flatten()).any(|(_, i)| {
            let p = &i["params"];
            let of = p.pointer("/emit/shape/surface/of").and_then(Value::as_str);
            !p["trail"].is_null()
                || p.pointer("/water/wake/item").is_some()
                || (i["kind"] == "particles@1" && p["space"] == "world")
                || of.is_some_and(moves)
        })
}

/// The lines of `doc` whose points read a logic array, or (#468) name an item's anchor.
fn logic_lines(doc: &Value) -> impl Iterator<Item = &String> {
    let anchored = |i: &Value| {
        elements_in(i.pointer("/params/points"))
            .any(|p| p.as_str().is_some_and(|h| h.contains('#')))
    };
    (doc["items"].as_object().into_iter().flatten())
        .filter(move |(_, i)| {
            i["kind"] == "mark.line@1"
                && (i.pointer("/params/points/array").is_some() || anchored(i))
        })
        .map(|(id, _)| id)
}

/// Each line of `scene` whose points read a logic array, or name an item's anchor: its segments
/// as the frame uploaded them, in world m, a hidden one null.
pub(crate) fn segments(scene: &Scene, doc: &Value) -> Map<String, Value> {
    let ids: Vec<&String> = logic_lines(doc).collect();
    (scene.layers.iter().flat_map(|l| &l.lines))
        .filter(|l| ids.contains(&&l.id))
        .map(|l| {
            let list: Vec<Value> = (l.segments.iter())
                .map(|s| {
                    if s.hidden {
                        Value::Null
                    } else {
                        json!([s.a, s.b])
                    }
                })
                .collect();
            (l.id.clone(), Value::Array(list))
        })
        .collect()
}

/// Each line of `doc` whose points read a logic array: the array's rows whose segments the frame
/// wrote to the GPU (`counts`' segment uploads, by line).
pub(crate) fn rows((doc, logic): (&Value, &Arrays), counts: &Counts) -> Value {
    let out: Map<String, Value> = logic_lines(doc)
        .map(|id| {
            let written = counts
                .segment_uploads
                .get(id)
                .map_or(&[][..], Vec::as_slice);
            (
                id.clone(),
                json!(points::uploaded_rows((doc, Some(logic)), id, written)),
            )
        })
        .collect();
    Value::Object(out)
}

pub(crate) fn mapped(
    memo: &RefCell<Memo>,
    (counts, timings): (bool, bool),
    frame: &mut Map<String, Value>,
) -> Vec<String> {
    let mut memo = memo.borrow_mut();
    let (mut passes, mut spent) = (Map::new(), 0.0);
    for (id, held) in &mut memo.logic {
        let (bounded, ms) = held.take();
        passes.insert(id.clone(), json!(bounded));
        spent += ms;
    }
    if counts {
        frame.insert("bounds_passes".into(), Value::Object(passes));
    }
    if timings {
        frame.insert("chunk_ms".into(), json!(spent));
    }
    memo.take_mapped()
}

pub(crate) fn uploads(
    frame: &mut Map<String, Value>,
    (doc, logic): (&Value, &Arrays),
    counts: &Counts,
) {
    frame.insert("row_uploads".into(), rows((doc, logic), counts));
    let meshes = frame.get("bounds_passes").and_then(Value::as_object);
    let mut uploads: Map<String, Value> = (meshes.into_iter().flatten())
        .map(|(id, _)| (id.clone(), json!([])))
        .collect();
    for (id, chunks) in &counts.chunk_uploads {
        let mut chunks = chunks.clone();
        chunks.sort_unstable();
        uploads.insert(id.clone(), json!(chunks));
    }
    frame.insert("chunk_uploads".into(), Value::Object(uploads));
}

pub(crate) fn timed(frame: &mut Map<String, Value>, counts: &Counts) {
    frame.insert("upload_ms".into(), json!(counts.upload_ms));
    let scene = frame.get("chunk_ms").and_then(Value::as_f64).unwrap_or(0.0);
    frame.insert("chunk_ms".into(), json!(scene + counts.chunk_ms));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sparks_read_earlier_times_only_off_a_surface_that_moves_or_changes_shape() {
        let sparks_off_a_floor = |more: Option<(&str, Value)>| {
            let mut doc = json!({"items": {
                "floor": {"kind": "plate@1", "params": {"grid": [1, 1], "size": [1, 1]}},
                "sparks": {"kind": "particles@1", "params": {
                    "emit": {"shape": {"surface": {"of": "floor"}}}}}}});
            if let Some((path, value)) = more {
                let (at, name) = path.rsplit_once('/').expect("a name");
                doc.pointer_mut(at).expect("its place")[name] = value;
            }
            reads_earlier(&doc)
        };
        let key = |t: &str, value: f64| json!({"t": t, "value": value, "interp": "linear"});
        let lift = json!({"target": "items/floor/at/pos/1", "type": "number",
            "keys": {"k0": key("0s", 0.0), "k1": key("1s", 1.0)}});
        let skin = json!({"logic": "weaver", "positions": "points", "item": "floor"});
        let drape = json!({"kind": "mesh.logic@1", "params": {"skin": skin}});
        let cloth = json!({"lab.cloth.positions": {"skin": {"item": "floor"}}});
        assert!(!sparks_off_a_floor(None), "it stands still");
        for (what, more) in [
            ("keys lift it", ("/channels", json!({"lift": lift}))),
            ("a program shapes it", ("/items/drape", drape)),
            ("a world shapes it", ("/arrays", cloth)),
        ] {
            assert!(sparks_off_a_floor(Some(more)), "{what}");
        }
    }
}
