use std::collections::{BTreeMap, BTreeSet};
use std::ffi::{c_char, c_void, CStr};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock, PoisonError};

use deep_canvas_effects::{check, graph, module};
use deep_canvas_scene3d::light;
use deep_canvas_scene3d::scene::Scene;
use deep_gpu::seam::Clock;
use deep_scene3d_render::path::guiding::{Grow, Guiding, Record, Tree};
use deep_scene3d_render::path::manifold::Caustics;
use deep_scene3d_render::path::{self, tiles, Caught, Failure, Final, Finish, Stop, Traced};
use serde_json::{json, Map, Value};

use crate::frames::hex;
use crate::refusal::Refusal;
use crate::regions::Named;
use crate::session3::{self, Drawn, Opened};
use crate::view3d_args::Args;
use crate::view3d_reply::{write_named, Row};
use crate::{App, Planted};

pub(crate) mod manifold;
mod matched;
use matched::{matched, mean_log_bgra, still_log, Reference, AS_LIVE};

const SHUTTER: usize = 8;

const SHOWN: [&str; 7] = [
    "cutaway",
    "hidden",
    "patches",
    "reduced_motion",
    "selection",
    "states",
    "viewer",
];

pub(crate) fn shutter(
    open: Option<f64>,
    mut scene_at: impl FnMut(i64) -> Result<Scene, Refusal>,
) -> Result<path::Shutter, Refusal> {
    let Some(open) = open else {
        return Ok(Vec::new());
    };
    (0..SHUTTER)
        .map(|k| {
            let at = (k as f64 + 0.5) / SHUTTER as f64 - 0.5;
            Ok(path::models(&scene_at((at * open).round() as i64)?))
        })
        .collect()
}

pub const PLANTED: [&str; 12] = [
    "seed_from_render_order",
    "nan_in_frame_12",
    "final_falls_back_to_raster",
    "default_lobe_for_light_response",
    "denoiser_reads_previous_frame",
    "denoise_multiplies_albedo_again",
    "final_key_omits_denoise",
    "final_untiled",
    LEAVES_LOSS,
    IN_COMPLETION_ORDER,
    KEPT_FROM_PREVIOUS_FRAME,
    IGNORES_IOR_RATIO,
];

const LEAVES_LOSS: &str = "loss_leaves_files_and_drops_frames";
const IN_COMPLETION_ORDER: &str = "train_in_completion_order";
const KEPT_FROM_PREVIOUS_FRAME: &str = "tree_kept_from_previous_frame";
const IGNORES_IOR_RATIO: &str = "manifold_ignores_ior_ratio";

fn planted(app: Option<Planted>, name: &str) -> bool {
    matches!(app, Some(Planted::Named(n)) if n == name)
}

pub(crate) struct Asked {
    samples: u32,
    bounces: u32,
    roulette_after: u32,
    denoise: bool,
    unbiased: bool,
    beam: bool,
    batch: u32,
    alpha: bool,
    stop: Option<Stop>,
    guiding: Option<Guiding>,
    caustics: Option<Caustics>,
    iou: f64,
    exposure: f64,
    oracle: Option<(PathBuf, u64)>,
}

fn bad(what: &str) -> Refusal {
    Refusal::new("bad_input", what)
}

pub(crate) fn asked(
    call: &Value,
    assets: &std::collections::BTreeMap<String, PathBuf>,
) -> Result<Option<Asked>, Refusal> {
    let export = &call["export"];
    match export["frames"].as_str() {
        None | Some("realtime") => return Ok(None),
        Some("path_traced") => {}
        Some(_) => return Err(bad("export.frames is realtime or path_traced")),
    }
    let path = &export["path"];
    let whole_in = |of: &Value, k: &str, d: u32, lo: u64, hi: u64| -> Result<u32, Refusal> {
        match &of[k.rsplit('.').next().unwrap_or(k)] {
            Value::Null => Ok(d),
            v => v
                .as_u64()
                .filter(|n| (lo..=hi).contains(n))
                .map(|n| n as u32)
                .ok_or_else(|| {
                    bad(&format!(
                        "export.path.{k} is a whole number from {lo} to {hi}"
                    ))
                }),
        }
    };
    let whole = |k: &str, d, lo, hi| whole_in(path, k, d, lo, hi);
    let stop = match &path["stop"] {
        Value::Null => None,
        s => Some(Stop {
            noise: (s["noise"].as_f64())
                .filter(|n| *n > 0.0 && n.is_finite())
                .ok_or_else(|| bad("export.path.stop.noise is a number over 0"))?
                as f32,
            min: whole_in(s, "stop.min", 64, 1, 65_536)?,
            every: whole_in(s, "stop.every", 64, 1, 65_536)?,
        }),
    };
    let denoise = match path["denoise"].as_str() {
        None | Some("none") => false,
        Some("oidn") => true,
        Some(_) => return Err(bad("export.path.denoise is none or oidn")),
    };
    let alpha = match export["video"]["alpha"].as_str() {
        None => false,
        Some("straight") => true,
        Some(_) => return Err(bad("export.video.alpha is straight: a PNG holds no other")),
    };
    let unbiased = path["unbiased"].as_bool().unwrap_or(false);
    let biasing = [("denoise", denoise), ("stop", !path["stop"].is_null())];
    if let Some((setting, _)) = biasing.iter().find(|(_, on)| unbiased && *on) {
        return Err(Refusal::new(
            "biased_reference",
            format!("export.path.{setting} is on, and an unbiased final takes no setting that biases it"),
        ));
    }
    let unit = |k: &str, d: f64| -> Result<f64, Refusal> {
        match &export["match"][k] {
            Value::Null => Ok(d),
            v => v
                .as_f64()
                .filter(|x| *x >= 0.0 && x.is_finite())
                .ok_or_else(|| bad(&format!("export.match.{k} is a number at least 0"))),
        }
    };
    let guiding = match &path["guiding"] {
        Value::Null => None,
        g if !g.is_object() => {
            return Err(bad(
                "export.path.guiding is {train_samples, max_nodes, bsdf_fraction}",
            ))
        }
        g => {
            let fraction = match &g["bsdf_fraction"] {
                Value::Null => Some(0.5),
                f => f.as_f64().filter(|f| (0.25..=1.0).contains(f)),
            };
            let (train_times, max_nodes, bsdf_fraction) = limit_tried();
            Some(Guiding {
                train_times: train_times.unwrap_or(1),
                train_samples: whole_in(g, "guiding.train_samples", 16, 1, 65_535)?,
                max_nodes: max_nodes.unwrap_or(whole_in(
                    g,
                    "guiding.max_nodes",
                    32_768,
                    2,
                    u64::from(u32::MAX),
                )?),
                bsdf_fraction: bsdf_fraction.unwrap_or(fraction.ok_or_else(|| {
                    bad("export.path.guiding.bsdf_fraction is a number from 0.25 to 1")
                })? as f32),
            })
        }
    };
    let samples = whole("samples", 1024, 1, 65_536)?;
    if guiding.is_some_and(|g| g.train_samples >= samples) {
        return Err(bad(
            "export.path.guiding.train_samples is under export.path.samples, which counts them",
        ));
    }
    let oracle = match &call["oracle"] {
        Value::Null => None,
        o => {
            let still = o["still"].as_str().and_then(|s| assets.get(s));
            match (still, o["frame"].as_u64()) {
                (Some(p), Some(f)) => Some((p.clone(), f)),
                _ => return Err(bad("oracle is {still: a sha in assets, frame}")),
            }
        }
    };
    Ok(Some(Asked {
        samples,
        bounces: whole("bounces", 8, 1, 255)?,
        roulette_after: whole("roulette_after", 3, 0, 255)?,
        denoise,
        unbiased,
        beam: path["beam"].as_bool().unwrap_or(false),
        batch: whole("batch", 0, 1, 65_536)?,
        alpha,
        stop,
        guiding,
        caustics: manifold::caustics(path)?,
        iou: unit("iou", 0.99)?,
        exposure: unit("exposure", 0.33)?,
        oracle,
    }))
}

fn limit_tried() -> (Option<u32>, Option<u32>, Option<f32>) {
    let Ok(tried) = std::env::var("DEEP_4003_LIMIT") else {
        return (None, None, None);
    };
    let parts: Vec<&str> = tried.split(',').collect();
    let [times, nodes, fraction] = parts[..] else {
        panic!("DEEP_4003_LIMIT is times,nodes,fraction");
    };
    (
        Some(times.parse().expect("times")),
        Some(nodes.parse().expect("nodes")),
        Some(fraction.parse().expect("fraction")),
    )
}

fn grower(guiding: Option<Guiding>, app: &App) -> Option<Grow> {
    let max_nodes = guiding?.max_nodes;
    let kept = planted(app.planted, KEPT_FROM_PREVIOUS_FRAME);
    let in_completion_order = planted(app.planted, IN_COMPLETION_ORDER);
    let threads = app.training_threads.unwrap_or_else(|| {
        std::thread::available_parallelism().map_or(1, std::num::NonZeroUsize::get)
    });
    let before = Mutex::new(Vec::new());
    Some(Arc::new(move |training: &[Record]| {
        if !kept {
            let tree = Tree::build(training, max_nodes, threads, in_completion_order);
            if let Ok(path) = std::env::var("DEEP_4003_SIZES") {
                let sizes = format!("{} records, {} nodes", training.len(), tree.nodes());
                std::fs::write(path, sizes).expect("the sizes are written");
            }
            return tree;
        }
        let mut records = before.lock().unwrap_or_else(PoisonError::into_inner);
        records.extend_from_slice(training);
        Tree::build(&records, max_nodes, threads, in_completion_order)
    }))
}

type NewDevice = unsafe extern "C" fn(i32) -> *mut c_void;
type OnHandle = unsafe extern "C" fn(*mut c_void);
type DeviceError = unsafe extern "C" fn(*mut c_void, *mut *const c_char) -> i32;
type NewFilter = unsafe extern "C" fn(*mut c_void, *const c_char) -> *mut c_void;
type SetImage = unsafe extern "C" fn(
    *mut c_void,
    *const c_char,
    *mut c_void,
    i32,
    usize,
    usize,
    usize,
    usize,
    usize,
);
type SetBool = unsafe extern "C" fn(*mut c_void, *const c_char, bool);

struct Oidn {
    new_device: NewDevice,
    commit_device: OnHandle,
    device_error: DeviceError,
    release_device: OnHandle,
    new_filter: NewFilter,
    set_image: SetImage,
    set_bool: SetBool,
    commit_filter: OnHandle,
    execute: OnHandle,
    release_filter: OnHandle,
    tool: String,
    weights: String,
}

const OIDN_LIBRARIES: [&str; 3] = [
    "libOpenImageDenoise.2.dylib",
    "/opt/homebrew/lib/libOpenImageDenoise.2.dylib",
    "/usr/local/lib/libOpenImageDenoise.2.dylib",
];

fn load_oidn() -> Result<Oidn, String> {
    let mut handle = std::ptr::null_mut();
    let mut opened = None;
    for name in OIDN_LIBRARIES {
        let c = std::ffi::CString::new(name).map_err(|e| e.to_string())?;
        handle = unsafe { libc::dlopen(c.as_ptr(), libc::RTLD_NOW | libc::RTLD_LOCAL) };
        if !handle.is_null() {
            opened = Some(name);
            break;
        }
    }
    let Some(opened) = opened else {
        return Err(
            "Open Image Denoise 2 is not installed (brew install open-image-denoise)".into(),
        );
    };
    let symbol = |name: &CStr| -> Result<*mut c_void, String> {
        let p = unsafe { libc::dlsym(handle, name.as_ptr()) };
        if p.is_null() {
            Err(format!("{opened} has no {}", name.to_string_lossy()))
        } else {
            Ok(p)
        }
    };
    let new_device = symbol(c"oidnNewDevice")?;
    let get_int: unsafe extern "C" fn(*mut c_void, *const c_char) -> i32 =
        unsafe { std::mem::transmute(symbol(c"oidnGetDeviceInt")?) };
    let mut info: libc::Dl_info = unsafe { std::mem::zeroed() };
    let found = unsafe { libc::dladdr(new_device, &mut info) } != 0 && !info.dli_fname.is_null();
    let library = found.then(|| {
        PathBuf::from(
            unsafe { CStr::from_ptr(info.dli_fname) }
                .to_string_lossy()
                .into_owned(),
        )
    });
    let mut oidn = Oidn {
        new_device: unsafe { std::mem::transmute::<*mut c_void, NewDevice>(new_device) },
        commit_device: unsafe {
            std::mem::transmute::<*mut c_void, OnHandle>(symbol(c"oidnCommitDevice")?)
        },
        device_error: unsafe {
            std::mem::transmute::<*mut c_void, DeviceError>(symbol(c"oidnGetDeviceError")?)
        },
        release_device: unsafe {
            std::mem::transmute::<*mut c_void, OnHandle>(symbol(c"oidnReleaseDevice")?)
        },
        new_filter: unsafe {
            std::mem::transmute::<*mut c_void, NewFilter>(symbol(c"oidnNewFilter")?)
        },
        set_image: unsafe {
            std::mem::transmute::<*mut c_void, SetImage>(symbol(c"oidnSetSharedFilterImage")?)
        },
        set_bool: unsafe {
            std::mem::transmute::<*mut c_void, SetBool>(symbol(c"oidnSetFilterBool")?)
        },
        commit_filter: unsafe {
            std::mem::transmute::<*mut c_void, OnHandle>(symbol(c"oidnCommitFilter")?)
        },
        execute: unsafe {
            std::mem::transmute::<*mut c_void, OnHandle>(symbol(c"oidnExecuteFilter")?)
        },
        release_filter: unsafe {
            std::mem::transmute::<*mut c_void, OnHandle>(symbol(c"oidnReleaseFilter")?)
        },
        tool: String::new(),
        weights: String::new(),
    };
    let version = unsafe {
        let device = (oidn.new_device)(1);
        if device.is_null() {
            return Err("Open Image Denoise has no CPU device".into());
        }
        (oidn.commit_device)(device);
        let v = [c"versionMajor", c"versionMinor", c"versionPatch"]
            .map(|k| get_int(device, k.as_ptr()));
        (oidn.release_device)(device);
        format!("{}.{}.{}", v[0], v[1], v[2])
    };
    let core = library.as_ref().and_then(|l| {
        let dir = std::fs::canonicalize(l).ok()?.parent()?.to_path_buf();
        let core = dir.join(format!("libOpenImageDenoise_core.{version}.dylib"));
        core.exists().then_some(core)
    });
    let weights_from = core
        .or(library)
        .ok_or("Open Image Denoise's library has no path")?;
    let bytes = std::fs::read(&weights_from).map_err(|e| e.to_string())?;
    oidn.tool = format!("oidn@{version}");
    oidn.weights = hex(&bytes);
    Ok(oidn)
}

fn oidn() -> Result<&'static Oidn, String> {
    // fixed: load_oidn, one library's entry points, tool name and weights hash, once a process
    static LOADED: OnceLock<Result<Oidn, String>> = OnceLock::new();
    LOADED.get_or_init(load_oidn).as_ref().map_err(Clone::clone)
}

fn denoised(
    o: &Oidn,
    size: [u32; 2],
    color: &[[f32; 4]],
    guides: Option<[&[[f32; 3]]; 2]>,
) -> Result<Vec<[f32; 3]>, String> {
    let (w, h) = (size[0] as usize, size[1] as usize);
    let mut color: Vec<[f32; 3]> = color.iter().map(|c| [c[0], c[1], c[2]]).collect();
    let mut output = vec![[0.0f32; 3]; w * h];
    unsafe {
        let device = (o.new_device)(1);
        if device.is_null() {
            return Err("Open Image Denoise has no CPU device".into());
        }
        (o.commit_device)(device);
        let run = |images: &[(&CStr, *mut [f32; 3])], flags: &[&CStr]| {
            let filter = (o.new_filter)(device, c"RT".as_ptr());
            for (name, image) in images {
                (o.set_image)(filter, name.as_ptr(), image.cast(), 3, w, h, 0, 12, 12 * w);
            }
            for flag in flags {
                (o.set_bool)(filter, flag.as_ptr(), true);
            }
            (o.commit_filter)(filter);
            (o.execute)(filter);
            (o.release_filter)(filter);
        };
        let light = (c"color", color.as_mut_ptr());
        let cleaned = (c"output", output.as_mut_ptr());
        if let Some(guides) = guides {
            let [mut albedo, mut normal] = guides.map(|g| (g.to_vec(), vec![[0.0f32; 3]; w * h]));
            run(
                &[
                    (c"albedo", albedo.0.as_mut_ptr()),
                    (c"output", albedo.1.as_mut_ptr()),
                ],
                &[],
            );
            run(
                &[
                    (c"normal", normal.0.as_mut_ptr()),
                    (c"output", normal.1.as_mut_ptr()),
                ],
                &[],
            );
            run(
                &[
                    light,
                    (c"albedo", albedo.1.as_mut_ptr()),
                    (c"normal", normal.1.as_mut_ptr()),
                    cleaned,
                ],
                &[c"hdr", c"cleanAux"],
            );
        } else {
            run(&[light, cleaned], &[]);
        }
        let mut said: *const c_char = std::ptr::null();
        let error = (o.device_error)(device, &mut said);
        (o.release_device)(device);
        if error != 0 {
            let said = if said.is_null() {
                String::new()
            } else {
                CStr::from_ptr(said).to_string_lossy().into_owned()
            };
            return Err(format!("Open Image Denoise failed ({error}): {said}"));
        }
    }
    Ok(output)
}

fn clean_shadow(o: &Oidn, size: [u32; 2], caught: &Caught) -> Result<Vec<f32>, String> {
    let share = caught.share_behind_items(size);
    let shadow: Vec<[f32; 4]> = share.iter().map(|s| [*s, *s, *s, 1.0]).collect();
    let clean = denoised(o, size, &shadow, None)?;
    Ok(clean.iter().map(|c| c[1].clamp(0.0, 1.0)).collect())
}

fn finisher(denoise: bool, app: Option<Planted>) -> Finish {
    let previous: Mutex<Option<Vec<[f32; 4]>>> = Mutex::new(None);
    let reads_previous = planted(app, "denoiser_reads_previous_frame");
    let albedo_again = planted(app, "denoise_multiplies_albedo_again");
    let nan_12 = planted(app, "nan_in_frame_12");
    Arc::new(move |asked: &Final, t: &Traced| {
        let mut light = t.color.clone();
        if denoise {
            if let Some(caught) = &t.caught {
                let clean = clean_shadow(oidn()?, t.size, caught)?;
                caught.shade(&mut light, &caught.share, &clean);
            }
            let mut input = light.clone();
            if reads_previous {
                let mut kept = previous
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner);
                if let Some(prev) = kept.as_ref().filter(|p| p.len() == input.len()) {
                    for (c, p) in input.iter_mut().zip(prev) {
                        for k in 0..3 {
                            c[k] = 0.5 * (c[k] + p[k]);
                        }
                    }
                }
                *kept = Some(t.color.clone());
            }
            let clean = denoised(oidn()?, t.size, &input, Some([&t.albedo, &t.normal]))?;
            for ((l, c), a) in light.iter_mut().zip(&clean).zip(&t.albedo) {
                for k in 0..3 {
                    l[k] = if albedo_again { c[k] * a[k] } else { c[k] };
                }
            }
        }
        if nan_12 && asked.frame == 12 {
            if let Some(p) = light.first_mut() {
                p[0] = f32::NAN;
            }
        }
        Ok(light)
    })
}

fn adapter(app: &mut App) -> Value {
    app.worker.run(|state| {
        let traced_on = |c: &deep_gpu::seam::Choice| json!({"name": c.adapter.name, "driver": c.adapter.driver});
        state.gpu.seam().map_or(Value::Null, traced_on)
    })
}

pub(crate) fn blocked(app: &mut App) -> Option<String> {
    app.worker.run(|state| {
        let device = state.gpu.device();
        let (name, software) = match state.gpu.seam() {
            Some(c) => (c.adapter.name.clone(), deep_gpu::seam::software(&c.adapter.name, &c.adapter.kind)),
            None => (device.name.clone(), false),
        };
        if software {
            return Some(format!(
                "{name} is a software adapter: a final traces its rays with ray queries on a GPU, and a software adapter runs none"
            ));
        }
        if !deep_scene3d_render::rays::supported(&device) {
            return Some(format!("{name} grants no ray queries, so no final can be traced on it"));
        }
        None
    })
}

struct Kept {
    key: String,
    hash: String,
    guided: Option<(String, u64)>,
    part: Option<Part>,
    adapter: Value,
    matched: Vec<Value>,
    maps: Option<Maps>,
}

#[derive(Clone)]
struct Maps {
    samples: Vec<u8>,
    error: Vec<u8>,
}

#[derive(Default)]
struct Stored {
    hash: String,
    guided: Option<(String, u64)>,
    matched: Vec<Value>,
    maps: Option<Maps>,
    adapter: Value,
}

struct Staging(PathBuf);

impl Drop for Staging {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

pub(crate) fn whole(
    app: &mut App,
    out: &str,
    call: &Value,
    run: impl FnOnce(&mut App, &str) -> Result<Value, Value>,
) -> Result<Value, Value> {
    if call["export"]["frames"] != "path_traced" || planted(app.planted, LEAVES_LOSS) {
        return run(app, out);
    }
    let unwritten = |e: std::io::Error| crate::refused("not_written", e.to_string());
    let staging = Staging(Path::new(out).join(format!(".final-{}", std::process::id())));
    std::fs::create_dir_all(&staging.0).map_err(unwritten)?;
    let reply = run(app, &staging.0.to_string_lossy())?;
    for file in std::fs::read_dir(&staging.0).map_err(unwritten)? {
        let file = file.map_err(unwritten)?;
        std::fs::rename(file.path(), Path::new(out).join(file.file_name())).map_err(unwritten)?;
    }
    Ok(reply)
}

struct Part(PathBuf);

impl Part {
    fn write(store: &Path, key: &str, bytes: &[u8]) -> std::io::Result<Part> {
        std::fs::create_dir_all(store)?;
        let part = Part(store.join(format!("{key}.{}.part", std::process::id())));
        std::fs::write(&part.0, bytes)?;
        Ok(part)
    }
}

impl Drop for Part {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

pub(crate) struct Run {
    out: String,
    asked: Asked,
    raster: bool,
    planted: Option<Planted>,
    bits: u64,
    seed: u64,
    store: Option<PathBuf>,
    adapter: Value,
    base_key: Value,
    finish: Finish,
    grow: Option<Grow>,
    tile: [u32; 2],
    clock: Option<Clock>,
    longest_submission_ms: f64,
    trace_peak_bytes: Option<u64>,
    epoch: Option<u64>,
    position: u32,
    keys: Vec<String>,
    hashes: Vec<String>,
    traced: Vec<u64>,
    matched: Vec<Value>,
    slab: Value,
    maps: [Vec<String>; 2],
    issues: Vec<Value>,
    oracle: Vec<Value>,
    match_s: Vec<f64>,
    trace_s: Vec<f64>,
    kept: Vec<Kept>,
    pending: Option<Pending>,
    media: Value,
    given: Option<Vec<[f32; 4]>>,
    drawn_without: BTreeMap<&'static str, BTreeSet<String>>,
    guided: Vec<(String, u64)>,
}

struct Pending {
    n: u64,
    key: String,
    cached: Option<Stored>,
    reference: Option<Reference>,
    sky: Option<String>,
    match_s: f64,
}

fn stopped(code: &str, n: u64, what: &str) -> Refusal {
    Refusal(json!({
        "code": code,
        "reason": what,
        "frame": n,
        "issues": [{"code": code, "frame": n, "what": what}],
    }))
}

fn store_path(store: &Path, hash: &str) -> PathBuf {
    store.join(&hash[..2]).join(&hash[2..])
}

fn record_path(store: &Path, key: &str) -> PathBuf {
    store.join("finals").join(format!("{key}.json"))
}

fn part_of(id: &str) -> &str {
    id.split('#').next().unwrap_or(id)
}

fn discards_by_the_view(part: &str, id: &str, op: &Value) -> Result<(), Refusal> {
    let read = module::operator_of(id, op).and_then(|o| graph::read(&o).ok());
    let Some(step) = read.and_then(|o| check::discard_reads_view(&o)) else {
        return Ok(());
    };
    Err(Refusal(json!({
        "code": "view_discard_in_final",
        "part": part,
        "operator": id,
        "step": step,
        "reason": format!("{part} casts a shadow and {id}'s discard_if reads {step}, which has no meaning on a shadow path: discard by the part's own position, normal or uv, or set its cast_shadow to false"),
    })))
}

fn casters_discard_by_their_own(args: &Args) -> Result<(), Refusal> {
    let items = &args.doc["items"];
    let named = |id: &str| items.get(id);
    for (part, item) in items.as_object().into_iter().flatten() {
        let by_part = item["materials"].as_object().into_iter().flatten();
        for m in std::iter::once(&item["material"]).chain(by_part.map(|(_, m)| m)) {
            let holder = json!({ "material": m });
            let Ok(Some((id, op))) = light::material_op(&holder, named) else {
                continue;
            };
            let material = light::material(&holder, named, &args.look, part);
            let casts = matches!(&material, Ok(Some(m)) if m.casts || m.colored);
            if casts && item["cast_shadow"] != false {
                discards_by_the_view(part, id, op)?;
            }
        }
    }
    Ok(())
}

impl Run {
    pub(crate) fn open(
        app: &mut App,
        out: &str,
        args: &Args,
        looks: &BTreeMap<String, Named>,
    ) -> Result<Option<Run>, Refusal> {
        let Some(asked) = asked(&args.call, &args.assets)? else {
            return Ok(None);
        };
        let falls_back = planted(app.planted, "final_falls_back_to_raster");
        let raster = match blocked(app) {
            Some(_) if falls_back => true,
            Some(reason) => return Err(Refusal::new("blocked", reason)),
            None => false,
        };
        casters_discard_by_their_own(args)?;
        let denoiser = match asked.denoise {
            true => Some(oidn().map_err(|e| Refusal::new("blocked", e))?),
            false => None,
        };
        let named = match app.planted {
            Some(Planted::Named(n)) => Some(n),
            _ => None,
        };
        let bits = named.map_or(0, path::planted_bits);
        let omits = planted(app.planted, "final_key_omits_denoise");
        let denoise = match denoiser {
            Some(o) => json!({"tool": o.tool, "weights": o.weights}),
            None => json!("none"),
        };
        let looks: Map<String, Value> = (looks.iter())
            .map(|(name, look)| (name.clone(), look.json.clone()))
            .collect();
        let base_key = json!({
            "final": 1,
            "doc": args.doc,
            "assets": args.assets.keys().collect::<Vec<_>>(),
            "look": args.look_json,
            "looks": looks,
            "shown": SHOWN.map(|field| &args.call[field]),
            "fps": args.fps,
            "size": args.size,
            "path": {
                "samples": asked.samples,
                "bounces": asked.bounces,
                "roulette_after": asked.roulette_after,
                "unbiased": asked.unbiased,
                "beam": asked.beam,
                "denoise": if omits { Value::Null } else { denoise },
                "stop": asked.stop.map(|s| json!({"noise": s.noise, "min": s.min, "every": s.every})),
                "guiding": asked.guiding.map(|g| json!({"train_times": g.train_times, "train_samples": g.train_samples, "max_nodes": g.max_nodes, "bsdf_fraction": g.bsdf_fraction})),
                "caustics": asked.caustics.map(|c| json!({"max_iterations": c.max_iterations, "max_chain": c.max_chain})),
            },
            "planted": named,
        });
        let tile = match planted(app.planted, "final_untiled") {
            true => args.size,
            false => tiles::tile(args.size),
        };
        Ok(Some(Run {
            out: out.to_string(),
            finish: finisher(asked.denoise, app.planted),
            grow: grower(asked.guiding, app),
            tile,
            clock: (app.worker).run(|state| state.gpu.seam().and_then(|c| c.adapter.clock)),
            longest_submission_ms: 0.0,
            trace_peak_bytes: None,
            epoch: app.worker.run(|state| Some(state.gpu.epoch())),
            raster,
            planted: app.planted,
            bits,
            seed: deep_canvas::document::seed(&args.doc),
            store: args.store.clone(),
            adapter: adapter(app),
            base_key,
            asked,
            position: 0,
            keys: Vec::new(),
            hashes: Vec::new(),
            traced: Vec::new(),
            matched: Vec::new(),
            slab: Value::Null,
            issues: Vec::new(),
            oracle: Vec::new(),
            maps: Default::default(),
            match_s: Vec::new(),
            trace_s: Vec::new(),
            kept: Vec::new(),
            pending: None,
            media: json!({}),
            given: app.given_light.take(),
            drawn_without: BTreeMap::new(),
            guided: Vec::new(),
        }))
    }

    pub(crate) fn takes(&mut self, scene: &mut Scene) -> Result<(), Refusal> {
        self.responses(scene)?;
        let mut read = BTreeSet::new();
        for s in scene.layers.iter_mut().flat_map(|l| &mut l.solids) {
            let part = part_of(&s.id);
            let mut lists = |what: &'static str| {
                let parts = self.drawn_without.entry(what).or_default();
                parts.insert(part.to_string());
            };
            let Some(op) = s.op.as_mut() else { continue };
            if s.cast_shadow && read.insert(op.id.clone()) {
                discards_by_the_view(part, &op.id, &op.item)?;
            }
            if deep_scene3d_render::reads_backdrop(op) {
                lists("backdrop");
            }
            if op.item["params"]["outputs"][graph::DEPTH_OFFSET].is_null() {
                continue;
            }
            lists(graph::DEPTH_OFFSET);
            let params = &mut Arc::make_mut(&mut op.item)["params"];
            if let Some(outputs) = params["outputs"].as_object_mut() {
                outputs.remove(graph::DEPTH_OFFSET);
            }
            if let Some(params) = params.as_object_mut() {
                params.remove("depth_max");
            }
        }
        Ok(())
    }

    fn responses(&self, scene: &Scene) -> Result<(), Refusal> {
        if planted(self.planted, "default_lobe_for_light_response") {
            return Ok(());
        }
        for s in scene.layers.iter().flat_map(|l| &l.solids) {
            let Some(op) = s.op.as_ref() else { continue };
            if deep_scene3d_render::answers_light(op) {
                let part = part_of(&s.id);
                return Err(Refusal(json!({
                    "code": "light_response_in_final",
                    "part": part,
                    "operator": op.id,
                    "reason": format!("{part} draws under {}'s light response, which a path tracer cannot follow", op.id),
                })));
            }
        }
        Ok(())
    }

    fn device_kept(&self, app: &App, n: u64) -> Result<(), Refusal> {
        let now = (app.worker).run(|state| Some((state.gpu.epoch(), state.gpu.device().is_lost())));
        match now {
            Some((epoch, lost)) if lost || Some(epoch) != self.epoch => Err(stopped(
                "device_lost",
                n,
                &format!("the GPU device was lost at frame {n}"),
            )),
            _ => Ok(()),
        }
    }

    fn key(&self, n: u64, scene: &Scene) -> String {
        let mut k = self.base_key.clone();
        k["frame"] = json!(n);
        k["shader"] = json!(hex(path::shader_for(scene).as_bytes()));
        hex(k.to_string().as_bytes())
    }

    fn cached(&self, key: &str) -> Option<(Stored, Vec<[f32; 4]>)> {
        let store = self.store.as_ref()?;
        let record: Value =
            serde_json::from_slice(&std::fs::read(record_path(store, key)).ok()?).ok()?;
        let kept = |name: &str| {
            let hash = record[name].as_str()?;
            let bytes = std::fs::read(store_path(store, hash)).ok()?;
            (hex(&bytes) == hash).then(|| (hash.to_string(), bytes))
        };
        let (hash, bytes) = kept("hash")?;
        if bytes.len() % 16 != 0 {
            return None;
        }
        let maps = match self.asked.stop {
            None => None,
            Some(_) => Some(Maps {
                samples: kept("samples")?.1,
                error: kept("error")?.1,
            }),
        };
        let light = bytemuck::pod_collect_to_vec::<u8, [f32; 4]>(&bytes);
        let matched = record["match"].as_array().cloned().unwrap_or_default();
        let guided = match self.asked.guiding {
            None => None,
            Some(_) => {
                let g = &record["guiding"];
                Some((g["tree"].as_str()?.to_string(), g["nodes"].as_u64()?))
            }
        };
        Some((
            Stored {
                hash,
                guided,
                matched,
                maps,
                adapter: record["adapter"].clone(),
            },
            light,
        ))
    }

    pub(crate) fn before(
        &mut self,
        app: &mut App,
        opened: &Opened,
        scene: Arc<Scene>,
        args: &Args,
        n: u64,
        shutter: deep_scene3d_render::path::Shutter,
    ) -> Result<(), Refusal> {
        let position = self.position;
        self.position += 1;
        let own = crate::medium::media(&scene);
        let sky = path::shown_sky(&scene)
            .filter(|_| own == json!({}))
            .map(str::to_string);
        if let (Value::Object(all), Value::Object(own)) = (&mut self.media, own) {
            all.extend(own);
        }
        if self.raster {
            return Ok(());
        }
        self.device_kept(app, n)?;
        let key = self.key(n, &scene);
        let given = (self.given.take()).map(|light| (Stored::default(), light));
        let (cached, light, reference, match_s) = match given.or_else(|| self.cached(&key)) {
            Some((stored, light)) => (Some(stored), Some(light), None, 0.0),
            None => {
                session3::ask_final(app, None);
                let started = std::time::Instant::now();
                let drawn =
                    session3::draw(app, opened, scene, args.look.clone(), n, 0, true, false)
                        .inspect_err(|_| {
                            session3::take_final(app);
                        })?;
                let reference = Reference::of(drawn);
                (None, None, reference, started.elapsed().as_secs_f64())
            }
        };
        let frame = if planted(self.planted, "seed_from_render_order") {
            position
        } else {
            n as u32
        };
        let asked = Final {
            samples: self.asked.samples,
            bounces: self.asked.bounces,
            roulette_after: self.asked.roulette_after,
            seed: self.seed,
            frame,
            planted: self.bits,
            batch: self.asked.batch,
            unbiased: self.asked.unbiased,
            beam: self.asked.beam,
            stop: self.asked.stop,
            tile: self.tile,
            clock: self.clock,
            aov: args.targets.contains("aov"),
            straight: self.asked.alpha,
            guiding: self.asked.guiding,
        };
        session3::ask_final(
            app,
            Some((
                asked,
                light,
                Some(self.finish.clone()),
                self.grow.clone(),
                shutter,
            )),
        );
        self.pending = Some(Pending {
            n,
            key,
            cached,
            reference,
            sky,
            match_s,
        });
        Ok(())
    }

    pub(crate) fn after(&mut self, app: &mut App, drawn: &mut Drawn) -> Result<(), Refusal> {
        let Some(p) = self.pending.take() else {
            return Ok(());
        };
        let (mut traced, light, failed) = session3::take_final(app);
        self.device_kept(app, p.n)?;
        match failed {
            Some(Failure::Blocked(reason)) => return Err(Refusal::new("blocked", reason)),
            Some(Failure::Submission(why)) => {
                let what = format!("a submission of frame {} failed: {why}", p.n);
                return Err(stopped("gpu_failed", p.n, &what));
            }
            Some(Failure::Medium { code, item, cell }) => {
                let broken = json!({"code": code, "item": item, "cell": cell});
                self.issues.push(broken.clone());
                return Err(Refusal(broken));
            }
            None => {}
        }
        let Some(light) = light else {
            return Err(Refusal::new(
                "blocked",
                "the final traced no light: the device ran no path job",
            ));
        };
        let n = p.n;
        drawn.aov = traced.as_mut().and_then(|t| t.aov.take());
        self.trace_peak_bytes = traced.as_ref().and_then(|t| t.peak_bytes);
        if light.iter().any(|c| c.iter().any(|v| !v.is_finite())) {
            self.issues
                .push(json!({"check": "frames.finite", "frame": n}));
        }
        if let (true, Some(t)) = (self.asked.beam, traced.as_ref()) {
            self.slab = json!({
                "paths": t.color.len() as u64 * u64::from(t.samples),
                "reflected": share(t.color.iter().map(|c| [c[0], c[1], c[2]])),
                "transmitted": share(t.albedo.iter().copied()),
            });
        }
        let bytes: &[u8] = bytemuck::cast_slice(&light);
        let (hash, matched, maps, adapter, part, guided) = match p.cached {
            Some(s) => (s.hash, s.matched, s.maps, s.adapter, None, s.guided),
            None => {
                let tree = traced.as_mut().and_then(|t| t.tree.take());
                let guided = (tree.as_ref()).map(|t| (hex(&t.bytes()), t.nodes() as u64));
                if let Some((_, probed)) = (app.guiding_probe.as_mut()).filter(|(f, _)| *f == n) {
                    *probed = tree;
                }
                self.traced.push(n);
                let ms = traced.as_ref().map_or(0.0, |t| t.longest_submission_ms);
                self.longest_submission_ms = self.longest_submission_ms.max(ms);
                let started = std::time::Instant::now();
                let matched = match (p.reference.as_ref(), traced.as_ref()) {
                    (Some(r), Some(t)) if !self.asked.beam => matched(n, r, t, p.sky.as_deref()),
                    _ => Vec::new(),
                };
                let maps = (traced.as_ref())
                    .filter(|_| self.asked.stop.is_some())
                    .map(|t| Maps {
                        samples: bytemuck::cast_slice(&t.tiles.samples).to_vec(),
                        error: bytemuck::cast_slice(&t.tiles.errors).to_vec(),
                    });
                let as_live = traced.as_ref().and_then(|t| t.as_live.as_ref());
                let traced_s = as_live.map_or(0.0, |l| l.ms / 1e3);
                self.trace_s
                    .extend(traced.as_ref().map(|t| t.ms / 1e3 - traced_s));
                self.match_s
                    .push(p.match_s + traced_s + started.elapsed().as_secs_f64());
                let part = (self.store.as_ref())
                    .map(|store| Part::write(store, &p.key, bytes))
                    .transpose()
                    .map_err(|e| Refusal::new("not_written", e.to_string()))?;
                (
                    hex(bytes),
                    matched,
                    maps,
                    self.adapter.clone(),
                    part,
                    guided,
                )
            }
        };
        for m in &matched {
            let iou = m["iou"].as_f64().unwrap_or(0.0);
            let ev = m["ev"].as_f64().unwrap_or(0.0);
            let most = self.asked.exposure;
            let scattered = ev > most && m[AS_LIVE].as_f64().is_some_and(|ev| ev.abs() <= most);
            let outlined = m["item"].as_str() != p.sky.as_deref();
            if (outlined && iou < self.asked.iou)
                || (ev.abs() > most && !scattered)
                || !ev.is_finite()
            {
                let mut issue = m.clone();
                issue["check"] = json!("final.match");
                self.issues.push(issue);
            }
        }
        if let Some((still, frame)) = &self.asked.oracle {
            if *frame == n {
                let ev = drawn
                    .bytes
                    .as_deref()
                    .map(mean_log_bgra)
                    .zip(still_log(still))
                    .map(|(a, b)| a - b);
                self.oracle.push(json!({"frame": n, "ev": ev}));
            }
        }
        if let Some((linear, _)) = drawn
            .targets
            .as_mut()
            .filter(|(l, _)| l.len() == bytes.len())
        {
            linear.copy_from_slice(bytes);
        }
        if let (true, Some(pixels)) = (self.asked.alpha, drawn.bytes.as_mut()) {
            for (p, c) in pixels.as_chunks_mut::<4>().0.iter_mut().zip(&light) {
                *p = match (c[3].clamp(0.0, 1.0) * 255.0).round() as u8 {
                    0 => [0; 4],
                    a => [p[0], p[1], p[2], a],
                };
            }
        }
        if let Some(m) = &maps {
            for (names, bytes, kind) in [(0, &m.samples, "u32"), (1, &m.error, "f32")] {
                let name = write_named(&self.out, bytes, kind).map_err(Refusal)?;
                self.maps[names].push(name);
            }
        }
        self.matched.extend(matched.iter().cloned());
        self.keys.push(p.key.clone());
        self.hashes.push(hash.clone());
        self.guided.extend(guided.clone());
        self.kept.push(Kept {
            key: p.key,
            hash,
            guided,
            part,
            adapter,
            matched,
            maps,
        });
        Ok(())
    }

    fn keep(&self) -> std::io::Result<()> {
        let Some(store) = &self.store else {
            return Ok(());
        };
        for k in &self.kept {
            let at = store_path(store, &k.hash);
            let record = record_path(store, &k.key);
            for dir in [at.parent(), record.parent()].into_iter().flatten() {
                std::fs::create_dir_all(dir)?;
            }
            if let Some(part) = &k.part {
                std::fs::rename(&part.0, &at)?;
            }
            let mut r = json!({"hash": k.hash, "match": k.matched, "adapter": k.adapter});
            if let Some((tree, nodes)) = &k.guided {
                r["guiding"] = json!({"tree": tree, "nodes": nodes});
            }
            if let Some(m) = &k.maps {
                for (name, bytes) in [("samples", &m.samples), ("error", &m.error)] {
                    let hash = hex(bytes);
                    let at = store_path(store, &hash);
                    at.parent().map_or(Ok(()), std::fs::create_dir_all)?;
                    std::fs::write(&at, bytes)?;
                    r[name] = json!(hash);
                }
            }
            std::fs::write(&record, r.to_string())?;
        }
        Ok(())
    }

    pub(crate) fn end(
        self,
        drawn: Result<(), Refusal>,
        receipt: Option<Value>,
    ) -> Result<Option<Value>, Refusal> {
        if self.raster {
            return drawn.map(|()| receipt);
        }
        if planted(self.planted, LEAVES_LOSS) && drawn.is_err() {
            return drawn.map(|()| None);
        }
        if self.issues.is_empty() {
            let kept = self.keep();
            drawn?;
            kept.map_err(|e| Refusal::new("not_written", e.to_string()))?;
        } else {
            drawn?;
            return Err(Refusal(json!({"code": "failed", "issues": self.issues})));
        }
        let Some(mut receipt) = receipt else {
            return Ok(None);
        };
        let denoise = self.base_key["path"]["denoise"].clone();
        let denoise = match (self.asked.denoise, denoise) {
            (true, Value::Null) => oidn().map_or(
                json!("none"),
                |o| json!({"tool": o.tool, "weights": o.weights}),
            ),
            (_, d) => d,
        };
        let samples = match self.asked.stop {
            None => json!(self.asked.samples),
            Some(_) => spread((self.kept.iter()).filter_map(|k| k.maps.as_ref())),
        };
        let mut f = json!({
            "frame_hashes": self.hashes,
            "samples": samples,
            "bounces": self.asked.bounces,
            "denoise": denoise,
            "match": self.matched,
            "traced": self.traced,
            "keys": self.keys,
            "timing": {"match": mean(&self.match_s), "trace": mean(&self.trace_s)},
            "adapters": self.kept.iter().map(|k| k.adapter.clone()).collect::<Vec<_>>(),
            "stop": match &self.base_key["path"]["stop"] {
                Value::Null => json!("none"),
                asked => asked.clone(),
            },
            "roulette": "unbiased",
            "regularized": !self.asked.unbiased,
            "media": self.media,
            "tile": self.tile,
            "longest_submission_ms":
                (!self.traced.is_empty()).then_some(self.longest_submission_ms),
        });
        if self.asked.beam {
            f["slab"] = self.slab;
        }
        if self.asked.stop.is_some() {
            let [samples, error] = &self.maps;
            f["samples_map"] = json!(samples);
            f["error_map"] = json!(error);
        }
        if self.asked.oracle.is_some() {
            f["oracle"] = json!(self.oracle);
        }
        if self.asked.guiding.is_some() {
            let (trees, nodes): (Vec<_>, Vec<_>) = self.guided.into_iter().unzip();
            f["guiding_tree_sha256"] = json!(trees);
            f["guiding_nodes"] = json!(nodes);
        }
        if !self.drawn_without.is_empty() {
            f["drawn_without"] = json!(self.drawn_without);
        }
        receipt["final"] = f;
        Ok(Some(receipt))
    }
}

fn mean(seconds: &[f64]) -> f64 {
    seconds.iter().sum::<f64>() / seconds.len().max(1) as f64
}

fn spread<'a>(maps: impl Iterator<Item = &'a Maps>) -> Value {
    let mut tiles: Vec<u32> = maps.flat_map(|m| path::unpacked(&m.samples)).collect();
    tiles.sort_unstable();
    let median = tiles.get(tiles.len() / 2);
    json!({"min": tiles.first(), "median": median, "max": tiles.last()})
}

fn share(pixels: impl Iterator<Item = [f32; 3]> + Clone) -> Value {
    let count = pixels.clone().count() as f64;
    let of = |c: usize| {
        let values = pixels.clone().map(|p| f64::from(p[c]));
        let mean = values.clone().sum::<f64>() / count;
        let spread = values.map(|v| (v - mean).powi(2)).sum::<f64>();
        (mean, (spread / (count - 1.0) / count).sqrt())
    };
    let [r, g, b] = [of(0), of(1), of(2)];
    json!({"share": [r.0, g.0, b.0], "error": [r.1, g.1, b.1]})
}

pub(crate) fn report_memory(finals: Option<&Run>, row: &mut Row) {
    if let Some(bytes) = finals.and_then(|f| f.trace_peak_bytes) {
        row.put("trace_peak_bytes", bytes);
    }
}

fn write_u32s(out: &str, values: &[u32]) -> Result<String, Value> {
    write_named(out, bytemuck::cast_slice(values), "u32")
}

pub(crate) fn sampler(app: &mut App, out: &str, call: &Value) -> Value {
    let pixels: Option<Vec<[u32; 2]>> = call["pixels"].as_array().and_then(|ps| {
        ps.iter()
            .map(|p| Some([p[0].as_u64()? as u32, p[1].as_u64()? as u32]))
            .collect()
    });
    let (Some(seed), Some(frame), Some(pixels), Some(samples), Some(groups)) = (
        call["seed"].as_u64(),
        call["frame"].as_u64(),
        pixels,
        call["samples"]
            .as_u64()
            .filter(|n| (1..=65_536).contains(n)),
        call["groups"].as_u64().filter(|n| (1..=64).contains(n)),
    ) else {
        return crate::refusal::refused(
            "bad_input",
            "final_sampler takes {seed, frame, pixels: [[x, y]], samples, groups}",
        );
    };
    let bits = match app.planted {
        Some(Planted::Named(n)) => path::planted_bits(n),
        _ => 0,
    };
    let values = app.worker.run(move |state| {
        path::sampler_values(
            &state.gpu.device(),
            seed,
            frame as u32,
            &pixels,
            samples as u32,
            groups as u32,
            bits,
        )
    });
    match write_u32s(out, &values) {
        Ok(sha) => json!({"values": sha}),
        Err(e) => e,
    }
}

pub(crate) fn lobe(app: &mut App, out: &str, call: &Value) -> Value {
    let (Some(lobe), Some(roughness), Some(view)) = (
        call["lobe"].as_str(),
        call["roughness"]
            .as_f64()
            .filter(|r| (0.0..=1.0).contains(r)),
        call["view"].as_f64().filter(|v| (0.0..90.0).contains(v)),
    ) else {
        return crate::refusal::refused(
            "bad_input",
            "final_lobe takes {lobe, roughness 0..1, anisotropy, view in degrees under 90, mode}",
        );
    };
    let Some(material) = path::probe_material(lobe, roughness, &call["anisotropy"]) else {
        return crate::refusal::refused(
            "bad_input",
            "lobe is diffuse, specular, coat, sheen, transmission or fiber",
        );
    };
    let bits = match app.planted {
        Some(Planted::Named(n)) => path::planted_bits(n),
        _ => 0,
    };
    match call["mode"].as_str() {
        Some("draw") => {
            let Some(count) = call["count"].as_u64().filter(|n| (1..=1 << 24).contains(n)) else {
                return crate::refusal::refused("bad_input", "a draw takes a count from 1 to 2^24");
            };
            let draws = app.worker.run(move |state| {
                path::lobe_draws(&state.gpu.device(), material, view, count as u32, 178, bits)
            });
            match write_named(out, bytemuck::cast_slice(&draws), "f32") {
                Ok(sha) => json!({"samples": sha}),
                Err(e) => e,
            }
        }
        Some("eval") => {
            let Some(bytes) = call["directions"]
                .as_str()
                .and_then(|p| std::fs::read(p).ok())
            else {
                return crate::refusal::refused(
                    "bad_input",
                    "an eval reads its directions from an f32 x, y, z file",
                );
            };
            if bytes.len() % 12 != 0 {
                return crate::refusal::refused(
                    "bad_input",
                    "the directions file holds x, y, z f32 triples",
                );
            }
            let dirs = bytemuck::pod_collect_to_vec::<u8, [f32; 3]>(&bytes);
            let values = app.worker.run(move |state| {
                path::lobe_values(&state.gpu.device(), material, view, &dirs, bits)
            });
            match write_named(out, bytemuck::cast_slice(&values), "f32") {
                Ok(sha) => json!({"values": sha}),
                Err(e) => e,
            }
        }
        _ => crate::refusal::refused("bad_input", "mode is draw or eval"),
    }
}

pub(crate) fn guiding_probe(app: &mut App, out: &str, call: &Value) -> Value {
    let read = call["directions"]
        .as_str()
        .and_then(|p| std::fs::read(p).ok());
    let (Some(frame), Some(bytes)) = (call["frame"].as_u64(), read.filter(|b| b.len() % 12 == 0))
    else {
        return crate::refusal::refused(
            "bad_input",
            "final_guiding takes a guided final's fields, frame, and directions: an f32 x, y, z file",
        );
    };
    let dirs = bytemuck::pod_collect_to_vec::<u8, [f32; 3]>(&bytes);
    let mut view = call.clone();
    view["call"] = json!("view3d");
    app.guiding_probe = Some((frame, None));
    let drawn = crate::view3d_args::call(app, out, &view);
    let tree = app.guiding_probe.take().and_then(|(_, t)| t);
    if drawn["code"].is_string() {
        return drawn;
    }
    let Some(tree) = tree else {
        return crate::refusal::refused(
            "bad_input",
            format!("frame {frame} built no guiding tree: the final asks for no path.guiding, traces no frame {frame}, or restores it from the frame store"),
        );
    };
    let lobes = tree.lobes();
    let pdf: Vec<f32> = (lobes.iter())
        .flat_map(|&lobe| dirs.iter().map(move |d| (lobe, *d)))
        .map(|(lobe, d)| tree.lobe_pdf(lobe, d))
        .collect();
    match write_named(out, bytemuck::cast_slice(&pdf), "f32") {
        Ok(sha) => {
            json!({"tree": hex(&tree.bytes()), "nodes": tree.nodes(), "lobes": lobes.len(), "pdf": sha})
        }
        Err(e) => e,
    }
}

#[cfg(test)]
mod tests {
    use super::asked;
    use serde_json::{json, Value};
    use std::collections::BTreeMap;

    fn code(samples: u32, guiding: Value) -> Option<Value> {
        let call = json!({"export": {"frames": "path_traced", "path": {"samples": samples, "guiding": guiding}}});
        asked(&call, &BTreeMap::new())
            .err()
            .map(|r| r.0["code"].clone())
    }

    #[test]
    fn a_guided_final_keeps_a_quarter_of_its_directions_for_the_surface() {
        assert_eq!(code(64, json!({"bsdf_fraction": 0.25})), None);
        assert_eq!(
            code(64, json!({"bsdf_fraction": 0.24})),
            Some(json!("bad_input"))
        );
    }

    #[test]
    fn a_guided_final_has_samples_left_after_its_training() {
        assert_eq!(code(17, json!({"train_samples": 16})), None);
        assert_eq!(
            code(16, json!({"train_samples": 16})),
            Some(json!("bad_input"))
        );
    }
}
