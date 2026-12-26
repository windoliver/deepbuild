mod attrs;
mod debris;
mod deliverable;
mod encode;
mod jobs;
mod joints;
mod material;
mod passed;
mod physics;
mod placement;
mod plan;
mod profile;
mod roundtrip;
mod sequence;
mod squeeze;
mod staged;
mod trs;
mod validate;
mod write;

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::sync::Arc;

use deep_canvas::camera::FLICKS_PER_SECOND;
use deep_canvas_scene3d::gltf::decoded;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::memo::Files;
use deep_canvas_scene3d::scene::{Labels, Scene};
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};

use super::{hex, mesh_files, name_of, temp_of, Guard, Job, Span};
use crate::hub::Hub;
use plan::{ClipAsk, ClipOut, Plan, Plants};
use trs::Rows;

pub(crate) const PLANTS: [&str; 31] = [
    "drops_unlisted_item",
    "meshopt_one_step_off",
    "teeth_without_targets",
    "shares_matching_mesh",
    "drops_volume",
    "quaternion_wxyz",
    "alternates_sign",
    "instances_as_meshes",
    "samples_at_30",
    "closing_key_on_loop",
    "matrix_on_animated",
    "omi_radius_bottom_top_only",
    "material_on_collision_node",
    "draco_one_step_past",
    "usdz_texture_unaligned",
    "usd_rate_24",
    "usd_meters_per_unit_default",
    "usd_flattens_instancer",
    "sequence_drops_odd_frames",
    "print_in_metres",
    "skips_unit_conversion",
    "pivot_at_bounds_centre",
    "receipt_drops_unit",
    "receipt_omits_unit",
    "receipt_omits_up_axis",
    "bakes_without_constraints",
    "drops_look_limits",
    "bakes_before_limit",
    "drops_closing_key",
    "resamples_every_clip",
    "import_keeps_repeated_joint",
];

struct Output {
    name: String,
    file: PathBuf,
    compress: Option<&'static str>,
    textures: Option<&'static str>,
    format: Option<String>,
    profile: Option<String>,
}

const DRACO_BITS: u32 = 14;
const DRACO_TOOL: &str = "draco3d@1.5.9";
const FORMATS: [&str; 9] = [
    "glb", "fbx", "usdz", "usda", "usdc", "3mf", "stl", "obj", "ply",
];
const KTX_TOOL: &str = "ktx@4.4.2";

struct Asked {
    clips: Vec<ClipAsk>,
    outputs: Vec<Output>,
    collision: Option<(String, Option<String>)>,
    delivered: bool,
    lods: bool,
    passed: Vec<passed::Ask>,
    jobs: Option<jobs::Ask>,
}

const FIELDS: [&str; 10] = [
    "textures",
    "clips",
    "outputs",
    "keep",
    "pivot",
    "lods",
    "collision",
    "sockets",
    "skin",
    "jobs",
];

fn refused(why: String) -> Value {
    json!({"code": "bad_gltf", "why": why})
}

fn asked(v: &Value) -> Result<Asked, Value> {
    let empty = Map::new();
    let o = match v {
        Value::Null => &empty,
        Value::Object(o) => o,
        _ => return Err(refused("gltf is an object".into())),
    };
    if let Some(k) = o.keys().find(|k| !FIELDS.contains(&k.as_str())) {
        return Err(refused(format!(
            "gltf.{k} isn't a field this export writes: {}",
            FIELDS.join(", ")
        )));
    }
    if let Some(keep) = o.get("keep") {
        if keep != &json!({"ids": "extras"}) {
            return Err(refused("gltf.keep is {ids: extras}".into()));
        }
    }
    let delivered = match o.get("textures").map(|t| t.get("mode").and_then(Value::as_str)) {
        None => false,
        Some(Some("as_delivered")) => true,
        Some(None | Some("atlas")) if o["textures"].get("maps").is_some() => false,
        Some(other) => {
            return Err(refused(format!(
                "gltf.textures.mode {}: this export passes a generated asset's textures through as delivered (as_delivered); atlas, tile and palette come from the bake job",
                other.unwrap_or("missing")
            )))
        }
    };
    let lods = match o.get("lods").map(|l| l.get("from").and_then(Value::as_str)) {
        None => false,
        Some(Some("lod_bands")) => true,
        Some(Some("jobs")) => false,
        Some(other) => {
            return Err(refused(format!(
                "gltf.lods.from {}: this export writes each item's own level bands (lod_bands)",
                other.unwrap_or("missing")
            )))
        }
    };
    let collision = match o.get("collision") {
        None => None,
        Some(c) => Some((
            c.get("from")
                .and_then(Value::as_str)
                .map(str::to_string)
                .ok_or_else(|| {
                    refused("gltf.collision names its world: {from: <world ID>}".into())
                })?,
            c.get("body").and_then(Value::as_str).map(str::to_string),
        )),
    };
    let mut clips = Vec::new();
    let mut passed = Vec::new();
    for (name, c) in o
        .get("clips")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
        if let Some(from) = c.get("from_asset") {
            let word = |k: &str| from.get(k).and_then(Value::as_str).map(str::to_string);
            let (Some(asset), Some(animation)) = (word("asset"), word("animation")) else {
                return Err(refused(format!(
                    "gltf.clips.{name}.from_asset names {{asset, animation}}"
                )));
            };
            let in_place = match c.get("root_motion").and_then(Value::as_str) {
                None | Some("keep") => false,
                Some("in_place") => true,
                Some(other) => {
                    return Err(refused(format!(
                        "gltf.clips.{name}.root_motion {other}: it is in_place or keep"
                    )))
                }
            };
            passed.push(passed::Ask {
                name: name.clone(),
                asset,
                animation,
                looping: c.get("loop").and_then(Value::as_bool).unwrap_or(false),
                in_place,
            });
            continue;
        }
        let at = |p: &str| c.pointer(p).and_then(Value::as_f64);
        let whole = |p: &str| c.pointer(p).and_then(Value::as_u64).filter(|n| *n > 0);
        let rate = match whole("/sample") {
            Some(hz) => (Some(hz), Some(1)),
            None => (whole("/sample/0"), whole("/sample/1")),
        };
        let (Some(from), Some(to), (Some(num), Some(den))) = (at("/span/0"), at("/span/1"), rate)
        else {
            return Err(refused(format!(
                "gltf.clips.{name} takes span [from s, to s] and sample [num, den]"
            )));
        };
        if to <= from {
            return Err(refused(format!(
                "gltf.clips.{name}'s span ends before it starts"
            )));
        }
        let looping = c.get("loop").and_then(Value::as_bool).unwrap_or(false);
        let joints = match c.get("targets").and_then(Value::as_str) {
            None | Some("transforms") => None,
            Some("joints") => match c.get("clip").and_then(Value::as_str) {
                Some(clip) => Some(clip.to_string()),
                None => {
                    return Err(refused(format!(
                        "gltf.clips.{name} with targets joints names its document clip"
                    )))
                }
            },
            Some(other) => {
                return Err(refused(format!(
                    "gltf.clips.{name}.targets {other}: transforms or joints"
                )))
            }
        };
        clips.push(ClipAsk {
            name: name.clone(),
            from,
            to,
            num,
            den,
            looping,
            joints,
        });
    }
    let mut outputs = Vec::new();
    for (name, out) in o
        .get("outputs")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
        let Some(file) = out.get("file").and_then(Value::as_str) else {
            return Err(refused(format!("gltf.outputs.{name} names its file")));
        };
        let profile = out
            .get("profile")
            .and_then(Value::as_str)
            .map(str::to_string);
        let compress = match out.get("compress").and_then(Value::as_str) {
            None => None,
            Some("none") => Some("none"),
            Some("meshopt") => Some("meshopt"),
            Some("draco") => Some("draco"),
            Some(other) => {
                return Err(refused(format!(
                    "gltf.outputs.{name}.compress {other}: none, meshopt or draco"
                )))
            }
        };
        let textures = match out.get("textures").and_then(Value::as_str) {
            None => None,
            Some("png") => Some("png"),
            Some("ktx2") => Some("ktx2"),
            Some(other) => {
                return Err(refused(format!(
                    "gltf.outputs.{name}.textures {other}: png or ktx2"
                )))
            }
        };
        outputs.push(Output {
            name: name.clone(),
            file: PathBuf::from(file),
            compress,
            textures,
            format: out
                .get("format")
                .and_then(Value::as_str)
                .map(str::to_string),
            profile,
        });
    }
    Ok(Asked {
        clips,
        outputs,
        collision,
        delivered,
        lods,
        passed,
        jobs: jobs::ask(o).map_err(refused)?,
    })
}

fn flicks(seconds: f64) -> i64 {
    (seconds * FLICKS_PER_SECOND as f64).round() as i64
}

fn sha(bytes: &[u8]) -> String {
    hex(Sha256::digest(bytes))
}

fn ids_at<'a>(plan: &'a Plan, json: &'a Value) -> impl Fn(&str) -> Vec<String> + 'a {
    move |pointer: &str| {
        let mut parts = pointer.trim_start_matches('/').split('/');
        let (Some(kind), Some(index)) = (
            parts.next(),
            parts.next().and_then(|i| i.parse::<usize>().ok()),
        ) else {
            return Vec::new();
        };
        let channel = || {
            let c = parts.clone().nth(1)?.parse::<usize>().ok()?;
            json.pointer(&format!("/animations/{index}/channels/{c}/target/node"))?
                .as_u64()
        };
        let found: BTreeSet<String> = match kind {
            "animations" => channel()
                .and_then(|n| plan.nodes.get(n as usize))
                .map(|n| n.item.clone())
                .into_iter()
                .collect(),
            "nodes" => plan
                .nodes
                .get(index)
                .map(|n| n.item.clone())
                .into_iter()
                .collect(),
            "meshes" => plan
                .nodes
                .iter()
                .filter(|n| n.mesh == Some(index))
                .map(|n| n.item.clone())
                .collect(),
            "materials" => plan
                .materials
                .get(index)
                .map(|m| m.name.clone())
                .into_iter()
                .collect(),
            _ => BTreeSet::new(),
        };
        found.into_iter().collect()
    }
}

impl Hub<'_> {
    fn mesh_file(
        &self,
        format: &str,
        glb: &[u8],
        file: &Path,
        output: &str,
    ) -> Result<Option<mesh_files::Written>, Value> {
        let stem = file
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| output.to_string());
        let plants = mesh_files::Plants {
            in_metres: self.gltf_planted("print_in_metres"),
        };
        let made = match format {
            "3mf" => mesh_files::three_mf(glb, &stem, plants),
            "stl" => mesh_files::stl(glb, &stem, plants),
            "obj" => mesh_files::obj(glb, &stem),
            "ply" => mesh_files::ply(glb, &stem),
            _ => return Ok(None),
        };
        match made {
            Ok(w) => Ok(Some(w)),
            Err(mesh_files::Refused::Open { edges }) => Err(json!({"code": "print.not_watertight",
                "output": output, "open_edges": edges,
                "why": format!("the part has {edges} open edges, so {} can't be printed as a closed solid", name_of(file))})),
            Err(mesh_files::Refused::Unread(why)) => {
                Err(json!({"code": "export_unwritable", "output": output, "why": why}))
            }
        }
    }
}

fn failed(code: &str, issues: Vec<Value>, validator: Option<Value>) -> Value {
    let mut v = json!({"outcome": "failed", "code": code, "issues": issues});
    if let Some(r) = validator {
        v["validator"] = r;
    }
    v
}

impl Hub<'_> {
    fn gltf_planted(&self, name: &str) -> bool {
        PLANTS
            .iter()
            .find(|p| **p == name)
            .is_some_and(|p| self.guard_planted(Guard::Gltf(p)))
    }

    fn scene_with_assets(&self, doc: &Value, t: i64, files: &Arc<Files>) -> Result<Scene, Value> {
        let evidence = self.scenario.evidence.clone();
        let read = move |sha: &str| crate::evidence::read(&evidence, sha);
        crate::scene3d::scene_with(
            doc,
            t,
            &self.look.light,
            &self.startup.sealed,
            self.scenario.module_planted.as_deref(),
            &mut Labels::reading(files.clone()),
            Some(&read),
        )
        .map_err(|u| json!({"code": u.code, "path": u.path}))
    }

    fn with_baked_arrays(&self, id: &str, doc: &Value) -> Value {
        let mut fed = doc.clone();
        let baked = self.forms.get(id).and_then(|f| f.get("arrays"));
        if let (Some(arrays), Some(o)) = (baked, fed.as_object_mut()) {
            o.entry("arrays").or_insert_with(|| arrays.clone());
        }
        fed
    }

    fn with_skipped(&self, id: &str, form: &Value) -> Value {
        let mut whole = form.clone();
        let Some(presented) = self.current(id).map(|r| &r.doc) else {
            return whole;
        };
        let notices =
            deep_canvas::document::check_packed(presented, &self.startup.sealed, &self.packs)
                .notices;
        for skipped in crate::verdict::unknown_items(&notices) {
            if let (Some(item), Some(items)) = (
                presented.pointer(&format!("/items/{}", plan::pointer_escape(&skipped))),
                whole.get_mut("items").and_then(Value::as_object_mut),
            ) {
                items.insert(skipped, item.clone());
            }
        }
        whole
    }

    fn sampled_clip(
        &self,
        doc: &Value,
        plan: &Plan,
        ask: &ClipAsk,
    ) -> Result<(ClipOut, Vec<Value>), Value> {
        let (num, den) = match self.gltf_planted("samples_at_30") {
            true => (30, 1),
            false => (ask.num, ask.den),
        };
        let at = |k: u64, num: u64, den: u64| k as f64 * den as f64 / num as f64;
        let grid: Vec<f64> = ask
            .keys(ask.num, ask.den)
            .into_iter()
            .map(|k| at(k, ask.num, ask.den))
            .collect();
        let mut times: Vec<f64> = ask
            .keys(num, den)
            .into_iter()
            .map(|k| at(k, num, den))
            .collect();
        let mut doc_times: Vec<i64> = ask
            .keys(num, den)
            .into_iter()
            .map(|k| {
                flicks(ask.from)
                    + (i128::from(k) * i128::from(den) * i128::from(FLICKS_PER_SECOND)
                        / i128::from(num)) as i64
            })
            .collect();
        if ask.looping && self.gltf_planted("closing_key_on_loop") {
            times.push(ask.to - ask.from);
            doc_times.push(flicks(ask.to));
        }
        let mut sampled: Vec<BTreeMap<String, Rows>> = Vec::new();
        let files = Arc::default();
        for t in &doc_times {
            let scene = self.scene_with_assets(doc, *t, &files)?;
            sampled.push(plan::node_worlds(doc, &scene));
        }
        let mut channels = Vec::new();
        let mut warnings = Vec::new();
        for (i, n) in plan.nodes.iter().enumerate() {
            if !n.rows.is_empty() {
                continue;
            }
            let unplaced = deep_canvas_scene3d::cut::inverse(&n.local);
            let worlds: Vec<Rows> = sampled
                .iter()
                .filter_map(|m| {
                    m.get(&n.name).map(|w| {
                        if n.local == plan::IDENTITY_ROWS {
                            *w
                        } else {
                            trs::times(w, &unplaced)
                        }
                    })
                })
                .collect();
            if worlds.len() != sampled.len() {
                continue;
            }
            let moves = worlds
                .iter()
                .any(|w| (0..3).any(|r| (0..4).any(|c| (w[r][c] - worlds[0][r][c]).abs() > 1e-12)));
            if !moves {
                continue;
            }
            let sheared = worlds.iter().any(|w| {
                let (_, k) = trs::decompose(w);
                (0..3).any(|r| (0..3).any(|c| (k[r][c] - n.residual[r][c]).abs() > 1e-9))
            });
            if sheared {
                warnings.push(json!({"item": n.item, "what": format!("its shear changes in clip {}: the file holds the shear at t baked into the mesh, and its keys translation, rotation and scale", ask.name)}));
            }
            channels.push(plan::Channel {
                node: i,
                worlds,
                paths: [true; 3],
            });
        }
        Ok((
            ClipOut {
                ask: ask.clone(),
                times,
                channels,
                grid,
                truth: Vec::new(),
                delivered: Vec::new(),
                baked: None,
            },
            warnings,
        ))
    }

    pub(super) fn export_gltf(&mut self, job: &Job, doc: &Value) -> Result<Value, Value> {
        let fed = self.with_baked_arrays(&job.doc, doc);
        let doc = &fed;
        let entry = self
            .startup
            .sealed
            .registry("export.target@1")
            .and_then(|r| r.entry("gltf"));
        if entry.is_none() {
            return Err(
                json!({"code": "module_missing", "module": "scene3d", "why": "glTF is the scene3d module's export target, and this build seals no scene3d"}),
            );
        }
        let t = match &job.range {
            Span::Still(at) => self
                .resolve_time(&job.doc, at)
                .map_err(|code| json!({"code": code}))?,
            Span::Whole => 0,
            _ => {
                return Err(
                    json!({"code": "range_unbuilt", "why": "a glTF export is one evaluation at a time: range {still: {t}}"}),
                )
            }
        };
        if !deep_canvas_scene3d::scene::has_3d(doc) {
            return Err(
                json!({"code": "not_3d", "why": "a glTF export writes a 3D scene, and this document has none"}),
            );
        }
        let started = std::time::Instant::now();
        let asked = asked(&job.gltf)?;
        let reader = |sha: &str| crate::evidence::read(&self.scenario.evidence, sha);
        let drawn = !asked.clips.is_empty();
        let (fed, shown) = debris::baked(doc, &reader, t, drawn, self.physics_planted())?;
        let doc = &fed;
        let placing = placement::asked(&job.gltf).map_err(refused)?;
        let scene = self.scene_with_assets(doc, t, &Arc::default())?;
        let look = Look3::from_roles(self.look.light.clone());
        let evidence = self.scenario.evidence.clone();
        let read = move |sha: &str| crate::evidence::read(&evidence, sha);
        let chain = match &asked.jobs {
            Some(a) => Some(jobs::run(a, doc, &read, &self.scenario.evidence)?),
            None => None,
        };
        let plants = Plants {
            drops_unlisted_item: self.gltf_planted("drops_unlisted_item"),
            teeth_without_targets: self.gltf_planted("teeth_without_targets"),
            shares_matching_mesh: self.gltf_planted("shares_matching_mesh"),
            drops_volume: self.gltf_planted("drops_volume"),
            instances_as_meshes: self.gltf_planted("instances_as_meshes"),
            drops_shift: self.guard_planted(Guard::GltfDropsShift),
            import_keeps_repeated_joint: self.gltf_planted("import_keeps_repeated_joint"),
        };
        let placed = plan::placed_worlds(doc, t);
        let parts = plan::instanced(doc, &scene, &placed);
        let whole = self.with_skipped(&job.doc, doc);
        let inputs = plan::Inputs {
            doc,
            whole: &whole,
            scene: &scene,
            look: &look,
            read: &read,
            plants: &plants,
            parts: &parts,
            placed: &placed,
            delivered: asked.delivered,
        };
        let mut plan =
            plan::build(&inputs).map_err(|why| json!({"code": "export_unwritable", "why": why}))?;
        let sequences = match asked.clips.is_empty() {
            true => Vec::new(),
            false => sequence::morphed(
                &mut plan,
                doc,
                &read,
                self.gltf_planted("sequence_drops_odd_frames"),
            )
            .map_err(|why| json!({"code": "export_unwritable", "why": why}))?,
        };
        let mut spans = Map::new();
        for ask in &asked.clips {
            let (mut clip, warnings) = match &ask.joints {
                Some(of) => (self.joints_clip(doc, &plan, ask, of)?, Vec::new()),
                None => self.sampled_clip(doc, &plan, ask)?,
            };
            debris::hide(&plan, &mut clip, &shown);
            plan.warnings.extend(warnings);
            if clip.channels.is_empty() && clip.delivered.is_empty() && sequences.is_empty() {
                plan.warnings.push(json!({"item": ask.name, "what": format!("clip {} not written: nothing moves in its span", ask.name)}));
                continue;
            }
            spans.insert(ask.name.clone(), json!(ask.to - ask.from));
            plan.clips.push(clip);
        }
        for ask in &asked.passed {
            let clip = passed::clip(&plan, doc, ask).map_err(refused)?;
            plan.passed.push(clip);
        }
        let contents = contents(doc, &plan, &asked, &spans);
        let writing = write::Writing {
            quaternion_wxyz: self.gltf_planted("quaternion_wxyz"),
            alternates_sign: self.gltf_planted("alternates_sign"),
            matrix_on_animated: self.gltf_planted("matrix_on_animated"),
        };
        let (mut gltf, counts) = write::gltf(&plan, &writing);
        for clip in &plan.clips {
            sequence::animate(
                &mut gltf,
                &clip.ask.name,
                &sequence::keyed(&sequences, &clip.ask),
            );
        }
        let bytes =
            write::plain(&gltf).map_err(|why| json!({"code": "export_unwritable", "why": why}))?;
        let file = decoded::open(&bytes)
            .map_err(|e| json!({"code": "export_unwritable", "why": e.to_string()}))?;
        let out = PathBuf::from(&job.out);
        if let Some(parent) = out.parent() {
            std::fs::create_dir_all(parent).map_err(|_| json!({"code": "export_unwritable"}))?;
        }
        let checked = out.with_file_name(format!(
            ".{}.validate-{}.glb",
            name_of(&out),
            std::process::id()
        ));
        std::fs::write(&checked, &bytes).map_err(|_| json!({"code": "export_unwritable"}))?;
        let report = validate::run(&checked);
        let _ = std::fs::remove_file(&checked);
        let report = report?;
        let report_bytes = serde_json::to_vec(&report).unwrap_or_default();
        let report_sha = crate::evidence::put(&self.scenario.evidence, &report_bytes)
            .map_err(|_| json!({"code": "export_unwritable"}))?;
        let file_sha = sha(&bytes);
        let validator = json!({"tool": validate::TOOL, "errors": validate::count(&report, "numErrors"),
            "warnings": validate::count(&report, "numWarnings"), "report": report_sha, "file": file_sha});
        let errors = validate::errors(&report, &ids_at(&plan, &file.doc));
        if !errors.is_empty() {
            return Err(failed("asset.validate", errors, Some(validator)));
        }
        let (expected, rows) = plan::instanced_sources(&parts);
        let reading = roundtrip::Reading {
            plan: &plan,
            doc: &whole,
            look: &look,
            expected_parts: &expected,
        };
        let mut found = roundtrip::Found {
            issues: Vec::new(),
            primitives: Vec::new(),
        };
        roundtrip::geometry(&file, &reading, &mut found);
        roundtrip::transforms(&file, &reading, &mut found);
        roundtrip::instances(&file, &reading, &rows, &mut found);
        roundtrip::materials(&bytes, &reading, &read, &mut found);
        roundtrip::extras(&file, &reading, &mut found);
        roundtrip::unlisted(&file, &reading, &mut found);
        roundtrip::clips(&file, &reading, &mut found);
        let asks: Vec<ClipAsk> = plan.clips.iter().map(|c| c.ask.clone()).collect();
        found
            .issues
            .extend(sequence::replayed(&file, &sequences, &asks));
        joints::poses(&file, &plan, &mut found.issues);
        joints::passed(&file, &plan, &mut found.issues);
        let mut written: Vec<(PathBuf, Vec<u8>)> = vec![(out.clone(), bytes.clone())];
        let mut outputs = Map::new();
        let node_of: BTreeMap<String, usize> = plan
            .nodes
            .iter()
            .enumerate()
            .rev()
            .map(|(i, n)| (n.item.clone(), i))
            .collect();
        let levels: BTreeMap<String, (usize, Vec<f64>)> = match asked.lods {
            true => node_of
                .iter()
                .filter_map(|(item, n)| {
                    let ratios = profile::band_ratios(&whole, item);
                    (!ratios.is_empty()).then(|| (item.clone(), (*n, ratios)))
                })
                .collect(),
            false => BTreeMap::new(),
        };
        let looping: Vec<String> = (asked
            .clips
            .iter()
            .filter(|c| c.looping)
            .map(|c| c.name.clone()))
        .chain(
            asked
                .passed
                .iter()
                .filter(|c| c.looping)
                .map(|c| c.name.clone()),
        )
        .collect();
        let joints: BTreeSet<usize> = plan
            .skins
            .iter()
            .flat_map(|s| s.joints.iter().copied())
            .collect();
        let mut joint_names = BTreeMap::new();
        for placed in &plan.passed_nodes {
            let Some(asset) = read(&placed.sha).and_then(|b| decoded::open(&b).ok()) else {
                continue;
            };
            for (i, (n, _)) in placed.nodes.iter().filter(|(_, (n, _))| joints.contains(n)) {
                let name = asset.doc.pointer(&format!("/nodes/{i}/name"));
                if let Some(name) = name.and_then(Value::as_str) {
                    joint_names.insert(*n, name.to_string());
                }
            }
        }
        let mut decisions = Vec::new();
        let reading = placement::Reading {
            base: &file,
            doc: &whole,
            node_of: &node_of,
            placement: &placing,
        };
        let wrong = placement::Wrong {
            bounds_centre: self.gltf_planted("pivot_at_bounds_centre"),
            skips_units: self.gltf_planted("skips_unit_conversion"),
        };
        for o in &asked.outputs {
            let engine = match &o.profile {
                Some(name) => {
                    Some(profile::engine(&self.startup.sealed, name).ok_or_else(|| {
                        refused(format!(
                            "gltf.outputs.{}.profile {name} isn't a profile this build ships",
                            o.name
                        ))
                    })?)
                }
                None => None,
            };
            let format = o
                .format
                .clone()
                .or_else(|| {
                    let x = o.file.extension()?.to_str()?;
                    FORMATS.contains(&x).then(|| x.to_string())
                })
                .or_else(|| {
                    let f = engine.as_ref().map(|e| e.row["format"].clone())?;
                    f.as_str()
                        .or_else(|| f.get(0)?.as_str())
                        .map(str::to_string)
                })
                .unwrap_or_else(|| "glb".into());
            if format == "fbx" {
                let whose = o.profile.as_deref().unwrap_or("glTF");
                let question = format!("{} as FBX for the {whose} profile: this export writes no FBX. Convert the {whose} glb by hand, or take the glb?", name_of(&o.file));
                decisions.push(json!({"kind": "definition", "output": o.name, "format": "fbx", "question": question}));
                outputs.insert(
                    o.name.clone(),
                    json!({"profile": o.profile, "format": "fbx", "written": false, "question": question}),
                );
                continue;
            }
            if let Some(e) = engine
                .as_ref()
                .filter(|e| e.row["check"]["decision"] == true)
            {
                let tool = e.row["check"]["tool"].as_str().unwrap_or_default();
                let question = format!(
                    "{} for the {} profile: its import check {tool} waits for a person ({}). Run it yourself, or leave it unchecked?",
                    name_of(&o.file),
                    e.name,
                    e.row["check"]["why"].as_str().unwrap_or_default()
                );
                decisions.push(json!({"kind": "definition", "output": o.name, "profile": e.name, "tool": tool, "question": question}));
            }
            let dressed = match (&chain, &asked.jobs, &engine) {
                (Some(c), Some(a), Some(e)) => {
                    Some(c.dress(&gltf, a, e, &node_of).map_err(refused)?)
                }
                _ => None,
            };
            let base = dressed.as_ref().map_or(&gltf, |d| &d.gltf);
            let physics = match (&asked.collision, engine.as_ref().and_then(|e| e.physics())) {
                (Some((world, body)), Some(mut rule)) => {
                    if self.gltf_planted("omi_radius_bottom_top_only") {
                        rule.radius = false;
                    }
                    let mut p = physics::read(&whole, world, rule, &read);
                    if let Some(body) = body {
                        p.bodies.retain(|b| &b.id == body);
                        if p.bodies.is_empty() {
                            return Err(refused(format!(
                                "gltf.collision.body {body} isn't a body of world {world}"
                            )));
                        }
                    }
                    Some(p)
                }
                _ => None,
            };
            let mut applied = engine.as_ref().map(|e| {
                let asks = profile::Asks {
                    physics: physics.as_ref(),
                    node_of: &node_of,
                    material_on_collider: self.gltf_planted("material_on_collision_node"),
                    lods: &levels,
                    looping: &looping,
                    joint_names: &joint_names,
                };
                profile::apply(base, e, &asks)
            });
            if let (Some(d), Some(a)) = (&dressed, applied.as_mut()) {
                a.warnings.extend(d.warnings.iter().cloned());
            }
            let placed = engine
                .as_ref()
                .zip(applied.as_mut())
                .map(|(e, a)| placement::place(a, &reading, e, &wrong, format == "glb"));
            let profiled = applied.as_ref().map_or(&gltf, |a| &a.gltf);
            let plain_bytes = match &applied {
                Some(a) => write::plain(&a.gltf)
                    .map_err(|why| json!({"code": "export_unwritable", "why": why}))?,
                None => bytes.clone(),
            };
            let mut checked_row = None;
            if let (Some(e), Some(_)) = (&engine, &applied) {
                let checked = o.file.with_file_name(format!(
                    ".{}.validate-{}.glb",
                    name_of(&o.file),
                    std::process::id()
                ));
                if let Some(parent) = checked.parent() {
                    std::fs::create_dir_all(parent)
                        .map_err(|_| json!({"code": "export_unwritable"}))?;
                }
                std::fs::write(&checked, &plain_bytes)
                    .map_err(|_| json!({"code": "export_unwritable"}))?;
                let report = validate::run(&checked);
                let _ = std::fs::remove_file(&checked);
                let report = report?;
                let errors = validate::count(&report, "numErrors");
                let put = |bytes: &[u8]| {
                    crate::evidence::put(&self.scenario.evidence, bytes)
                        .map_err(|_| json!({"code": "export_unwritable"}))
                };
                let report_sha = put(&serde_json::to_vec(&report).unwrap_or_default())?;
                checked_row = Some(json!({"tool": validate::TOOL, "errors": errors,
                    "report": report_sha, "file": put(&plain_bytes)?}));
                if errors != 0 {
                    let ours = decoded::open(&plain_bytes)
                        .map(|f| f.doc)
                        .unwrap_or(Value::Null);
                    return Err(failed(
                        "asset.validate",
                        validate::errors(&report, &ids_at(&plan, &ours)),
                        Some(
                            json!({"tool": validate::TOOL, "output": o.name, "profile": e.name, "errors": errors}),
                        ),
                    ));
                }
                let over = sequence::over_cap(&sequences, &e.name, &e.row);
                if !over.is_empty() {
                    return Err(failed("asset.validate", over, None));
                }
            }
            if let (true, Some(e)) = (staged::is_stage(&format), &engine) {
                let ask = staged::Ask {
                    format: &format,
                    engine: e,
                    rate: asked.clips.first().map(|c| [c.num, c.den]),
                    clip: asked.clips.first().map(|c| c.name.as_str()),
                    plants: super::usd::Plants {
                        unaligned_texture: self.gltf_planted("usdz_texture_unaligned"),
                        declares_24_a_second: self.gltf_planted("usd_rate_24"),
                        meters_per_unit_default: self.gltf_planted("usd_meters_per_unit_default"),
                        instancer_as_meshes: self.gltf_planted("usd_flattens_instancer"),
                    },
                };
                let s = staged::write(&plain_bytes, &o.file, &o.name, &ask)?;
                let mut row = s.row;
                row["profile"] = json!(e.name);
                row["reader"] = e.row["reader"].clone();
                row["check"] = e.row["check"].clone();
                if let Some(a) = &applied {
                    if let Some(w) = row["warnings"].as_array_mut() {
                        w.extend(a.warnings.iter().cloned());
                    }
                }
                outputs.insert(o.name.clone(), row);
                written.extend(s.files);
                continue;
            }
            if let (Some(made), Some(e)) = (
                self.mesh_file(&format, &plain_bytes, &o.file, &o.name)?,
                &engine,
            ) {
                let main = &made.files[0];
                if let (true, Err(what)) = (
                    matches!(format.as_str(), "3mf" | "stl"),
                    mesh_files::read_back(&plain_bytes, main),
                ) {
                    found.issues.push(
                        json!({"check": "asset.roundtrip", "code": "roundtrip.mesh_file",
                        "severity": "error", "output": o.name, "file": main.name, "what": what}),
                    );
                }
                let mut warnings = applied
                    .as_ref()
                    .map(|a| a.warnings.clone())
                    .unwrap_or_default();
                warnings.extend(
                    made.left_out
                        .iter()
                        .map(|(node, what)| json!({"item": node.split('#').next(), "what": what})),
                );
                let mut row = json!({"file": sha(&main.bytes), "format": format, "profile": e.name,
                    "reader": e.row["reader"], "check": e.row["check"],
                    "files": made.files.iter().map(|f| (f.name.clone(), json!(sha(&f.bytes)))).collect::<Map<String, Value>>(),
                    "warnings": warnings});
                row.as_object_mut()
                    .expect("a row is an object")
                    .extend(placement::axes(
                        made.stated.as_ref().map(|f| (f.up, f.unit)),
                        (made.written_in.up, made.written_in.unit),
                    ));
                let names: Vec<String> = made.files.iter().map(|f| f.name.clone()).collect();
                if let Some(maps) = dressed
                    .as_ref()
                    .map(|d| d.files_row(&names))
                    .filter(|m| !m.is_empty())
                {
                    row["maps"] = Value::Object(maps);
                }
                outputs.insert(o.name.clone(), row);
                let beside = o.file.parent().unwrap_or(Path::new("."));
                for (k, f) in made.files.into_iter().enumerate() {
                    let at = match k {
                        0 => o.file.clone(),
                        _ => beside.join(&f.name),
                    };
                    written.push((at, f.bytes));
                }
                continue;
            }
            let compress = o
                .compress
                .or_else(
                    || match engine.as_ref().and_then(|e| e.word("geometry.compress")) {
                        Some("meshopt") => Some("meshopt"),
                        Some("draco") => Some("draco"),
                        _ => None,
                    },
                )
                .unwrap_or("none");
            let textures = o
                .textures
                .or_else(
                    || match engine.as_ref().and_then(|e| e.word("textures.format")) {
                        Some("ktx2") => Some("ktx2"),
                        _ => None,
                    },
                )
                .unwrap_or("png");
            let unwritable = |why: String| json!({"code": "export_unwritable", "why": why});
            let bits = match self.gltf_planted("draco_one_step_past") {
                true => DRACO_BITS - 1,
                false => DRACO_BITS,
            };
            let (data, steps, tool) = match compress {
                "meshopt" => {
                    let (data, steps) =
                        squeeze::compress(profiled, self.gltf_planted("meshopt_one_step_off"))
                            .map_err(unwritable)?;
                    found
                        .issues
                        .extend(quantization(&plain_bytes, &data, &steps, &plan, &o.name));
                    (data, steps, squeeze::TOOL)
                }
                "draco" => {
                    let data = encode::draco(&plain_bytes, bits).map_err(unwritable)?;
                    found.issues.extend(drawn_by(
                        encode::draco_holds(&plain_bytes, &data, DRACO_BITS, &o.name),
                        &plan,
                    ));
                    (data, BTreeMap::new(), DRACO_TOOL)
                }
                _ => (plain_bytes.clone(), BTreeMap::new(), "none"),
            };
            let data = match textures {
                "ktx2" => {
                    let data = encode::ktx2(&data, "etc1s", "uastc").map_err(unwritable)?;
                    let held = encode::ktx2_holds(&data, &o.name);
                    if !held.is_empty() {
                        return Err(failed(
                            "asset.validate",
                            held,
                            Some(json!({"tool": KTX_TOOL, "output": o.name})),
                        ));
                    }
                    data
                }
                _ => data,
            };
            let used = decoded::open(&data)
                .map(|f| f.doc["extensionsUsed"].clone())
                .unwrap_or(Value::Null);
            if let Some(e) = &engine {
                if let Some(ext) = used
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(Value::as_str)
                    .find(|x| e.refuses().iter().any(|r| r == x))
                {
                    return Err(failed(
                        "asset.validate",
                        vec![
                            json!({"output": o.name, "profile": e.name, "what": format!("the file uses {ext}, which the {} profile refuses", e.name)}),
                        ],
                        None,
                    ));
                }
                if let Some(p) = &placed {
                    found.issues.extend(placement::read_back(
                        &plain_bytes,
                        &reading,
                        p,
                        e,
                        &o.name,
                        &name_of(&o.file),
                    ));
                }
            }
            let steps: Map<String, Value> = steps
                .iter()
                .map(|(m, s)| (m.to_string(), json!(s)))
                .collect();
            let mut row = json!({"file": sha(&data), "compress": compress, "tool": tool, "steps": steps, "textures": textures});
            if textures == "ktx2" {
                row["texture_tool"] = json!(KTX_TOOL);
            }
            row.as_object_mut()
                .expect("a row is an object")
                .extend(placement::gltf_axes());
            match (&engine, &applied) {
                (Some(e), Some(a)) => {
                    row["profile"] = json!(e.name);
                    row["format"] = json!("glb");
                    row["reader"] = e.row["reader"].clone();
                    row["extensions"] = match &used {
                        Value::Array(_) => used.clone(),
                        _ => json!([]),
                    };
                    row["flattened"] = json!(a.flattened);
                    let mut lods = a.lods.clone();
                    lods.extend(dressed.iter().flat_map(|d| d.lods.clone()));
                    if !lods.is_empty() {
                        row["lods"] = Value::Object(lods);
                    }
                    if let Some(v) = &checked_row {
                        row["validator"] = v.clone();
                    }
                    if let Some(maps) = dressed.as_ref().and_then(|d| d.maps_row(profiled)) {
                        row["maps"] = maps;
                    }
                    row["check"] = e.row["check"].clone();
                    row["warnings"] = json!(a.warnings);
                }
                _ => {
                    row["format"] = json!("glb");
                }
            }
            outputs.insert(o.name.clone(), row);
            written.push((o.file.clone(), data));
        }
        if !found.issues.is_empty() {
            return Err(failed("asset.roundtrip", found.issues, Some(validator)));
        }
        for (plant, field, only) in [
            ("receipt_drops_unit", "unit", Some("stl")),
            ("receipt_omits_unit", "unit", None),
            ("receipt_omits_up_axis", "up", None),
        ] {
            if !self.gltf_planted(plant) {
                continue;
            }
            for o in &asked.outputs {
                let hit = only.is_none_or(|x| o.file.extension().is_some_and(|e| e == x));
                let row = outputs.get_mut(&o.name).and_then(Value::as_object_mut);
                if let Some(row) = row.filter(|_| hit) {
                    row.remove(field);
                }
            }
        }
        let files: BTreeMap<String, String> = asked
            .outputs
            .iter()
            .map(|o| (o.name.clone(), name_of(&o.file)))
            .collect();
        let unstated = placement::axes_missing(&outputs, &files);
        if !unstated.is_empty() {
            return Err(failed("asset.receipt", unstated, None));
        }
        let mut seen = BTreeSet::new();
        written.reverse();
        written.retain(|(p, _)| seen.insert(p.clone()));
        written.reverse();
        for parent in written.iter().filter_map(|(p, _)| p.parent()) {
            std::fs::create_dir_all(parent).map_err(|_| json!({"code": "export_unwritable"}))?;
        }
        let temps: Vec<(PathBuf, PathBuf)> = written
            .iter()
            .map(|(p, _)| (temp_of(p), p.clone()))
            .collect();
        for ((temp, _), (_, data)) in temps.iter().zip(&written) {
            if std::fs::write(temp, data).is_err() {
                for (t, _) in &temps {
                    let _ = std::fs::remove_file(t);
                }
                return Err(json!({"code": "export_unwritable"}));
            }
        }
        for (temp, path) in &temps {
            std::fs::rename(temp, path).map_err(|_| json!({"code": "export_unwritable"}))?;
        }
        let files: Map<String, Value> = written
            .iter()
            .map(|(p, d)| (name_of(p), json!(sha(d))))
            .collect();
        let extensions = file.doc.get("extensionsUsed").cloned().unwrap_or(json!([]));
        let baked: Map<String, Value> = (plan.clips.iter())
            .filter_map(|c| {
                Some((
                    c.ask.name.clone(),
                    json!({"samples": c.times.len(), "constraints": c.baked.as_ref()?}),
                ))
            })
            .collect();
        let mut receipt = json!({"target": "gltf", "format": "glb", "t": t, "bytes": bytes.len(), "files": files,
            "meshes": plan.nodes.iter().filter(|n| n.mesh.is_some()).count(),
            "triangles": [counts.triangles], "vertices": counts.vertices, "uv_sets": counts.uv_sets,
            "joints": plan.skins.iter().map(|k| k.joints.len()).sum::<usize>(),
            "materials": plan.materials.len(), "clips": spans, "baked": baked, "extensions": extensions, "warnings": plan.warnings,
            "contents": contents,
            "validator": validator, "roundtrip": {"tool": roundtrip::TOOL, "primitives": found.primitives},
            "outputs": outputs, "timing": {"wall": started.elapsed().as_secs_f64()}});
        if !decisions.is_empty() {
            receipt["asks"] = json!(decisions);
        }
        if let Some(c) = &chain {
            receipt["jobs"] = Value::Object(c.receipt.clone());
        }
        Ok(receipt)
    }
}

fn contents(doc: &Value, plan: &Plan, asked: &Asked, spans: &Map<String, Value>) -> Vec<Value> {
    let mut rows = plan.contents.clone();
    for ask in &asked.passed {
        rows.push(json!({"path": ask.name, "kind": "clip", "state": "written", "why": ""}));
    }
    for ask in &asked.clips {
        rows.push(match spans.contains_key(&ask.name) {
            true => json!({"path": ask.name, "kind": "clip", "state": "written", "why": ""}),
            false => json!({"path": ask.name, "kind": "clip", "state": "listed", "why": "nothing moves in its span, so no channel is written"}),
        });
    }
    let items = doc
        .get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten();
    for (id, item) in items {
        let attrs = item
            .pointer("/params/attrs")
            .and_then(Value::as_object)
            .into_iter()
            .flatten();
        for (name, _) in attrs {
            let path = format!("{id}/{name}");
            let written = plan.attrs_written.contains(&(id.clone(), name.clone()));
            rows.push(match written {
                true => json!({"path": path, "kind": "attribute", "state": "written", "why": ""}),
                false => json!({"path": path, "kind": "attribute", "state": "listed",
                    "why": "not written: an element attribute is written as an EXT_mesh_gpu_instancing attribute of an instancer whose every element holds a number or up to 4"}),
            });
        }
    }
    rows
}

fn turned(mut d: decoded::Decoded) -> decoded::Decoded {
    for corners in d.indices.as_chunks_mut::<3>().0 {
        let lowest = (0..3).min_by_key(|&k| corners[k]).unwrap_or(0);
        corners.rotate_left(lowest);
    }
    d
}

fn drawn_by(issues: Vec<Value>, plan: &Plan) -> Vec<Value> {
    issues
        .into_iter()
        .map(|mut i| {
            let mesh = i.get("mesh").and_then(Value::as_u64).map(|m| m as usize);
            let ids: BTreeSet<&str> = plan
                .nodes
                .iter()
                .filter(|n| mesh.is_some() && n.mesh == mesh)
                .map(|n| n.item.as_str())
                .collect();
            if let Some(o) = i.as_object_mut() {
                o.insert("check".into(), json!("asset.roundtrip"));
                o.insert("code".into(), json!("roundtrip.quantization"));
                o.insert("severity".into(), json!("error"));
                o.insert("ids".into(), json!(ids));
            }
            i
        })
        .collect()
}

fn quantization(
    plain: &[u8],
    packed: &[u8],
    steps: &BTreeMap<usize, f32>,
    plan: &Plan,
    output: &str,
) -> Vec<Value> {
    let issue = |mesh: usize, attribute: &str, what: String| {
        let ids: BTreeSet<&str> = plan
            .nodes
            .iter()
            .filter(|n| n.mesh == Some(mesh))
            .map(|n| n.item.as_str())
            .collect();
        json!({"check": "asset.roundtrip", "code": "roundtrip.quantization", "severity": "error", "ids": ids,
            "mesh": mesh, "output": output, "attribute": attribute, "what": what})
    };
    let unpacked = match squeeze::decompress(packed)
        .and_then(|b| decoded::open(&b).map_err(|e| e.to_string()))
    {
        Ok(f) => f,
        Err(e) => {
            return vec![issue(
                0,
                "file",
                format!("output {output} doesn't decode: {e}"),
            )]
        }
    };
    let Ok(source) = decoded::open(plain) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for (mesh, m) in plan.meshes.iter().enumerate() {
        for k in 0..m.prims.len() {
            let (Ok(a), Ok(b)) = (
                source.primitive(mesh, k).map(turned),
                unpacked.primitive(mesh, k).map(turned),
            ) else {
                out.push(issue(
                    mesh,
                    "primitives",
                    format!("output {output}'s mesh {mesh} primitive {k} doesn't read back"),
                ));
                continue;
            };
            let step = f64::from(steps.get(&mesh).copied().unwrap_or(0.0));
            let lossless: BTreeSet<String> = decoded::keys(&a)
                .into_iter()
                .filter(|n| n != "POSITION")
                .collect();
            if let Some(attribute) = decoded::first_difference(&a, &b, &lossless) {
                out.push(issue(mesh, &attribute, format!("output {output}'s mesh {mesh} decodes {attribute} unlike the uncompressed file's")));
                continue;
            }
            let (Some(p), Some(q)) = (a.attributes.get("POSITION"), b.attributes.get("POSITION"))
            else {
                continue;
            };
            let worst = p
                .values
                .iter()
                .zip(&q.values)
                .map(|(x, y)| (x - y).abs())
                .fold(0.0, f64::max);
            if p.values.len() != q.values.len() || worst > step / 2.0 {
                out.push(issue(mesh, "POSITION", format!(
                    "output {output}'s mesh {mesh} decodes positions up to {worst} m from the uncompressed file's, past half its quantization step {step} m")));
            }
        }
    }
    out
}
