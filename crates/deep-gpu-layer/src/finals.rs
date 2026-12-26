use std::collections::{BTreeMap, BTreeSet};
use std::ffi::{c_char, c_void, CStr};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};

use deep_canvas_effects::{check, graph, module};
use deep_canvas_scene3d::scene::{Scene, Solid};
use deep_canvas_scene3d::{gpu, light};
use deep_gpu::seam::Clock;
use deep_scene3d_render::path::{self, tiles, Caught, Failure, Final, Finish, Stop, Traced};
use serde_json::{json, Map, Value};

use crate::frames::hex;
use crate::refusal::Refusal;
use crate::regions::Named;
use crate::session3::{self, Drawn, Opened};
use crate::view3d_args::Args;
use crate::view3d_reply::{write_named, Row};
use crate::{App, Planted};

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

pub const PLANTED: [&str; 9] = [
    "seed_from_render_order",
    "nan_in_frame_12",
    "final_falls_back_to_raster",
    "default_lobe_for_light_response",
    "denoiser_reads_previous_frame",
    "denoise_multiplies_albedo_again",
    "final_key_omits_denoise",
    "final_untiled",
    LEAVES_LOSS,
];

const LEAVES_LOSS: &str = "loss_leaves_files_and_drops_frames";

const LOG_FLOOR: f64 = 1e-3;
const AS_LIVE: &str = "ev_as_live";
const BLOCK: usize = 32;
const SAME: f32 = 1e-3;

fn planted(app: Option<Planted>, name: &str) -> bool {
    matches!(app, Some(Planted::Named(n)) if n == name)
}

pub(crate) struct Asked {
    samples: u32,
    bounces: u32,
    roulette_after: u32,
    denoise: bool,
    batch: u32,
    alpha: bool,
    stop: Option<Stop>,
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
    let unit = |k: &str, d: f64| -> Result<f64, Refusal> {
        match &export["match"][k] {
            Value::Null => Ok(d),
            v => v
                .as_f64()
                .filter(|x| *x >= 0.0 && x.is_finite())
                .ok_or_else(|| bad(&format!("export.match.{k} is a number at least 0"))),
        }
    };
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
        samples: whole("samples", 1024, 1, 65_536)?,
        bounces: whole("bounces", 8, 1, 255)?,
        roulette_after: whole("roulette_after", 3, 0, 255)?,
        denoise,
        batch: whole("batch", 0, 1, 65_536)?,
        alpha,
        stop,
        iou: unit("iou", 0.99)?,
        exposure: unit("exposure", 0.33)?,
        oracle,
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
    part: Option<Part>,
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
    matched: Vec<Value>,
    maps: Option<Maps>,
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

struct Reference {
    ids: Vec<u32>,
    picks: Vec<(String, u32)>,
    light: Vec<[f32; 3]>,
}

impl Reference {
    fn of(drawn: Drawn) -> Option<Reference> {
        let (linear, ids) = drawn.targets?;
        let pixels = linear.as_chunks::<16>().0.iter();
        Some(Reference {
            ids: path::unpacked(&ids),
            picks: drawn.picks,
            light: pixels
                .map(|p| bytemuck::pod_read_unaligned(&p[..12]))
                .collect(),
        })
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
    base_key: Value,
    finish: Finish,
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

fn brushed_glass(s: &Solid) -> bool {
    let writes = |output| (s.op.as_ref()).is_some_and(|o| gpu::writes(&o.item, &[output]));
    s.material.as_ref().is_some_and(|m| {
        (m.lobes.transmission > 0.0 || writes("transmission"))
            && (m.lobes.anisotropy != 0.0 || writes("anisotropy"))
    })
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
                "denoise": if omits { Value::Null } else { denoise },
                "stop": asked.stop.map(|s| json!({"noise": s.noise, "min": s.min, "every": s.every})),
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
            base_key,
            asked,
            position: 0,
            keys: Vec::new(),
            hashes: Vec::new(),
            traced: Vec::new(),
            matched: Vec::new(),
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
            if brushed_glass(s) {
                lists("anisotropy");
            }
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
            let params = &op.item["params"];
            if !params["light"].is_null() || !params["ambient"].is_null() {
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
        Some((
            Stored {
                hash,
                matched,
                maps,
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
                    session3::draw(app, opened, scene, args.look.clone(), n, 0, true, false)?;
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
            stop: self.asked.stop,
            tile: self.tile,
            clock: self.clock,
            aov: args.targets.contains("aov"),
            straight: self.asked.alpha,
        };
        session3::ask_final(
            app,
            Some((asked, light, Some(self.finish.clone()), shutter)),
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
        let bytes: &[u8] = bytemuck::cast_slice(&light);
        let (hash, matched, maps, part) = match p.cached {
            Some(s) => (s.hash, s.matched, s.maps, None),
            None => {
                self.traced.push(n);
                let ms = traced.as_ref().map_or(0.0, |t| t.longest_submission_ms);
                self.longest_submission_ms = self.longest_submission_ms.max(ms);
                let started = std::time::Instant::now();
                let matched = match (p.reference.as_ref(), traced.as_ref()) {
                    (Some(r), Some(t)) => matched(n, r, t, p.sky.as_deref()),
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
                (hex(bytes), matched, maps, part)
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
        self.kept.push(Kept {
            key: p.key,
            hash,
            part,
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
            let mut r = json!({"hash": k.hash, "match": k.matched});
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
            "denoise": denoise,
            "match": self.matched,
            "traced": self.traced,
            "keys": self.keys,
            "timing": {"match": mean(&self.match_s), "trace": mean(&self.trace_s)},
            "media": self.media,
            "tile": self.tile,
            "longest_submission_ms":
                (!self.traced.is_empty()).then_some(self.longest_submission_ms),
        });
        if self.asked.stop.is_some() {
            let [samples, error] = &self.maps;
            f["samples_map"] = json!(samples);
            f["error_map"] = json!(error);
        }
        if self.asked.oracle.is_some() {
            f["oracle"] = json!(self.oracle);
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

fn matched(n: u64, reference: &Reference, traced: &Traced, sky: Option<&str>) -> Vec<Value> {
    if reference.ids.len() != traced.ids.len() {
        return Vec::new();
    }
    let mut pairs: BTreeMap<(u32, u32), u64> = BTreeMap::new();
    let (mut last, mut run) = ((0, 0), 0);
    for pair in (reference.ids.iter().copied()).zip(traced.ids.iter().copied()) {
        if pair != last {
            *pairs.entry(last).or_default() += run;
            (last, run) = (pair, 0);
        }
        run += 1;
    }
    *pairs.entry(last).or_default() += run;
    let items: BTreeMap<u32, &str> = (reference.picks.iter())
        .map(|(id, pick)| (*pick, part_of(id)))
        .collect();
    let mut counts: BTreeMap<&str, [u64; 3]> = BTreeMap::new();
    for ((a, b), pixels) in pairs {
        let named = |id: &u32| items.get(id).copied().or(sky);
        let (raster, path) = (named(&a), named(&b));
        if let Some(i) = raster {
            counts.entry(i).or_default()[0] += pixels;
        }
        if let Some(i) = path {
            counts.entry(i).or_default()[1] += pixels;
        }
        if let (Some(i), true) = (raster, raster == path) {
            counts.entry(i).or_default()[2] += pixels;
        }
    }
    let over = |light: &[f32; 4]| -> [f32; 3] {
        std::array::from_fn(|k| light[k] + (1.0 - light[3]) * traced.ground[k])
    };
    let drawn = |color: &[[f32; 4]]| -> Vec<Option<[f64; 2]>> {
        (reference.light.iter().zip(color))
            .map(|(live, light)| {
                (light[3] > 0.0 || !same(live, &traced.ground))
                    .then(|| [luminance(*live), luminance(over(light))])
            })
            .collect()
    };
    let ev = gap(drawn(&traced.color).iter().flatten());
    let as_live = (traced.as_live.as_ref())
        .map(|l| gap(in_blocks(&drawn(&l.color), traced.size[0] as usize).iter()));
    let empty = |id: &u32| !items.contains_key(id);
    let behind = (reference.ids.iter().zip(&traced.ids))
        .zip(reference.light.iter().zip(&traced.color))
        .filter(|((a, b), _)| sky.is_some() && empty(a) && empty(b))
        .map(|(_, (live, light))| farthest(live, &over(light)));
    let sky_ev = median(behind.collect());
    counts
        .into_iter()
        .filter(|(_, c)| c[0] + c[1] > 0)
        .map(|(item, c)| {
            let iou = c[2] as f64 / (c[0] + c[1] - c[2]) as f64;
            let ev = if Some(item) == sky { sky_ev } else { ev };
            let mut row = json!({"frame": n, "item": item, "iou": iou, "ev": ev});
            if let Some(ev) = as_live {
                row[AS_LIVE] = json!(ev);
            }
            row
        })
        .collect()
}

fn same(a: &[f32; 3], b: &[f32; 3]) -> bool {
    (a.iter().zip(b)).all(|(a, b)| (a - b).abs() <= SAME * b.abs())
}

fn farthest(live: &[f32; 3], light: &[f32; 3]) -> f64 {
    let log = |v: &f32| (f64::from(*v).max(0.0) + LOG_FLOOR).log2();
    (live.iter().zip(light).map(|(a, b)| log(b) - log(a)))
        .max_by(|a, b| a.abs().total_cmp(&b.abs()))
        .unwrap_or(0.0)
}

fn median(mut values: Vec<f64>) -> f64 {
    let middle = values.len() / 2;
    match values.is_empty() {
        true => 0.0,
        false => *values.select_nth_unstable_by(middle, f64::total_cmp).1,
    }
}

pub(crate) fn report_memory(finals: Option<&Run>, row: &mut Row) {
    if let Some(bytes) = finals.and_then(|f| f.trace_peak_bytes) {
        row.put("trace_peak_bytes", bytes);
    }
}

fn luminance(c: [f32; 3]) -> f64 {
    0.2126 * f64::from(c[0]) + 0.7152 * f64::from(c[1]) + 0.0722 * f64::from(c[2])
}

fn in_blocks(pixels: &[Option<[f64; 2]>], width: usize) -> Vec<[f64; 2]> {
    let mean = |rows: &[Option<[f64; 2]>], x: usize| {
        let block = (rows.chunks(width)).flat_map(|row| row[x..width.min(x + BLOCK)].iter());
        let (sum, count) = (block.flatten())
            .fold(([0.0; 2], 0.0), |([a, b], count), [live, light]| {
                ([a + live, b + light], count + 1.0)
            });
        (count > 0.0).then(|| sum.map(|v| v / count))
    };
    (pixels.chunks(width * BLOCK))
        .flat_map(|rows| (0..width).step_by(BLOCK).filter_map(move |x| mean(rows, x)))
        .collect()
}

fn gap<'a>(pixels: impl Iterator<Item = &'a [f64; 2]> + Clone) -> f64 {
    mean_log(pixels.clone().map(|p| p[1])) - mean_log(pixels.map(|p| p[0]))
}

fn mean_log(values: impl Iterator<Item = f64>) -> f64 {
    let (mut sum, mut count) = (0.0, 0u64);
    for v in values {
        sum += (v.max(0.0) + LOG_FLOOR).log2();
        count += 1;
    }
    if count == 0 {
        0.0
    } else {
        sum / count as f64
    }
}

fn decoded(v: u8) -> f32 {
    deep_canvas::color::srgb_decode(f64::from(v) / 255.0) as f32
}

fn mean_log_bgra(bytes: &[u8]) -> f64 {
    mean_log(
        bytes
            .as_chunks::<4>()
            .0
            .iter()
            .map(|p| luminance([decoded(p[2]), decoded(p[1]), decoded(p[0])])),
    )
}

fn still_log(path: &Path) -> Option<f64> {
    let picture = image::load_from_memory(&std::fs::read(path).ok()?)
        .ok()?
        .to_rgba8();
    Some(mean_log(picture.pixels().map(|p| {
        luminance([decoded(p[0]), decoded(p[1]), decoded(p[2])])
    })))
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
        Some(Planted::Named(n)) => path::planted_bits(n) as u32,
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
        Some(Planted::Named(n)) => path::planted_bits(n) as u32,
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

#[cfg(test)]
mod tests {
    use super::*;

    const GROUND: [f32; 3] = [0.7, 0.8, 0.9];
    const SKY: [f32; 3] = [0.2, 0.4, 0.8];
    const BALL: u32 = 7;

    fn pictures(
        live: impl Fn(usize) -> (u32, [f32; 3]),
        light: impl Fn(usize) -> (u32, [f32; 4]),
    ) -> (Reference, Traced) {
        let (ids, shown) = (0..100).map(live).unzip();
        let (found, color) = (0..100).map(light).unzip();
        let reference = Reference {
            ids,
            picks: vec![("ball".into(), BALL)],
            light: shown,
        };
        let traced = Traced {
            ids: found,
            color,
            ground: GROUND,
            ..Traced::default()
        };
        (reference, traced)
    }

    fn on_the_ground(bright: f32) -> Vec<Value> {
        let (reference, traced) = pictures(
            |k| match k < 5 {
                true => (BALL, [0.2; 3]),
                false => (0, GROUND),
            },
            |k| match k < 5 {
                true => (BALL, [0.2 * bright, 0.2 * bright, 0.2 * bright, 1.0]),
                false => (0, [0.0; 4]),
            },
        );
        matched(0, &reference, &traced, None)
    }

    fn before_the_sky(shown: impl Fn(usize) -> [f32; 3]) -> Vec<Value> {
        let (reference, traced) = pictures(
            |k| match k < 30 {
                true => (BALL, [0.2; 3]),
                false => (0, SKY),
            },
            |k| match k < 30 {
                true => (BALL, [0.2, 0.2, 0.2, 1.0]),
                false => {
                    let [r, g, b] = shown(k);
                    (0, [r, g, b, 1.0])
                }
            },
        );
        matched(0, &reference, &traced, Some("sky"))
    }

    fn ev(rows: &[Value], item: &str) -> f64 {
        let row = rows.iter().find(|r| r["item"] == item);
        row.and_then(|r| r["ev"].as_f64()).expect("a row")
    }

    #[test]
    fn a_small_item_on_the_plain_ground_is_judged_by_its_own_light() {
        assert!(ev(&on_the_ground(1.0), "ball").abs() < 1e-6);
        assert!((ev(&on_the_ground(2.0), "ball") - 1.0).abs() < 0.01);
    }

    #[test]
    fn a_medium_on_the_plain_ground_is_counted_as_live_over_that_ground() {
        let puff = |bright: f32| -> Vec<[f32; 4]> {
            let light = [0.2 * bright, 0.2 * bright, 0.2 * bright, 1.0];
            (0..100)
                .map(|k| if k < 5 { light } else { [0.0; 4] })
                .collect()
        };
        let as_live = |bright: f32| {
            let (reference, mut traced) = pictures(
                |k| if k < 5 { (BALL, [0.2; 3]) } else { (0, GROUND) },
                |k| (if k < 5 { BALL } else { 0 }, puff(8.0)[k]),
            );
            traced.size = [10, 10];
            traced.as_live = Some(path::AsLive {
                color: puff(bright),
                ms: 0.0,
            });
            let rows = matched(0, &reference, &traced, None);
            rows[0][AS_LIVE].as_f64().expect("a medium's row")
        };
        assert!(as_live(1.0).abs() < 1e-6);
        assert!((as_live(2.0) - 1.0).abs() < 0.01);
    }

    #[test]
    fn a_sky_as_bright_in_other_colors_is_named() {
        let grey = luminance(SKY) as f32;
        let rows = before_the_sky(|_| [grey; 3]);
        assert!(ev(&rows, "ball").abs() < 0.01, "{rows:?}");
        assert!(ev(&rows, "sky").abs() > 0.33, "{rows:?}");
    }

    #[test]
    fn a_sky_partly_behind_puffs_is_judged_by_the_rest() {
        let rows = before_the_sky(|k| if k < 60 { [0.9; 3] } else { SKY });
        assert!(ev(&rows, "sky").abs() < 1e-6, "{rows:?}");
    }
}
