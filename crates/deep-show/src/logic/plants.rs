use std::sync::Arc;

use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::memo::Files;
use deep_canvas_scene3d::scene::{evaluate_with, Labels};
use deep_canvas_scene3d::skinning::tracks;
use serde_json::Value;

use crate::hub::Hub;

impl Hub<'_> {
    pub(crate) fn inline_plants(&self, form: &mut Value) {
        let planted = form.get("placements").and_then(Value::as_object);
        if !planted.is_some_and(|p| p.values().any(|p| p.get("plants").is_some())) {
            return;
        }
        let look = Look3::from_roles(self.look.light.clone());
        let evidence = self.scenario.evidence.clone();
        let read = move |sha: &str| crate::evidence::read(&evidence, sha);
        let doc = form.clone();
        let files = Arc::<Files>::default();
        let mut evaluate = |t: i64| {
            let labels = &mut Labels::reading(files.clone());
            evaluate_with(&doc, t, &look, labels, &read)
        };
        let Ok(lists) = tracks::plant_lists(&doc, &read, &mut evaluate) else {
            return;
        };
        if let Some(doc) = form.as_object_mut() {
            let occ = doc
                .entry("occurrences")
                .or_insert_with(|| Value::Object(serde_json::Map::new()));
            if let Some(occ) = occ.as_object_mut() {
                occ.extend(lists);
            }
        }
    }
}
