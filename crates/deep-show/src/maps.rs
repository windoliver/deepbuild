//! Issue #1729: a 3D revision evaluated as every draw of it here draws it (canvas primitives:
//! Render-back; Material: texture maps): its assets read from the evidence store by the hash the
//! document names, and every map its solids sample made ready for the GPU as deep-gpu's view makes
//! them, in the run's decode worker, once per run by the image's hash, its role and the cutoff a
//! mask samples it at, within the document's 64 MiB decoded-image cap. A map a glTF file holds is
//! read from that file; an image a field names that isn't in the store is answered
//! `asset_missing` at its field.

use std::borrow::Cow;
use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use deep_canvas::document::packs::resolve;
use deep_canvas::document::{entries_in, expands};
use deep_canvas::schedule::Key;
use deep_canvas_effects::particles::spec::Refusal;
use deep_canvas_motion::looks::Timeline;
use deep_canvas_motion::program::Program;
use deep_canvas_motion::shots::{posed_in, posed_with};
use deep_canvas_scene3d::light::{map_field, map_uses, MapUse, Texels, DECODED_CAP};
use deep_canvas_scene3d::reading;
use deep_canvas_scene3d::scene::{program_of, revision_key, Scene};
use deep_codecs::DECODE_WORKER;
use deep_effects_render::lamps;
use deep_effects_render::samples::Shutter;
use deep_effects_render::scene::{moment, staged, Evaluate, Staged};
use serde_json::{json, Map, Value};

use crate::hub::Hub;
use crate::over3d::in_look;
use crate::scene3d::look::Dressed;
use crate::scene3d::Frame3d;
use crate::snapshot::Unfit;

pub(crate) mod imports;

const PROGRAMS_KEPT: usize = 4;

#[derive(Default)]
pub(crate) struct Programs {
    kept: Vec<(Key, [u16; 2], Arc<Program>)>,
    pub(crate) looks: Option<(Key, Arc<Timeline>)>,
}

fn unfit(code: &'static str, path: impl Into<String>) -> Unfit {
    Unfit {
        code,
        path: path.into(),
    }
}

fn drawn_refusal(r: Value) -> Unfit {
    let reason = r["reason"].as_str().unwrap_or_default();
    let at = reason.split_once(": ").map_or(reason, |(at, _)| at);
    match r["code"].as_str() {
        Some("fill_unresolved") => unfit("fill_unresolved", at),
        _ => unfit("bad_look", "look/asset"),
    }
}

impl Hub<'_> {
    /// #1719: `doc` as its frames and `deep-gpu`'s view draw it, what each recipe instance, cue
    /// list and animation layer expands to in its place (#306); itself with none left to expand.
    pub(crate) fn expanded<'d>(&self, doc: &'d Value) -> Cow<'d, Value> {
        match self.instanced(doc) {
            Cow::Borrowed(doc) => self.with_named_defaults(Cow::Borrowed(doc)),
            drawn => drawn,
        }
    }

    pub(crate) fn instanced<'d>(&self, doc: &'d Value) -> Cow<'d, Value> {
        let items = || entries_in(doc.get("items")).map(|(_, item)| item);
        let kinds: BTreeSet<&str> = items().filter_map(|i| i["kind"].as_str()).collect();
        let resolved = resolve(doc, &self.packs, None, &mut Vec::new());
        let sealed = &self.startup.sealed;
        let expands = |k: &&str| resolved.recipe(k).is_some() || expands::expanded(sealed, k);
        match kinds.iter().any(expands) || items().any(deep_canvas::page::is_page) {
            true => Cow::Owned(self.drawing_form(doc).0),
            false => Cow::Borrowed(doc),
        }
    }

    pub(crate) fn draws_3d(&self, doc: &Value) -> bool {
        let in_3d = crate::geometry::popup::draws_3d;
        in_3d(doc) || in_3d(&self.instanced(doc))
    }

    /// `doc` at `t` on a frame of `size`, evaluated with its assets, its maps' texels and its
    /// pictures, in the look it names and with the post stage it draws through (#1719).
    pub(crate) fn evaluate3d(
        &mut self,
        doc: &Value,
        t: i64,
        size: [u16; 2],
    ) -> Result<Frame3d, Unfit> {
        let looks = self.looks3d(doc)?;
        let own = looks.map(|looks| in_look(doc, looks.shown(t)));
        self.evaluate3d_held(own.as_ref().unwrap_or(doc), t, size, None)
    }

    pub(crate) fn program3d(&self, doc: &Value, size: [u16; 2]) -> Option<Arc<Program>> {
        let doc = doc.as_object()?;
        let revision = revision_key(doc);
        let kept = &mut self.programs.borrow_mut().kept;
        let first = self.planted(crate::hub::Planted::KeepsFirstSizeProgram);
        let same = |(r, s, _): &&(Key, [u16; 2], _)| *r == revision && (first || *s == size);
        if let Some((_, _, program)) = kept.iter().find(same) {
            return Some(program.clone());
        }
        let wanted = Some(size.map(u32::from));
        let program = program_of(doc, revision, wanted).ok()?;
        if kept.len() == PROGRAMS_KEPT {
            kept.remove(0);
        }
        kept.push((revision, size, program.clone()));
        Some(program)
    }

    pub(crate) fn posed3d(
        &self,
        doc: &Value,
        (t, at): (i64, i64),
        size: [u16; 2],
    ) -> (Option<Value>, Option<Arc<Program>>) {
        match self.program3d(doc, size) {
            Some(held) => {
                let posed = posed_with(doc, &held, (t, at), self.reduced_motion);
                (posed, Some(held))
            }
            None => (posed_in(doc, t, at), None),
        }
    }

    fn formed3d(&mut self, doc: &Value, t: i64) -> Result<Option<Value>, Unfit> {
        let kept = self.kept_imports(doc);
        let doc = kept.as_ref().unwrap_or(doc);
        let skips = self.scenario.planted == Some(crate::hub::Planted::SkipsMissingMeshAsset);
        let skipped = skips.then(|| skip_missing_meshes(doc, &self.scenario.evidence));
        let doc = skipped.as_ref().unwrap_or(doc);
        let expanded = match self.expanded(doc) {
            Cow::Owned(form) => Some(form),
            Cow::Borrowed(_) => None,
        };
        let doc = expanded.as_ref().unwrap_or(doc);
        let unread = deep_canvas_marks::data::geo::unread;
        let mut shaped = (doc.as_object().is_some_and(unread)).then(|| doc.clone());
        if let Some(form) = &mut shaped {
            (self.inline_tables(form)).map_err(|r| unfit(r.code, r.path))?;
        }
        let stood = crate::geometry::popup::lowered(shaped.as_ref().unwrap_or(doc), t);
        Ok(stood.or(shaped).or(expanded).or(skipped).or(kept))
    }

    fn evaluating<T>(
        &mut self,
        doc: &Value,
        size: [u16; 2],
        held: Option<&Program>,
        run: impl FnOnce(&Dressed, &mut Evaluate<'_>) -> Result<T, Refusal>,
    ) -> Result<(T, Dressed), Unfit> {
        let read = self.reader();
        let mut dressed = self.look3(doc)?;
        dressed.look.reduced_motion = self.reduced_motion;
        let gpu = self
            .gpu3()
            .ok_or_else(|| unfit("unsupported_platform", ""))?;
        let ran = run(&dressed, &mut |d, t| {
            let held = held.filter(|_| std::ptr::eq(d, doc));
            gpu.evaluate(d, t, dressed.look.clone(), size, &read, held)
                .map_err(|u| Refusal::new(u.code, u.path, ""))
        });
        Ok((ran.map_err(|r| unfit(r.code, r.path))?, dressed))
    }

    pub(crate) fn moment3d(
        &mut self,
        doc: &Value,
        (t, at): (i64, i64),
        size: [u16; 2],
    ) -> Result<Scene, Unfit> {
        let (posed, held) = self.posed3d(doc, (t, at), size);
        let doc = posed.as_ref().unwrap_or(doc);
        let formed = self.formed3d(doc, at)?;
        let held = held.as_deref().filter(|_| formed.is_none());
        let doc = formed.as_ref().unwrap_or(doc);
        let ((mut scene, look), _) =
            self.evaluating(doc, size, held, |_, evaluate| moment(doc, at, evaluate))?;
        scene.texels = self.texels_at(doc, &scene, at)?;
        if let Some(gpu) = self.gpu3() {
            gpu.painted(&look, &mut scene)?;
        }
        self.with_pictures(doc, at, &mut scene)?;
        Ok(scene)
    }

    fn with_pictures(&mut self, doc: &Value, t: i64, scene: &mut Scene) -> Result<(), Unfit> {
        self.paint_pictures(doc, scene)?;
        lamps::shape(scene, doc, t, &self.reader()).map_err(|r| unfit(r.code, r.path))
    }

    fn reader(&self) -> impl Fn(&str) -> Option<Vec<u8>> {
        let evidence = self.scenario.evidence.clone();
        move |sha| crate::evidence::read(&evidence, sha)
    }

    pub(crate) fn evaluate3d_held(
        &mut self,
        doc: &Value,
        t: i64,
        size: [u16; 2],
        held: Option<&Program>,
    ) -> Result<Frame3d, Unfit> {
        let formed = self.formed3d(doc, t)?;
        let held = held.filter(|_| formed.is_none());
        let doc = formed.as_ref().unwrap_or(doc);
        let (mut staged, dressed) = self.evaluating(doc, size, held, |dressed, evaluate| {
            staged(doc, t, &dressed.json, evaluate)
        })?;
        staged.scene.texels = self.texels_at(doc, &staged.scene, t)?;
        let gpu = self
            .gpu3()
            .ok_or_else(|| unfit("unsupported_platform", ""))?;
        gpu.paint(doc, t, &staged.look, &mut staged.scene)?;
        let open = doc.get(reading::MEMBER).and_then(reading::Open::of_row);
        let lens = open.map(|open| open.staged(doc, &staged.look, &mut staged.scene));
        // #2450: and its pictures, so every frame drawn from it shows them.
        self.with_pictures(doc, t, &mut staged.scene)?;
        staged.look.lens = lens.map(|lens| reading::painted(lens, &staged.scene));
        if dressed.dirt.is_some() {
            staged.settings.dirt = dressed.dirt;
        }
        let Staged { scene, look, .. } = &staged;
        let drawn = deep_groups_render::drawn::frame3(doc, look, &Map::new(), scene, None)
            .map_err(drawn_refusal)?;
        Ok(Frame3d {
            staged,
            drawn,
            finish: dressed.finish,
            shutter: Shutter::default(),
        })
    }

    fn texels_at(
        &mut self,
        doc: &Value,
        scene: &Scene,
        t: i64,
    ) -> Result<BTreeMap<String, Arc<Texels>>, Unfit> {
        let mut texels = self.texels(doc, scene)?;
        texels.extend(self.hdr_sky_at(doc, scene, t)?);
        Ok(texels)
    }

    /// The texels of every map `scene` samples, by the map's key.
    fn texels(
        &mut self,
        doc: &Value,
        scene: &Scene,
    ) -> Result<BTreeMap<String, Arc<Texels>>, Unfit> {
        let mut out = BTreeMap::new();
        let mut decoded = 0u64;
        for (map, of) in map_uses(scene) {
            let key = format!("{map}:{}", of.role());
            if !self.media.maps.contains_key(&key) {
                let Some(t) = self.transcode(doc, &of)? else {
                    continue;
                };
                self.media.maps.insert(key.clone(), Arc::new(t));
            }
            let t = self.media.maps[&key].clone();
            decoded += t.data.len() as u64;
            out.insert(map, t);
        }
        if decoded > DECODED_CAP {
            return Err(unfit("over_budget", "maps"));
        }
        Ok(out)
    }

    /// Map `of` made ready in the decode worker; `None` for an image that is neither in the store
    /// nor named by a field `map_field` reads: an inset's picture, painted after, or a unit's icon.
    fn transcode(&mut self, doc: &Value, of: &MapUse) -> Result<Option<Texels>, Unfit> {
        let (sha, role) = (of.sha.as_str(), of.role());
        let root = self.scenario.evidence.clone();
        let field = map_field(doc, sha);
        if crate::evidence::read(&root, sha).is_none() && !embedded(doc, sha, &root) {
            return match field {
                Some(f) => Err(unfit("asset_missing", f)),
                None => Ok(None),
            };
        }
        let at = field.unwrap_or_else(|| "maps".into());
        let path = crate::evidence::file_of(&root, sha);
        let out = std::env::temp_dir().join(format!(
            "{}-{sha}-{role}",
            crate::evidence::own("deep-show-map")
        ));
        let job = json!({"op": "transcode", "path": path, "role": role, "alpha_cutoff": of.cutoff,
                         "bc": cfg!(target_os = "macos") && of.block_format(), "out": out});
        let (reply, _) = self.media_job(DECODE_WORKER, job);
        let side = |k: usize| u32::try_from(reply["size"][k].as_u64()?).ok();
        let (Some(format), Some(w), Some(h), Some(mips)) = (
            reply["format"].as_str(),
            side(0),
            side(1),
            reply["mips"].as_u64(),
        ) else {
            return Err(unfit("unreadable_image", at));
        };
        let data = std::fs::read(&out).map_err(|_| unfit("unreadable_image", at))?;
        let _ = std::fs::remove_file(&out);
        Ok(Some(Texels {
            format: format.to_string(),
            size: [w, h],
            mips: mips as u32,
            data: Arc::new(data),
        }))
    }
}

/// #1729's planted render-back: `doc` without each `mesh.asset@1` whose file isn't in the store,
/// as the base skipped every one.
fn skip_missing_meshes(doc: &Value, root: &std::path::Path) -> Value {
    let mut out = doc.clone();
    if let Some(items) = out.get_mut("items").and_then(Value::as_object_mut) {
        items.retain(|_, i| {
            let sha = i.pointer("/params/sha256").and_then(Value::as_str);
            i["kind"] != "mesh.asset@1"
                || sha.is_some_and(|s| crate::evidence::read(root, s).is_some())
        });
    }
    out
}

/// Whether a glTF file the document names by hash holds image `sha`: kept in the store by its
/// hash if so, where the decode worker reads it.
fn embedded(doc: &Value, sha: &str, root: &std::path::Path) -> bool {
    let read = |s: &str| crate::evidence::read(root, s);
    let assets = doc["items"].as_object().into_iter().flatten();
    for (_, item) in assets.filter(|(_, i)| i["kind"] == "mesh.asset@1") {
        let Some(file) = item.pointer("/params/sha256").and_then(Value::as_str) else {
            continue;
        };
        let Some(bytes) = read(file) else { continue };
        let scene = item.pointer("/params/node/scene").and_then(Value::as_u64);
        let scene = scene.unwrap_or(0) as usize;
        let Ok(im) = deep_canvas_scene3d::gltf::import_lines(&bytes, file, scene, &read, true)
        else {
            continue;
        };
        if let Some((_, b)) = im.images.iter().find(|(s, _)| s == sha) {
            return crate::evidence::put(root, b).is_ok_and(|s| s == sha);
        }
    }
    false
}
