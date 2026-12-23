use std::collections::BTreeSet;

use deep_canvas::registry::Raised;
use deep_canvas_scene3d::look::Look3;
use serde_json::Value;

use super::plan::{self, Plants};
use super::{asked, profile};
use crate::hub::Hub;

const CANT_HOLD: &str = "export.cant_hold";
const LISTED: &str = "export.listed";
const REFUSED: &str = "export.refused";

fn raised(code: &'static str, severity: &'static str, path: String, what: String) -> Raised {
    Raised {
        code,
        severity,
        path,
        what,
        fix_ops: None,
        actual: None,
    }
}

impl Hub<'_> {
    pub(crate) fn gltf_deliverable(
        &self,
        id: &str,
        doc: &Value,
        input: &Value,
    ) -> Vec<(String, Raised)> {
        let except: Vec<&str> = input["except"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .collect();
        match self.gltf_unheld(id, doc, &input["gltf"]) {
            Err(why) => vec![(String::new(), raised(REFUSED, "error", "gltf".into(), why))],
            Ok(unheld) => unheld
                .into_iter()
                .map(|(item, why)| {
                    let path = format!("items/{item}");
                    let (code, severity) =
                        match except.contains(&item.as_str()) || except.contains(&path.as_str()) {
                            true => (LISTED, "warning"),
                            false => (CANT_HOLD, "error"),
                        };
                    let what = format!("{item}: {why}");
                    (item, raised(code, severity, path, what))
                })
                .collect(),
        }
    }

    fn gltf_unheld(
        &self,
        id: &str,
        doc: &Value,
        gltf: &Value,
    ) -> Result<Vec<(String, String)>, String> {
        let wanted = asked(gltf).map_err(|v| {
            v["why"]
                .as_str()
                .map_or_else(|| v.to_string(), str::to_string)
        })?;
        for o in &wanted.outputs {
            if let Some(name) = o
                .profile
                .as_deref()
                .filter(|n| profile::engine(&self.startup.sealed, n).is_none())
            {
                return Err(format!(
                    "gltf.outputs.{}.profile {name} isn't a profile this build ships",
                    o.name
                ));
            }
        }
        let (form, _) = self.drawing_form(doc);
        let fed = self.with_baked_arrays(id, &form);
        if !deep_canvas_scene3d::scene::has_3d(&fed) {
            return Err("a glTF export writes a 3D scene, and this document has none".into());
        }
        let scene = self.scene_with_assets(&fed, 0).map_err(|v| v.to_string())?;
        let look = Look3::from_roles(self.look.light.clone());
        let evidence = self.scenario.evidence.clone();
        let read = move |sha: &str| crate::evidence::read(&evidence, sha);
        let plants = Plants {
            drops_unlisted_item: false,
            teeth_without_targets: false,
            shares_matching_mesh: false,
            drops_volume: false,
            instances_as_meshes: false,
            drops_shift: false,
        };
        let placed = plan::placed_worlds(&fed, 0);
        let parts = plan::instanced(&fed, &scene, &placed);
        let whole = self.with_skipped(id, &fed);
        let built = plan::build(&plan::Inputs {
            doc: &fed,
            whole: &whole,
            scene: &scene,
            look: &look,
            read: &read,
            plants: &plants,
            parts: &parts,
            placed: &placed,
            delivered: wanted.delivered,
        })?;
        let warned: BTreeSet<&str> = built
            .warnings
            .iter()
            .filter_map(|w| w["item"].as_str())
            .collect();
        Ok(built
            .contents
            .iter()
            .filter(|r| r["kind"] == "item" && r["state"] == "listed")
            .filter_map(|r| {
                let item = r["path"].as_str().filter(|i| warned.contains(i))?;
                Some((
                    item.to_string(),
                    r["why"].as_str().unwrap_or_default().to_string(),
                ))
            })
            .collect())
    }
}
