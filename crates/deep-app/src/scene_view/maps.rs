use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Arc;

use deep_canvas_scene3d::light::{map_field, map_uses, MapUse, Texels, DECODED_CAP};
use deep_canvas_scene3d::scene::{Assets, Scene};
use deep_codecs::{Caps, Helper, DECODE_WORKER};
use serde_json::{json, Value};

use super::{refused, Reason};

pub(super) type Made = BTreeMap<String, Arc<Texels>>;

pub(super) trait MapSource {
    fn texels(&mut self, doc: &Value, scene: &Scene) -> Result<Made, Reason>;
}

pub(super) struct Worker {
    store: PathBuf,
    worker: Option<Helper>,
    kept: Made,
}

impl Worker {
    pub(super) fn new(store: PathBuf) -> Worker {
        Worker {
            store,
            worker: None,
            kept: Made::new(),
        }
    }

    fn ready(&mut self, doc: &Value, of: &MapUse) -> Result<Option<Texels>, Reason> {
        let (sha, role) = (of.sha.as_str(), of.role());
        let path =
            (sha.get(..2).zip(sha.get(2..))).map(|(dir, file)| self.store.join(dir).join(file));
        let field = map_field(doc, sha);
        let Some(path) = path.filter(|p| p.is_file()) else {
            return match field {
                Some(f) => Err(refused("views.asset_missing", &f)),
                None => Ok(None),
            };
        };
        let at = field.unwrap_or_else(|| "maps".into());
        let unreadable = || refused("views.unreadable_image", &at);
        let out =
            std::env::temp_dir().join(format!("deep-app-map-{}-{sha}-{role}", std::process::id()));
        let job = json!({"op": "transcode", "path": path, "role": role, "alpha_cutoff": of.cutoff,
                         "bc": cfg!(target_os = "macos") && of.block_format(), "out": out});
        let worker = match &mut self.worker {
            Some(worker) => worker,
            None => {
                let exe = std::env::current_exe().map_err(|_| unreadable())?;
                let started = Helper::start(&exe, DECODE_WORKER, &Caps::default(), None);
                self.worker.insert(started.map_err(|_| unreadable())?)
            }
        };
        let reply = worker.ask(&job);
        let reply = match reply {
            Ok(reply) => reply,
            Err(_) => {
                self.worker = None;
                return Err(unreadable());
            }
        };
        let side = |k: usize| u32::try_from(reply["size"][k].as_u64()?).ok();
        let (Some(format), Some(w), Some(h), Some(mips)) = (
            reply["format"].as_str(),
            side(0),
            side(1),
            reply["mips"].as_u64(),
        ) else {
            return Err(unreadable());
        };
        let data = std::fs::read(&out).map_err(|_| unreadable())?;
        let _ = std::fs::remove_file(&out);
        Ok(Some(Texels {
            format: format.to_string(),
            size: [w, h],
            mips: mips as u32,
            data: Arc::new(data),
        }))
    }
}

impl MapSource for Worker {
    fn texels(&mut self, doc: &Value, scene: &Scene) -> Result<Made, Reason> {
        let uses = map_uses(scene);
        let keys: Vec<String> = uses
            .iter()
            .map(|(map, of)| format!("{map}:{}", of.role()))
            .collect();
        self.kept.retain(|k, _| keys.contains(k));
        let mut out = Made::new();
        let mut decoded = 0u64;
        for ((map, of), key) in uses.into_iter().zip(keys) {
            if !self.kept.contains_key(&key) {
                let Some(t) = self.ready(doc, &of)? else {
                    continue;
                };
                self.kept.insert(key.clone(), Arc::new(t));
            }
            let t = self.kept[&key].clone();
            decoded += t.data.len() as u64;
            out.insert(map, t);
        }
        if decoded > DECODED_CAP {
            return Err("over_budget: maps".into());
        }
        Ok(out)
    }
}

pub(super) struct Stored<'a>(pub(super) Assets<'a>);

impl MapSource for Stored<'_> {
    fn texels(&mut self, doc: &Value, scene: &Scene) -> Result<Made, Reason> {
        for (_, of) in map_uses(scene) {
            if (self.0)(&of.sha).is_none() {
                if let Some(f) = map_field(doc, &of.sha) {
                    return Err(refused("views.asset_missing", &f));
                }
            }
        }
        Ok(Made::new())
    }
}

pub(super) fn dirt(
    sha: &str,
    read: Assets<'_>,
) -> Result<Arc<deep_canvas_effects::interp::Image>, &'static str> {
    let bytes = read(sha).ok_or("asset_missing")?;
    let img = image::load_from_memory(&bytes).map_err(|_| "unreadable_image")?;
    let img = img.to_rgba8();
    let mut out = deep_canvas_effects::interp::Image::new(img.width(), img.height());
    for (p, px) in out.px.iter_mut().zip(img.pixels()) {
        let d = f64::from(px.0[0]) / 255.0;
        *p = [d, d, d, 1.0];
    }
    Ok(Arc::new(out))
}
