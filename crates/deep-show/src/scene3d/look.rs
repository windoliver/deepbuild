//! #1719: the look a 3D document draws in (canvas primitives: Look `look@1`; Render-back): the look
//! it names, resolved as the 2D path resolves it and read as `deep-gpu`'s view reads it (basis, tone
//! map, exposure, finish, ground), or the session's roles when it names none. A look it names that
//! can't be resolved is the frame's issue at `look/asset`, never another look drawn in its place.

use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas::document::Issue;
use deep_canvas_effects::interp::Image;
use deep_canvas_marks::look::{self, Look, Refusal};
use deep_canvas_motion::looks;
use deep_canvas_scene3d::data_roles::used_roles;
use deep_canvas_scene3d::dress::{self, binds_status};
use deep_canvas_scene3d::look::Look3;
use deep_effects_render::look_ops::{self, Finish};
use serde_json::{json, Value};

use crate::hub::Hub;
use crate::snapshot::Unfit;

/// The wrong program criterion 2 names: the merge base's, which drops the document's look and draws
/// in the session's roles.
pub const DROPS_LOOK: &str = "render_back_drops_look";
pub const KEEPS_LOOK: &str = "keeps_last_look";
pub const PATCH_IN_HELD: &str = "patch_in_held_look";
pub const BACK_IN_HELD: &str = "render_back_in_held_look";
pub const EXPORT_IN_HELD: &str = "export_in_held_look";
pub const UNRESOLVED: &str = "the look the document names can't be resolved, and no other is drawn";

/// A look as a 3D frame draws it.
#[derive(Clone)]
pub struct Dressed {
    pub look: Look3,
    /// Its definition, its roles resolved: what its ground grid and its bloom read.
    pub json: Value,
    /// Its operator finish (#463) and the dirt on its lens (#418).
    pub finish: Finish,
    pub dirt: Option<Arc<Image>>,
}

fn unfit(code: &'static str) -> Unfit {
    within(code, "")
}

fn within(code: &'static str, path: &str) -> Unfit {
    Unfit {
        code,
        path: match path {
            "" => "look/asset".into(),
            _ => format!("look/asset/{path}"),
        },
    }
}

impl Hub<'_> {
    /// The look@1 `doc` names by asset, resolved over the bundled faces (#1162).
    pub(crate) fn look_of(&self, doc: &Value) -> Option<Look> {
        self.look_in(doc, &self.look_def_of(doc)?).ok()
    }

    pub(crate) fn drawn_in(&self, doc: &Value) -> Look {
        self.look_of(doc).unwrap_or_else(|| self.look.clone())
    }

    fn look_in(&self, doc: &Value, def: &Value) -> Result<Look, Refusal> {
        resolved(doc, def).or_else(|refusal| {
            if binds_status(doc) || !self.draws_3d(doc) {
                return Err(refusal);
            }
            look::unguarded(def, &bundled())
        })
    }

    pub(crate) fn unresolved_look(&self, doc: &Value) -> Option<Issue> {
        if self.scenario.module_planted.as_deref() == Some(KEEPS_LOOK) {
            return None;
        }
        let own = doc.pointer("/look/asset");
        let own = own.map(|name| (name.clone(), "look/asset".to_string()));
        let shots = looks::named(doc).into_iter();
        let shots = shots.filter(|_| crate::geometry::popup::draws_3d(doc));
        let shots = shots.map(|(name, path)| (json!(name), path));
        own.into_iter().chain(shots).find_map(|(name, path)| {
            let file = name
                .as_str()
                .and_then(|name| self.look_file_named(doc, name));
            let (code, actual) = match file {
                None => ("asset_missing", name),
                Some((_, bytes)) => {
                    let def = serde_json::from_slice(&bytes).unwrap_or_default();
                    let refusal = self.look_in(doc, &def).err()?;
                    (refusal.code(), refusal.to_json())
                }
            };
            Some(Issue::envelope(code, path, actual, UNRESOLVED))
        })
    }

    /// The look `doc` names, where the evidence store holds it.
    pub(crate) fn take_look(&mut self, doc: &Value) {
        if let Some(look) = self.look_of(doc) {
            self.look = look;
            self.look_def = self.look_def_of(doc);
        }
    }

    pub(crate) fn session_look_kept(&self, doc: &Value) -> Option<String> {
        if doc.pointer("/look/asset").is_some() {
            return None;
        }
        let def = serde_json::to_vec(self.look_def.as_ref()?).ok()?;
        crate::evidence::put(&self.scenario.evidence, &def).ok()
    }

    pub(crate) fn own_look(&self, doc: &Value, in_held: &str) -> Option<(Look, Option<Value>)> {
        if self.scenario.module_planted.as_deref() == Some(in_held) {
            return None;
        }
        let def = self.look_def_of(doc)?;
        Some((self.look_in(doc, &def).ok()?, Some(def)))
    }

    /// The look@1 a document names by asset, as the evidence store holds it.
    pub(crate) fn look_def_of(&self, doc: &Value) -> Option<Value> {
        serde_json::from_slice(&self.look_file(doc)?.1).ok()
    }

    /// The hash and the bytes of the look a document names by asset, where the store holds it.
    fn look_file(&self, doc: &Value) -> Option<(String, Vec<u8>)> {
        self.look_file_named(doc, doc.pointer("/look/asset")?.as_str()?)
    }

    pub(crate) fn look_named(&self, doc: &Value, name: &str) -> Option<Value> {
        serde_json::from_slice(&self.look_file_named(doc, name)?.1).ok()
    }

    fn look_file_named(&self, doc: &Value, name: &str) -> Option<(String, Vec<u8>)> {
        let id = name.split('@').next()?;
        let sha = doc.pointer(&format!("/assets/{id}/sha256"))?.as_str()?;
        let bytes = self
            .stored_or_installed(sha, || crate::kinds::installed_look(id))
            .ok()?;
        Some((sha.to_string(), bytes))
    }

    /// The look `doc`'s 3D frame draws in: the one it names, else the session's roles.
    pub(crate) fn look3(&mut self, doc: &Value) -> Result<Dressed, Unfit> {
        let named = doc.pointer("/look/asset").is_some();
        if !named || self.scenario.module_planted.as_deref() == Some(DROPS_LOOK) {
            return Ok(Dressed {
                look: Look3::of_session(&self.look),
                json: Value::Null,
                finish: Finish::default(),
                dirt: None,
            });
        }
        let (sha, bytes) = self.look_file(doc).ok_or_else(|| unfit("asset_missing"))?;
        // A look's bytes never change under its hash; its operators are its document's packs', and
        // the roles held to the status distance are its document's.
        let held = binds_status(doc).then(|| used_roles(doc, &Value::Null));
        let key = format!("{sha} {} {held:?}", doc["packs"]);
        if let Some(d) = self.looks3.get(&key) {
            return Ok(d.clone());
        }
        let dressed = self.dress(doc, &bytes)?;
        self.looks3.insert(key, dressed.clone());
        Ok(dressed)
    }

    fn dress(&self, doc: &Value, bytes: &[u8]) -> Result<Dressed, Unfit> {
        let json: Value = serde_json::from_slice(bytes).map_err(|_| unfit("bad_look"))?;
        let root = &self.scenario.evidence;
        let read = |sha: &str| std::fs::read(crate::evidence::file_of(root, sha)).ok();
        let dress::Dressed { look, json, .. } =
            dress::dress(doc, json, &bundled(), read).map_err(unfit)?;
        let colors: BTreeMap<String, [f64; 3]> = (look.roles.iter())
            .map(|(k, c)| (k.clone(), c.map(|v| f64::from(v) / 255.0)))
            .collect();
        let packs = doc["packs"].as_array().into_iter().flatten();
        let packs: Vec<Value> = packs
            .filter_map(|p| crate::packs::manifest_of(p.as_str()?))
            .collect();
        let finish = look_ops::of(&json, &packs, &colors)
            .map_err(|r| within("bad_look", r["path"].as_str().unwrap_or_default()))?;
        let dirt = match json["bloom"]["dirt"]["texture"].as_str() {
            Some("seeded") | None => None,
            Some(sha) => Some(Arc::new(self.dirt(sha)?)),
        };
        Ok(Dressed {
            look,
            json,
            finish,
            dirt,
        })
    }

    /// The bloom's lens dirt PNG from the evidence store: each pixel's value its red channel ÷ 255.
    fn dirt(&self, sha: &str) -> Result<Image, Unfit> {
        let bytes = crate::evidence::read(&self.scenario.evidence, sha)
            .ok_or_else(|| unfit("asset_missing"))?;
        let img = image::load_from_memory(&bytes).map_err(|_| unfit("unreadable_image"))?;
        let img = img.to_rgba8();
        let mut out = Image::new(img.width(), img.height());
        for (p, px) in out.px.iter_mut().zip(img.pixels()) {
            let d = f64::from(px.0[0]) / 255.0;
            *p = [d, d, d, 1.0];
        }
        Ok(out)
    }
}

/// The font files the build ships.
fn bundled() -> Vec<&'static str> {
    deep_text::FACES.iter().map(|f| f.file).collect()
}

/// `def` resolved over the bundled faces for `doc`: the status distance holds wherever status can
/// show; any other document may use any palette (#464).
pub(crate) fn resolved(doc: &Value, def: &Value) -> Result<Look, Refusal> {
    let at = if binds_status(doc) {
        look::Distance::Everywhere
    } else {
        look::Distance::WhereStatusShows
    };
    look::resolve_in(def, &bundled(), at)
}
