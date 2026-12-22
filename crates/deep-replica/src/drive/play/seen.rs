use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::OnceLock;

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use deep_canvas::document::duration;
use deep_canvas::grammar::FLICKS_PER_SECOND;
use deep_logic::track::Entry;
use deep_logic::world::World;
use deep_player::still::still;
use image::{ImageFormat, RgbaImage};
use serde_json::{json, Value};

use super::super::{fail, sha256, Fail};

const LONGEST_SIDE: f64 = 512.0;
const WORLDS_WRITER: &str = "world";

pub struct Seeing<'a> {
    steps: Vec<i64>,
    document: &'a Value,
    size: [u32; 2],
    stored: &'a dyn Fn(&str) -> Option<Vec<u8>>,
    dir: PathBuf,
}

fn refused(what: impl Into<String>) -> Fail {
    fail("refused", what)
}

fn has_camera(document: &Value) -> bool {
    let camera = document["camera"].as_str();
    camera.is_some_and(|id| document["items"][id]["kind"] == "camera@1")
}

fn fitted(document: &Value) -> Option<[u32; 2]> {
    let side = |i: usize| document["size"][i].as_f64().filter(|v| *v >= 1.0);
    let size = [side(0)?, side(1)?];
    let scale = (LONGEST_SIDE / size[0].max(size[1])).min(1.0);
    Some(size.map(|v| (v * scale).round().max(1.0) as u32))
}

impl<'a> Seeing<'a> {
    pub fn of(
        call: &'a Value,
        stored: &'a dyn Fn(&str) -> Option<Vec<u8>>,
        dir: PathBuf,
    ) -> Result<Option<Seeing<'a>>, Fail> {
        let steps: Vec<i64> = (call["sees"].as_array().into_iter().flatten())
            .filter_map(Value::as_i64)
            .collect();
        if steps.is_empty() && call["bot"]["model"]["sees"] != "frame" {
            return Ok(None);
        }
        let document = (call.get("document").filter(|d| has_camera(d))).ok_or_else(|| {
            refused("the piece has no camera, and a bot that sees frames is shown what one draws")
        })?;
        if call.get("from").is_some_and(|f| !f.is_null()) {
            return Err(refused(
                "a frame is drawn by playing the run from the piece's first step, and this play starts from a save",
            ));
        }
        let size = fitted(document).ok_or_else(|| refused("the piece gives its camera no size"))?;
        Ok(Some(Seeing {
            steps,
            document,
            size,
            stored,
            dir,
        }))
    }

    pub fn at(&self, k: i64, world: &World) -> Option<Result<Value, Fail>> {
        self.steps.contains(&k).then(|| self.seen(k, world))
    }

    fn seen(&self, k: i64, world: &World) -> Result<Value, Fail> {
        let step = world.piece.items.first().map_or(0, |i| i.step);
        let mut document = self.document.clone();
        document["seed"] = json!(world.piece.seed as u64);
        let span = duration(&document, &document["transport"]["span"]).unwrap_or(0);
        let ran = (k + 1) * step;
        if span < ran {
            document["transport"]["span"] = json!(format!("{}s", ran / FLICKS_PER_SECOND + 1));
        }
        let track: Vec<Value> = (world.entries().iter())
            .filter(|e| e.writer != WORLDS_WRITER)
            .map(Entry::to_json)
            .collect();
        let gpu = deep_shell::ui::device::gpu;
        let drawn = still(&document, &track, k * step, self.size, self.stored, gpu)
            .map_err(|e| refused(format!("the piece's frame at step {k} doesn't draw: {e}")))?;
        let [w, h] = self.size;
        let mut png = Vec::new();
        RgbaImage::from_raw(w, h, drawn.rgba)
            .ok_or_else(|| refused(format!("the frame at step {k} isn't {w} by {h} px")))?
            .write_to(&mut std::io::Cursor::new(&mut png), ImageFormat::Png)
            .map_err(|e| fail("blocked", format!("PNG: {e}")))?;
        let sha = sha256(&png);
        std::fs::create_dir_all(&self.dir)
            .and_then(|()| std::fs::write(self.dir.join(format!("{sha}.png")), &png))
            .map_err(|e| fail("blocked", format!("{}: {e}", self.dir.display())))?;
        let backend = match drawn.on_gpu {
            true => deep_gpu::seam::BACKEND.name,
            false => "vello_cpu",
        };
        Ok(
            json!({"step": k, "sha256": sha, "size": self.size, "machine": machine(backend), "png": B64.encode(&png)}),
        )
    }
}

fn printed(command: &str, args: &[&str]) -> String {
    let ran = Command::new(command)
        .args(args)
        .stderr(Stdio::null())
        .output();
    ran.map_or_else(
        |_| String::new(),
        |o| String::from_utf8_lossy(&o.stdout).into_owned(),
    )
}

fn after<'a>(text: &'a str, name: &str) -> Option<&'a str> {
    let line = text.lines().find_map(|l| l.trim().strip_prefix(name))?;
    Some(line.trim().trim_matches('"'))
}

#[cfg(target_os = "macos")]
fn code_hash() -> Option<String> {
    extern "C" {
        fn csops(pid: i32, operation: u32, into: *mut u8, size: usize) -> i32;
    }
    const CS_OPS_CDHASH: u32 = 5;
    let mut hash = [0u8; 20];
    let failed = unsafe { csops(0, CS_OPS_CDHASH, hash.as_mut_ptr(), hash.len()) };
    (failed == 0).then(|| hash.iter().map(|b| format!("{b:02x}")).collect())
}

#[cfg(not(target_os = "macos"))]
fn code_hash() -> Option<String> {
    None
}

fn machine(backend: &str) -> Value {
    static HERE: OnceLock<Value> = OnceLock::new();
    let mut here = HERE
        .get_or_init(|| {
            let gpu = printed("ioreg", &["-r", "-d1", "-c", "AGXAccelerator"]);
            let os = printed("sw_vers", &[]);
            let cores = after(&gpu, "\"gpu-core-count\" =").and_then(|n| n.parse::<u32>().ok());
            json!({
                "gpu": after(&gpu, "\"model\" ="),
                "gpu_cores": cores,
                "os": after(&os, "ProductVersion:"),
                "os_build": after(&os, "BuildVersion:"),
                "wgpu": deep_gpu::seam::BACKEND.version,
                "naga": env!("DEEP_NAGA_VERSION"),
                "build": code_hash(),
            })
        })
        .clone();
    here["backend"] = json!(backend);
    here
}
