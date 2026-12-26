use std::collections::{BTreeMap, BTreeSet};
use std::path::PathBuf;
use std::time::Instant;

use deep_canvas::camera::Offsets;
use deep_canvas::document::{apply_ops, check_packed, writer_layer, Issue, Packs, Writing};
use deep_canvas_marks::look::Status;
use deep_canvas_motion::program::Program;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::reading;
use deep_canvas_scene3d::scene::Scene;
use deep_canvas_scene3d::views::Placed;
use deep_scene3d_render::surface::Surface;
use serde_json::{json, Map, Value};

use crate::frames::Capture;
use crate::liveview::surface_of;
use crate::regions::Key;
use crate::{refused, status, view3d, App, Planted};

pub(crate) struct Args {
    pub(crate) doc: Value,
    pub(crate) call: Value,
    pub(crate) look: Look3,
    pub(crate) look_json: Value,
    pub(crate) selection: Vec<String>,
    pub(crate) from: u64,
    pub(crate) timings: bool,
    pub(crate) trail: bool,
    pub(crate) one_sample: bool,
    pub(crate) size: [u32; 2],
    pub(crate) frames: u64,
    pub(crate) fps: u64,
    pub(crate) patches: Vec<(u64, String, Value)>,
    pub(crate) targets: BTreeSet<String>,
    pub(crate) capture: Capture,
    pub(crate) rings: bool,
    pub(crate) shore: bool,
    pub(crate) read: Vec<String>,
    pub(crate) cull_on_cpu: bool,
    pub(crate) cull_report: bool,
    pub(crate) occlusion_off: bool,
    pub(crate) seeks: Vec<(u64, u64)>,
    pub(crate) paint: Value,
    pub(crate) lose_at: Option<u64>,
    pub(crate) window: Option<Window3>,
    pub(crate) latency: Vec<u64>,
    pub(crate) counts: bool,
    pub(crate) ground_points: Option<Points>,
    pub(crate) cover_points: Option<Points>,
    pub(crate) assets: BTreeMap<String, PathBuf>,
    pub(crate) after_status: Option<std::sync::Arc<deep_canvas_marks::color_transform::Transform>>,
    pub(crate) paper: Map<String, Value>,
    pub(crate) uris: BTreeMap<String, BTreeMap<String, String>>,
    pub(crate) licenses: BTreeMap<String, Value>,
    pub(crate) store: Option<PathBuf>,
    pub(crate) imports: bool,
    pub(crate) receipt: bool,
    pub(crate) snapshots: Option<(PathBuf, String)>,
    pub(crate) instances: bool,
    pub(crate) finite: bool,
    pub(crate) noise: Option<std::rc::Rc<std::cell::RefCell<Vec<deep_canvas::registry::Frame>>>>,
    pub(crate) errors: bool,
    pub(crate) docs: BTreeMap<String, PathBuf>,
    pub(crate) labels: bool,
    pub(crate) clicks: Vec<(u64, [f64; 2])>,
    pub(crate) hit_margin: i64,
    pub(crate) cutaway: Option<Value>,
    pub(crate) states: BTreeMap<String, String>,
    pub(crate) cold: bool,
    pub(crate) theme: String,
    pub(crate) drawn_in: &'static str,
    pub(crate) status: Option<Status>,
    pub(crate) surface: Surface,
    pub(crate) packs: Vec<(Option<String>, PathBuf)>,
    pub(crate) evaluate: Vec<String>,
    pub(crate) project: Vec<[f64; 3]>,
    pub(crate) sway: Vec<String>,
    pub(crate) preskin: Vec<String>,
    pub(crate) strands: Vec<String>,
    pub(crate) axes: bool,
    pub(crate) world: Vec<String>,
    pub(crate) hidden: BTreeSet<String>,
    pub(crate) cascades: bool,
    pub(crate) shadows: bool,
    pub(crate) lod: bool,
    pub(crate) light_cut: bool,
    pub(crate) clusters: bool,
    pub(crate) atmosphere: bool,
    pub(crate) environment: bool,
    pub(crate) probes: bool,
    pub(crate) probe_points: Option<Vec<[f64; 2]>>,
    pub(crate) volumes: bool,
    pub(crate) fog_points: Option<Vec<[f64; 2]>>,
    pub(crate) effects_off: bool,
    pub(crate) overlays: bool,
    pub(crate) masks: bool,
    pub(crate) export: bool,
    pub(crate) viewer: Vec<Viewer>,
    pub(crate) history: Inputs,
    pub(crate) hdr: crate::hdr::Hdr,
    pub(crate) dirt: Option<String>,
    pub(crate) reduced_motion: bool,
    pub(crate) footprints: bool,
    pub(crate) strokes: bool,
    pub(crate) trails: Option<Vec<String>>,
}

pub(crate) type Points = (String, Vec<[f64; 2]>);

pub(crate) struct Viewer {
    pub(crate) frame: u64,
    pub(crate) pointer: Option<Option<[f64; 2]>>,
    pub(crate) hover: Option<Option<String>>,
    pub(crate) selection: Option<Vec<String>>,
    pub(crate) readout: Option<(String, Value)>,
}

pub(crate) struct Window3 {
    pub(crate) size: [u32; 2],
    pub(crate) view: [u32; 2],
    pub(crate) page: [u8; 3],
    pub(crate) card: Option<crate::window::Card>,
}

pub(crate) struct Inputs {
    pub(crate) cap: Option<u64>,
    pub(crate) stalls: Vec<(u64, u64)>,
    pub(crate) scrubs: Vec<(u64, Vec<u64>, u64)>,
    pub(crate) cameras: Vec<(u64, f64)>,
    pub(crate) determinism: Option<Vec<i64>>,
    pub(crate) draw_only: Option<u64>,
    pub(crate) hash128: bool,
}

impl Inputs {
    pub(crate) fn hashes(&self, planted: Option<Planted>) -> bool {
        self.hash128
            || self.determinism.is_some() && planted == Some(Planted::DeterminismHashesLiveView)
    }
}

pub(crate) struct Prepared {
    pub(crate) args: Args,
    pub(crate) started: Instant,
    pub(crate) named: BTreeMap<String, crate::regions::Named>,
    pub(crate) timeline: Option<crate::regions::Timeline>,
    pub(crate) op_passes: BTreeMap<String, crate::op_transition::Transition>,
    pub(crate) finishes: BTreeMap<Key, crate::look_ops::Finish>,
    pub(crate) text_floor: BTreeMap<Key, f64>,
    pub(crate) packs: Packs,
    pub(crate) operators: Value,
    pub(crate) images: BTreeMap<String, deep_canvas_effects::interp::Image>,
    pub(crate) shown: Vec<Shown>,
    pub(crate) bakes: crate::probes::Bakes,
    pub(crate) breakables: Map<String, Value>,
}

pub(crate) struct Shown {
    pub(crate) placed: Placed,
    pub(crate) dir: PathBuf,
}

impl Drop for Shown {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

impl Shown {
    pub(crate) fn frame(&self, k: usize) -> Option<Vec<u8>> {
        std::fs::read(self.dir.join(format!("{k}.bgra"))).ok()
    }
}

pub(crate) struct Sub {
    pub(crate) dir: PathBuf,
    pub(crate) count: usize,
    pub(crate) main: Value,
}

impl Sub {
    pub(crate) fn keep(&mut self, bytes: &[u8]) -> Result<(), Value> {
        std::fs::write(self.dir.join(format!("{}.bgra", self.count)), bytes)
            .map_err(|e| refused("not_written", format!("a view overlay's frame: {e}")))?;
        self.count += 1;
        Ok(())
    }

    pub(crate) fn main_at(&self, size: [u32; 2]) -> Value {
        let mut main = self.main.clone();
        main["size"] = json!(size);
        main
    }
}

const SMALLEST_TEXT: f64 = 11.0;

pub(crate) fn text_floor(look_json: &Value) -> f64 {
    let roles = look_json.get("type").and_then(Value::as_object);
    let sizes = roles
        .into_iter()
        .flatten()
        .filter_map(|(_, role)| role.get("size")?.as_f64());
    sizes.reduce(f64::min).unwrap_or(SMALLEST_TEXT)
}

pub(crate) fn pair(v: &Value) -> Option<[u32; 2]> {
    let a = v.as_array()?;
    if a.len() != 2 {
        return None;
    }
    Some([
        u32::try_from(a[0].as_u64()?).ok()?,
        u32::try_from(a[1].as_u64()?).ok()?,
    ])
}

pub(crate) fn without_layers(doc: &Value, hidden: &BTreeSet<String>) -> Value {
    let mut d = doc.clone();
    if let Some(items) = d.get_mut("items").and_then(Value::as_object_mut) {
        items.retain(|_, item| !item["layer"].as_str().is_some_and(|l| hidden.contains(l)));
    }
    if let Some(layers) = d.get_mut("layers").and_then(Value::as_object_mut) {
        layers.retain(|id, _| !hidden.contains(id));
    }
    d
}

pub(crate) fn layers_report(doc: &Value, hidden: &BTreeSet<String>) -> Value {
    use deep_canvas::show::{Writer, WriterKind};
    let mut rows: Vec<(deep_canvas::show::Band, String, String, String)> = Vec::new();
    for (id, layer) in doc["layers"].as_object().into_iter().flatten() {
        if hidden.contains(id) {
            continue;
        }
        let text = layer["writer"].as_str().unwrap_or_default();
        let (kind, rest) = text.split_once(':').unwrap_or((text, ""));
        let kind = match kind {
            "you" => WriterKind::You,
            "shell" => WriterKind::Shell,
            "record" => WriterKind::Record,
            "plugin" => WriterKind::Plugin,
            _ => WriterKind::Agent,
        };
        let band = Writer {
            kind,
            id: rest.to_string(),
        }
        .band();
        let order = layer["order"].as_str().unwrap_or_default().to_string();
        rows.push((band, order, id.clone(), text.to_string()));
    }
    rows.sort();
    json!(rows
        .into_iter()
        .map(|(band, _, layer, writer)| json!({"layer": layer, "writer": writer, "band": band.name()}))
        .collect::<Vec<_>>())
}

pub(crate) fn pack_sealed() -> Result<&'static deep_canvas::registry::Sealed, Value> {
    static SEALED: std::sync::OnceLock<Option<deep_canvas::registry::Sealed>> =
        std::sync::OnceLock::new();
    SEALED
        .get_or_init(|| {
            let registry = crate::plugin::catalog("gpu-layer.pack").into_iter().fold(
                deep_canvas::registry::Registry::new(deep_canvas::registry::BuildSet::Full),
                deep_canvas::registry::Registry::with,
            );
            crate::plugin::lent(registry)
        })
        .as_ref()
        .ok_or_else(|| refused("render_failed", "the pack build's modules don't seal"))
}

pub(crate) fn parse(call: &Value, planted: Option<Planted>) -> Result<Args, Value> {
    let bad = |what: &str| refused("bad_input", what);
    let path = call["doc"].as_str().ok_or_else(|| bad("doc is a path"))?;
    let text = std::fs::read_to_string(path).map_err(|e| bad(&format!("doc: {e}")))?;
    let mut doc: Value = serde_json::from_str(&text).map_err(|e| bad(&format!("doc: {e}")))?;
    crate::effects::authored::expand(call, planted, &mut doc)?;
    crate::live::shaped(&mut doc).map_err(|(code, path)| refused(code, path))?;
    let snapshots = match call["snapshots"].as_str() {
        Some(dir) => Some((
            PathBuf::from(dir),
            deep_canvas::canon::revision_hash(&doc, &deep_canvas::canon::NoShape)
                .map_err(|e| bad(&format!("doc: {e}")))?,
        )),
        None => None,
    };
    match call["rays"].as_str() {
        Some("off") => {
            let policy =
                (doc.as_object_mut()).map(|d| d.entry("light_policy").or_insert_with(|| json!({})));
            if let Some(p) = policy.and_then(Value::as_object_mut) {
                p.insert("rays".into(), json!("off"));
            }
        }
        Some("auto") | None => {}
        Some(_) => return Err(bad("rays is auto or off")),
    }
    let theme = status::theme_of(call)?;
    let look_def = match &call["look"] {
        Value::String(id) => {
            let manifests = crate::op_transition::manifests(call)?;
            crate::look_ops::pack_def(id, &manifests, planted).ok_or_else(|| {
                refused(
                    "look_unknown",
                    format!("look: {id} isn't a look of the call's packs"),
                )
            })?
        }
        v => v.clone(),
    };
    let look_json = status::themed(&look_def, &theme);
    let assets = crate::color_transform::assets_of(call);
    let mut look = crate::color_transform::look_of(&look_json, &assets, "look", planted)?;
    let status = status::status_of(&look_json)?;
    let states = status::states(call).ok_or_else(|| bad("states maps handles to states"))?;
    let pixel_scale = match &call["pixel_scale"] {
        Value::Null => 1,
        v => v
            .as_u64()
            .filter(|s| (1..=2).contains(s))
            .ok_or_else(|| bad("pixel_scale is 1 or 2"))? as u32,
    };
    let size = pair(&call["size"])
        .filter(|s| s[0] > 0 && s[1] > 0)
        .ok_or_else(|| bad("size is [w, h]"))?
        .map(|s| s * pixel_scale);
    if let Some(d) = doc.as_object_mut() {
        deep_canvas_scene3d::views::hosted(d, json!(size));
        if pixel_scale > 1 {
            d.insert("pixel_scale".into(), json!(pixel_scale));
        }
        if planted == Some(Planted::Named(deep_canvas_scene3d::icons::BAND_BY_DISTANCE)) {
            d.insert(
                "planted".into(),
                json!(deep_canvas_scene3d::icons::BAND_BY_DISTANCE),
            );
        }
        if let Some(track) = call.get("track").filter(|t| !t.is_null()) {
            d.insert("track".into(), track.clone());
        }
    }
    if let (Some(store), Some(items)) = (
        call["store"].as_str().map(std::path::Path::new),
        doc.get_mut("items").and_then(Value::as_object_mut),
    ) {
        for item in items.values_mut() {
            let src = match (item["kind"].as_str(), item.pointer("/params/src")) {
                (Some("vector@1"), Some(Value::String(src))) => src.clone(),
                _ => continue,
            };
            let Ok(bytes) = deep_canvas::stored::read(&src, |name| {
                std::fs::read(store.join(&name[..2]).join(&name[2..])).ok()
            }) else {
                continue;
            };
            if let Some(params) = item.get_mut("params").and_then(Value::as_object_mut) {
                params.insert(
                    "outline".into(),
                    json!({"svg": String::from_utf8_lossy(&bytes)}),
                );
            }
        }
    }
    let frames = call["frames"].as_u64().unwrap_or(1).max(1);
    let fps = call["fps"].as_u64().unwrap_or(60).max(1);
    let mut patches = Vec::new();
    for p in call["patches"].as_array().into_iter().flatten() {
        let (Some(frame), Some(writer)) = (p["frame"].as_u64(), p["writer"].as_str()) else {
            return Err(bad("a patch is {frame, writer, ops}"));
        };
        patches.push((frame, writer.to_string(), p["ops"].clone()));
    }
    let mut targets = call["targets"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .map(str::to_string)
        .collect::<BTreeSet<_>>();
    if call.get("targets").is_none() && call.get("capture").is_some() {
        targets.insert("final".into());
    }
    if targets.iter().any(|t| {
        !matches!(
            t.as_str(),
            "final"
                | "linear"
                | "ids"
                | "pre_tone"
                | "pre_curve"
                | "dirt"
                | "scene"
                | "backdrop"
                | "depth"
                | "reflection"
                | "foam"
                | "ao"
                | "normal"
                | "reflection_hit"
                | "aov"
                | "coc"
                | "checks"
                | "surface"
                | "window_linear"
                | "velocity"
                | "shadow"
                | "shafts"
        )
    }) {
        return Err(bad(
            "targets are final, linear, ids, pre_tone, pre_curve, dirt, scene, backdrop, depth, reflection, foam, ao, normal, reflection_hit, aov, coc, surface, window_linear, velocity, shadow, shafts and checks",
        ));
    }
    let export = match call["class"].as_str() {
        None | Some("live") => false,
        Some("export" | "render_back") => true,
        Some(_) => return Err(bad("class is live, export or render_back")),
    };
    if let Some(n) = call.get("samples").filter(|n| !n.is_null()) {
        look.samples.export = (n.as_u64().filter(|n| export && (1..=4096).contains(n)))
            .ok_or_else(|| bad("samples is 1 to 4,096, on an export or a render_back"))?
            as u32;
    }
    let mut viewer = Vec::new();
    for v in call["viewer"].as_array().into_iter().flatten() {
        let Some(frame) = v["frame"].as_u64() else {
            return Err(bad(
                "a viewer entry is {frame, pointer?, hover?, selection?, readout?}",
            ));
        };
        viewer.push(viewer_of(frame, v));
    }
    let capture = match &call["capture"] {
        Value::String(s) if s == "every" => Capture::Every,
        Value::Array(f) => Capture::Frames(f.iter().filter_map(Value::as_u64).collect()),
        _ => Capture::None,
    };
    let window = match call.get("window") {
        None | Some(Value::Null) => None,
        Some(w) => {
            let page = w["page"].as_array().filter(|p| p.len() == 3).and_then(|p| {
                Some([
                    u8::try_from(p[0].as_u64()?).ok()?,
                    u8::try_from(p[1].as_u64()?).ok()?,
                    u8::try_from(p[2].as_u64()?).ok()?,
                ])
            });
            match (pair(&w["size"]), pair(&w["view"]), page) {
                (Some(size), Some(view), Some(page)) => Some(Window3 {
                    size,
                    view,
                    page,
                    card: crate::frames::card_of(w),
                }),
                _ => return Err(bad("window is {size, view, page}")),
            }
        }
    };
    let latency = call["latency"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_u64)
        .collect();
    let docs = match call.get("docs") {
        None | Some(Value::Null) => BTreeMap::new(),
        Some(Value::Object(d)) => d
            .iter()
            .map(|(h, p)| Some((h.clone(), PathBuf::from(p.as_str()?))))
            .collect::<Option<_>>()
            .ok_or_else(|| bad("docs maps a doc handle to a path"))?,
        Some(_) => return Err(bad("docs maps a doc handle to a path")),
    };
    let mut clicks = Vec::new();
    for c in call["clicks"].as_array().into_iter().flatten() {
        let at = c["at"]
            .as_array()
            .filter(|a| a.len() == 2)
            .and_then(|a| Some([a[0].as_f64()?, a[1].as_f64()?]));
        let (Some(frame), Some(at)) = (c["frame"].as_u64(), at) else {
            return Err(bad("a click is {frame, at: [x, y]}"));
        };
        clicks.push((frame, at));
    }
    let mut packs = Vec::new();
    for p in call["packs"].as_array().into_iter().flatten() {
        let (id, dir) = match (p.as_str(), p["id"].as_str(), p["dir"].as_str()) {
            (Some(dir), ..) => (None, dir),
            (None, Some(id), Some(dir)) => (Some(id.to_string()), dir),
            _ => return Err(bad("a pack is a folder or {id, dir}")),
        };
        packs.push((id, PathBuf::from(dir)));
    }
    let mut evaluate = Vec::new();
    for p in call["evaluate"].as_array().into_iter().flatten() {
        match p.as_str() {
            Some(path) if path.starts_with("items/") => evaluate.push(path.to_string()),
            _ => return Err(bad("evaluate lists paths items/<id>/…")),
        }
    }
    let mut project = Vec::new();
    for p in call["project"].as_array().into_iter().flatten() {
        match p
            .as_array()
            .map(|a| a.iter().map(Value::as_f64).collect::<Option<Vec<_>>>())
        {
            Some(Some(v)) if v.len() == 3 => project.push([v[0], v[1], v[2]]),
            _ => return Err(bad("project lists world points [x, y, z]")),
        }
    }
    let mut sway = Vec::new();
    for id in call["sway"].as_array().into_iter().flatten() {
        match id.as_str() {
            Some(id) => sway.push(id.to_string()),
            None => return Err(bad("sway lists item IDs")),
        }
    }
    let mut preskin = Vec::new();
    for id in call["preskin"].as_array().into_iter().flatten() {
        match id.as_str() {
            Some(id) => preskin.push(id.to_string()),
            None => return Err(bad("preskin lists item IDs")),
        }
    }
    let mut strands = Vec::new();
    for id in call["strands"].as_array().into_iter().flatten() {
        match id.as_str() {
            Some(id) => strands.push(id.to_string()),
            None => return Err(bad("strands lists item IDs")),
        }
    }
    let world = call["world"].as_array().into_iter().flatten();
    let world: Option<Vec<String>> = world.map(|v| v.as_str().map(str::to_string)).collect();
    let after_status = match planted {
        Some(Planted::TransformAfterStatusMarks) => look.color_transform.take(),
        _ => None,
    };
    let dirt = match look_json["bloom"]["dirt"]["texture"].as_str() {
        Some("seeded") | None => None,
        Some(sha) => Some(sha.to_string()),
    };
    Ok(Args {
        after_status,
        axes: call["axes"].as_bool().unwrap_or(false),
        world: world.ok_or_else(|| bad("world lists item IDs"))?,
        packs,
        evaluate,
        project,
        sway,
        preskin,
        strands,
        docs,
        doc,
        call: call.clone(),
        look,
        look_json,
        selection: call["selection"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .map(str::to_string)
            .collect(),
        from: call["from"].as_u64().unwrap_or(0),
        timings: call["timings"].as_bool().unwrap_or(false),
        trail: call["trail"].as_bool().unwrap_or(false),
        one_sample: match call.get("msaa") {
            None => false,
            Some(n) if n == 1 => true,
            Some(_) => return Err(refused("bad_input", "msaa is 1")),
        },
        size,
        frames,
        fps,
        patches,
        targets,
        capture,
        rings: call["rings"].as_bool().unwrap_or(false),
        shore: call["shore"].as_bool().unwrap_or(false),
        read: call["read"]
            .as_array()
            .map(|r| {
                r.iter()
                    .filter_map(|x| x.as_str().map(String::from))
                    .collect()
            })
            .unwrap_or_default(),
        cull_on_cpu: match call["cull"].as_str() {
            None => false,
            Some("cpu") => true,
            Some(_) => return Err(refused("bad_input", "cull is \"cpu\" when it's given")),
        },
        cull_report: call["cull_report"].as_bool().unwrap_or(false),
        occlusion_off: match call["occlusion"].as_str() {
            None => false,
            Some("off") => true,
            Some(_) => return Err(refused("bad_input", "occlusion is \"off\" when it's given")),
        },
        lose_at: call["lose_device_at"].as_u64(),
        paint: json!({"fold": call["fold"], "match": call["match"], "probe": call["probe"]}),
        seeks: call["seeks"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|s| Some((s["after"].as_u64()?, s["to"].as_u64()?)))
            .collect(),
        window,
        latency,
        counts: call["counts"].as_bool().unwrap_or(false),
        ground_points: points_of(call, "ground_points")?,
        cover_points: points_of(call, "cover_points")?,
        paper: Map::from_iter(assets.iter().map(|(k, p)| (k.clone(), json!(p)))),
        assets,
        uris: call["uris"]
            .as_object()
            .into_iter()
            .flatten()
            .map(|(sha, m)| {
                let m = m
                    .as_object()
                    .into_iter()
                    .flatten()
                    .filter_map(|(u, s)| Some((u.clone(), s.as_str()?.to_string())))
                    .collect();
                (sha.clone(), m)
            })
            .collect(),
        licenses: call["licenses"]
            .as_object()
            .map(|m| m.iter().map(|(k, v)| (k.clone(), v.clone())).collect())
            .unwrap_or_default(),
        store: call["store"].as_str().map(PathBuf::from),
        imports: call["imports"].as_bool().unwrap_or(false),
        receipt: call["receipt"].as_bool().unwrap_or(false),
        snapshots,
        instances: call["instances"].as_bool().unwrap_or(false),
        finite: call["finite"].as_bool().unwrap_or(false),
        noise: call["render_noise"]
            .as_bool()
            .unwrap_or(false)
            .then(Default::default),
        errors: call["errors"].as_bool().unwrap_or(false),
        labels: call["labels"].as_bool().unwrap_or(false),
        clicks,
        hit_margin: call
            .pointer("/hit/margin")
            .and_then(Value::as_u64)
            .map_or(3, |m| m.min(64) as i64),
        cutaway: call.get("cutaway").filter(|c| !c.is_null()).cloned(),
        states,
        drawn_in: if theme == "dark" && planted != Some(Planted::StatusColorsInDark) {
            "dark"
        } else {
            "light"
        },
        theme,
        status,
        cold: call["cold"].as_bool().unwrap_or(false),
        surface: surface_of(call.get("surface")).map_err(|e| bad(&e))?,
        hidden: call["hidden"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .map(str::to_string)
            .collect(),
        cascades: call["cascades"].as_bool().unwrap_or(false),
        shadows: call["shadows"].as_bool().unwrap_or(false),
        lod: call["lod"].as_bool().unwrap_or(false),
        light_cut: call["light_cut"].as_bool().unwrap_or(false),
        clusters: call["clusters"].as_bool().unwrap_or(false),
        atmosphere: call["atmosphere"].as_bool().unwrap_or(false),
        environment: call["environment"].as_bool().unwrap_or(false),
        probes: call["probes"].as_bool().unwrap_or(false),
        probe_points: pixels_of(call, "probe_points")?,
        volumes: call["volumes"].as_bool().unwrap_or(false),
        fog_points: pixels_of(call, "fog_points")?,
        effects_off: match call["rung"].as_str() {
            None => false,
            Some(name) => !deep_gpu::meter::Rung::parse(name)
                .ok_or_else(|| refused("bad_input", "rung is one of the ladder's rungs"))?
                .effects(),
        },
        overlays: call["overlays"].as_bool().unwrap_or(false),
        masks: call["masks"].as_bool().unwrap_or(false),
        export,
        viewer,
        history: inputs(call)?,
        hdr: crate::hdr::Hdr::parse(call)?,
        dirt,
        reduced_motion: call["reduced_motion"] == true,
        footprints: call["footprints"] == true,
        strokes: call["strokes"] == true,
        trails: call["trails"].as_array().map(|a| {
            a.iter()
                .filter_map(Value::as_str)
                .map(str::to_string)
                .collect()
        }),
    })
}

fn viewer_of(frame: u64, v: &Value) -> Viewer {
    let readout = match (
        v.pointer("/readout/item").and_then(Value::as_str),
        v.pointer("/readout/text"),
    ) {
        (Some(item), Some(text)) => Some((item.to_string(), text.clone())),
        _ => None,
    };
    Viewer {
        frame,
        pointer: v
            .get("pointer")
            .map(|p| Some([p[0].as_f64()?, p[1].as_f64()?])),
        hover: v.get("hover").map(|h| h.as_str().map(str::to_string)),
        selection: v.get("selection").and_then(Value::as_array).map(|sel| {
            sel.iter()
                .filter_map(Value::as_str)
                .map(str::to_string)
                .collect()
        }),
        readout,
    }
}

fn inputs(call: &Value) -> Result<Inputs, Value> {
    let bad = |what: &str| refused("bad_input", what);
    let list = |key: &str| call[key].as_array().cloned().unwrap_or_default();
    let mut stalls = Vec::new();
    for s in list("stalls") {
        match (s["after"].as_u64(), s["ms"].as_u64()) {
            (Some(after), Some(ms)) => stalls.push((after, ms)),
            _ => return Err(bad("a stall is {after, ms}")),
        }
    }
    let mut scrubs = Vec::new();
    for s in list("scrubs") {
        let through: Option<Vec<u64>> = s["through"]
            .as_array()
            .map(|t| t.iter().filter_map(Value::as_u64).collect());
        match (s["after"].as_u64(), through, s["release"].as_u64()) {
            (Some(after), Some(through), Some(release)) => scrubs.push((after, through, release)),
            _ => return Err(bad("a scrub is {after, through: [frame], release}")),
        }
    }
    let mut cameras = Vec::new();
    for v in list("viewer") {
        if let (Some(frame), Some(c)) = (v["frame"].as_u64(), v.get("camera")) {
            let azimuth = c["azimuth"]
                .as_f64()
                .ok_or_else(|| bad("a viewer's camera is {azimuth: deg}"))?;
            cameras.push((frame, azimuth));
        }
    }
    let determinism = match call.pointer("/determinism/at_times") {
        None => None,
        Some(t) => Some(
            t.as_array()
                .and_then(|t| t.iter().map(Value::as_i64).collect::<Option<Vec<_>>>())
                .ok_or_else(|| bad("determinism.at_times lists times in flicks"))?,
        ),
    };
    Ok(Inputs {
        cap: call["cap"].as_u64().filter(|c| *c > 0),
        stalls,
        scrubs,
        cameras,
        determinism,
        draw_only: call["draw_only"].as_u64(),
        hash128: call["hash128"].as_bool().unwrap_or(false),
    })
}

pub(crate) fn install(packs: &[(Option<String>, PathBuf)]) -> Result<Packs, Value> {
    let read = |p: &std::path::Path| -> Result<Value, Value> {
        let at = |e: String| refused("bad_input", format!("{}: {e}", p.display()));
        let text = std::fs::read_to_string(p).map_err(|e| at(e.to_string()))?;
        serde_json::from_str(&text).map_err(|e| at(e.to_string()))
    };
    let mut out = Packs::default();
    for (id, dir) in packs {
        let mut manifest = read(&dir.join("pack.json"))?;
        let Some(fields) = manifest.as_object_mut() else {
            return Err(refused(
                "bad_input",
                format!("{}: a pack is an object", dir.display()),
            ));
        };
        let id = id.clone().unwrap_or_else(|| {
            format!(
                "deepbuild/{}",
                fields
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or_default()
            )
        });
        fields.insert("id".into(), json!(id));
        if let Some(Value::Object(recipes)) = fields.get_mut("recipes") {
            for entry in recipes.values_mut() {
                if let Some(file) = entry.as_str() {
                    *entry = read(&dir.join(file))?;
                }
            }
        }
        crate::effects::authored::admitting(&id, dir, || {
            out.admit(&manifest, pack_sealed()?)
                .map(|_| ())
                .map_err(|issues| issues_refused(&issues))
        })?;
    }
    Ok(out)
}

fn issues_refused(issues: &[Issue]) -> Value {
    json!({"code": "refused", "issues": issues.iter().map(Issue::to_json).collect::<Vec<_>>()})
}

pub(crate) fn packed(doc: &Value) -> bool {
    doc["packs"].as_array().is_some_and(|p| !p.is_empty())
}

pub(crate) fn lowered(doc: &Value, packs: &Packs) -> Result<Value, Value> {
    let checked = check_packed(doc, pack_sealed()?, packs);
    if !checked.ok && checked.expansions.is_empty() {
        let errors: Vec<Issue> = checked
            .issues
            .into_iter()
            .filter(|i| i.severity == "error")
            .collect();
        return Err(issues_refused(&errors));
    }
    Ok(checked.lowered)
}

pub(crate) fn paint_checked(doc: &Value, packs: &Packs) -> Result<(), Value> {
    let errors: Vec<Issue> = check_packed(doc, pack_sealed()?, packs)
        .issues
        .into_iter()
        .filter(|i| {
            i.severity == "error" && (i.code.starts_with("paint.") || i.code == "over_budget")
        })
        .collect();
    if errors.is_empty() {
        Ok(())
    } else {
        Err(issues_refused(&errors))
    }
}

pub(crate) fn apply_patch(
    doc: &mut Value,
    writer: &str,
    ops: &Value,
    seq: usize,
) -> Result<(), Value> {
    let layer = writer_layer(doc, writer).map_err(|i| refused(i.code, i.what.clone()))?;
    let id = doc["id"].as_str().unwrap_or_default().to_string();
    let patch = json!({
        "patch": format!("01JB7F0000000000000000{seq:04}"),
        "doc": id,
        "base": 0,
        "reason": "a view3d patch",
        "ops": ops,
    });
    let knows = |_: &str| true;
    let writing = Writing {
        layer: &layer,
        writer,
        you: false,
        base: None,
        knows: &knows,
        packs: None,
    };
    apply_ops(doc, &patch, "patches/0", &id, &writing)
        .map(|_| ())
        .map_err(|i| refused(i.code, format!("{}: {}", i.path, i.what)))
}

pub(crate) fn set_template(doc: &mut Value, item: &str, text: &Value) -> Result<(), Value> {
    let at = format!("/items/{item}/params/template");
    match doc.pointer_mut(&at) {
        Some(slot) => {
            *slot = text.clone();
            Ok(())
        }
        None => Err(refused("bad_input", format!("viewer: readout {item}"))),
    }
}

pub(crate) fn compiled(doc: &Value) -> Option<Program> {
    doc.as_object().and_then(|doc| Program::compile(doc).ok())
}

pub(crate) fn worlds(
    doc: &Value,
) -> Result<BTreeMap<String, deep_canvas_scene3d::fixtures::World>, Value> {
    let mut worlds = BTreeMap::new();
    for (id, item) in doc["items"].as_object().into_iter().flatten() {
        if item["kind"] == "fixture.world@1" {
            let w =
                deep_canvas_scene3d::fixtures::bake(&item["params"], &format!("items/{id}/params"))
                    .map_err(|r| refused(r.code, r.path))?;
            worlds.insert(id.clone(), w);
        }
    }
    Ok(worlds)
}

pub(crate) fn edged(
    doc: Value,
    t: i64,
    planted: Option<Planted>,
    last: &mut Option<Vec<(String, deep_canvas_scene3d::scene::Edge)>>,
) -> Result<Value, Value> {
    use deep_canvas_scene3d::scene::{bound, view_values};
    let now = view_values(&doc, t, crate::axes::plant_name(planted))
        .map_err(|r| refused(r.code, r.path))?;
    if now.is_empty() {
        return Ok(doc);
    }
    let read = match last.replace(now.clone()) {
        Some(before) if planted == Some(Planted::EdgeFromPreviousFrame) => before,
        _ => now,
    };
    bound(&doc, t, &read).map_err(|r| refused(r.code, r.path))
}

pub(crate) fn turn(doc: &Value, scene: &mut Scene, t: i64, azimuth: f64) -> Result<(), Value> {
    if azimuth == 0.0 {
        return Ok(());
    }
    let program =
        deep_canvas_scene3d::frames::Frames::compile(doc).map_err(|r| refused(r.code, r.path))?;
    let offsets = Offsets {
        azimuth,
        ..Offsets::default()
    };
    scene.camera =
        deep_canvas_scene3d::frames::turned_camera(doc, &program, scene, t, scene.size, &offsets)
            .map_err(|r| refused(r.code, r.path))?;
    Ok(())
}

pub(crate) fn lensed(
    pictures: &mut crate::insets::Pictures,
    (key, look, pointer, smallest): (&Key, &Look3, Option<[f64; 2]>, f64),
    doc: &Value,
    scene: &mut Scene,
) -> Result<Option<reading::Lens>, Value> {
    let viewer = reading::Viewer {
        pointer,
        focus: None,
    };
    let open = pointer.and_then(|_| reading::open(doc, scene, &viewer, smallest));
    let lens = open.map(|open| open.staged(doc, look, scene));
    pictures.paint(key, scene)?;
    Ok(lens.map(|lens| reading::painted(lens, scene)))
}

pub(crate) fn in_look_status(
    planted: Option<Planted>,
    look_json: &Value,
) -> Result<Option<Status>, Value> {
    if planted != Some(Planted::StatusInLook) {
        return Ok(None);
    }
    status::status_of(look_json)
}

pub(crate) fn dirt_png(
    assets: &BTreeMap<String, PathBuf>,
    sha: &str,
) -> Result<deep_canvas_effects::interp::Image, Value> {
    let path = "look/bloom/dirt/texture";
    let file = assets
        .get(sha)
        .ok_or_else(|| refused("asset_missing", path))?;
    let bytes = std::fs::read(file).map_err(|_| refused("asset_missing", path))?;
    let img = image::load_from_memory(&bytes)
        .map_err(|_| refused("out_of_range", path))?
        .to_rgba8();
    let mut out = deep_canvas_effects::interp::Image::new(img.width(), img.height());
    for (p, px) in out.px.iter_mut().zip(img.pixels()) {
        let d = f64::from(px.0[0]) / 255.0;
        *p = [d, d, d, 1.0];
    }
    Ok(out)
}

fn pixels_of(call: &Value, name: &str) -> Result<Option<Vec<[f64; 2]>>, Value> {
    let asked = &call[name];
    if asked.is_null() {
        return Ok(None);
    }
    let at: Option<Vec<[f64; 2]>> = asked.as_array().and_then(|a| {
        a.iter()
            .map(|p| Some([p.get(0)?.as_f64()?, p.get(1)?.as_f64()?]))
            .collect()
    });
    at.map(Some)
        .ok_or_else(|| refused("bad_input", format!("{name} is [[x, y]] in view px")))
}

fn points_of(call: &Value, name: &str) -> Result<Option<Points>, Value> {
    let asked = &call[name];
    if asked.is_null() {
        return Ok(None);
    }
    let at: Option<Vec<[f64; 2]>> = asked["at"].as_array().and_then(|a| {
        a.iter()
            .map(|p| Some([p.get(0)?.as_f64()?, p.get(1)?.as_f64()?]))
            .collect()
    });
    match (asked["item"].as_str(), at) {
        (Some(item), Some(at)) => Ok(Some((item.to_string(), at))),
        _ => Err(refused(
            "bad_input",
            format!("{name} is {{item, at: [[x, z]]}}"),
        )),
    }
}

pub fn call(app: &mut App, out: &str, call: &Value) -> Value {
    match crate::finals::whole(app, out, call, |app, out| run(app, out, call)) {
        Ok(v) | Err(v) => v,
    }
}

fn run(app: &mut App, out: &str, call: &Value) -> Result<Value, Value> {
    run_view(app, out, call, &mut None)
}

fn run_view(app: &mut App, out: &str, call: &Value, sub: &mut Option<Sub>) -> Result<Value, Value> {
    let started = std::time::Instant::now();
    let mut args = parse(call, app.planted)?;
    let mut named = crate::regions::looks_of(call, Some(&args.theme))?;
    let reduced_motion = args.reduced_motion;
    args.look.reduced_motion = reduced_motion;
    for n in named.values_mut() {
        n.look.reduced_motion = reduced_motion;
    }
    let mut timeline = crate::regions::timeline_of(&args.doc, |n| named.get(n).map(|x| &x.json))?;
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
    let text_floor = std::iter::once((None, text_floor(&args.look_json)))
        .chain(
            named
                .iter()
                .map(|(name, n)| (Some(name.clone()), text_floor(&n.json))),
        )
        .collect();
    let packs = install(&args.packs)?;
    let broken = deep_canvas_effects::module::binding_refusals(&args.doc);
    if !broken.is_empty() {
        return Err(json!({"code": "refused", "issues": broken}));
    }
    let mut broken = deep_canvas_scene3d::inset::refusals(&args.doc);
    broken.extend(deep_canvas_scene3d::probe::refusals(&args.doc));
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
    let evidence = call["evidence"].as_str().map(std::path::Path::new);
    let (breakables, worlds) =
        crate::physics::bake(&mut args.doc, &call["tracks"], &mut args.assets, evidence)?;
    let (operators, images) =
        crate::particles::refuse(app, call, &mut args.doc, &args.assets, &worlds)?;
    crate::trails::refuse(&args.doc)?;
    let bakes = crate::probes::Bakes::of(app, out, call, &args.assets)?;
    let determinism = args.history.determinism.clone();
    let fps = args.fps;
    let errors = args.errors;
    let noise = args.noise.clone();
    if errors {
        crate::session3::raised(app);
    }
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
        images,
        shown,
        bakes,
        breakables,
    };
    let played = view3d::play(app, out, prepared, sub).map_err(Value::from)?;
    let mut reply = played.reply();
    if let Some(frames) = noise {
        let report = deep_canvas_loop::noise::report(&Value::Null, &Value::Null, &frames.borrow());
        reply["render_noise"] = json!(report.results);
    }
    if errors {
        reply["device_errors"] = json!(crate::session3::raised(app));
    }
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

const MAIN_ONLY: [&str; 16] = [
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
    "preskin",
    "strands",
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

impl Args {
    pub(crate) fn apply_cutaway(
        &self,
        scene: &mut Scene,
        composed: &Value,
    ) -> Result<(), crate::refusal::Refusal> {
        if let Some(c) = &self.cutaway {
            let look = &self.look;
            let mut cut = deep_canvas_scene3d::cut::cutaway(
                "view",
                c,
                "cutaway",
                |r| {
                    look.role(r)
                        .map(|c| c.map(|v| deep_canvas::color::srgb_decode(f64::from(v) / 255.0)))
                },
                look.basis == deep_canvas_scene3d::look::Basis::Physical,
            )
            .map_err(|r| crate::refusal::Refusal::new(r.code, r.path))?;
            if let Some(doc) = composed.as_object() {
                cut.resolve(doc, "cutaway")
                    .map_err(|r| crate::refusal::Refusal::new(r.code, r.path))?;
            }
            scene.set_cutaway(Some(cut));
        }
        Ok(())
    }
}
