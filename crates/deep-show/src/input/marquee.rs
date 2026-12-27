use std::collections::BTreeMap;

use deep_canvas::camera::Projector;
use deep_canvas_scene3d::follow::meshes;
use serde_json::Value;

use crate::hub::Hub;

impl Hub<'_> {
    pub(super) fn marquee_selects(&mut self, panel: &str, doc: &Value, t: i64) {
        let Some(boxed) = self.scopes.get_mut(panel).and_then(|s| s.scope.marquee()) else {
            return;
        };
        let Some(id) = self.panel_doc(panel) else {
            return;
        };
        let Ok(Some((scene, _))) = self.scene_at(panel, &id, t) else {
            return;
        };
        let Some(scope) = self.scopes.get(panel).map(|s| &s.scope) else {
            return;
        };
        let hidden = scope.hidden(doc);
        let mut bounds: BTreeMap<String, [[f64; 3]; 2]> = BTreeMap::new();
        for (item, [lo, hi]) in meshes(&scene)
            .into_iter()
            .filter(|(item, _)| !hidden.iter().any(|h| h == item))
        {
            let b = bounds.entry(item).or_insert([lo, hi]);
            for k in 0..3 {
                b[0][k] = b[0][k].min(lo[k]);
                b[1][k] = b[1][k].max(hi[k]);
            }
        }
        let rect = scope.drawn();
        let view = Projector::new(&scope.pose(), [rect[2], rect[3]], [rect[2], rect[3]]);
        let inside = |[lo, hi]: &[[f64; 3]; 2]| {
            let centre = [0, 1, 2].map(|k| (lo[k] + hi[k]) / 2.0);
            view.project(centre).is_some_and(|p| {
                let (x, y) = (rect[0] + p.x, rect[1] + p.y);
                p.depth > 0.0 && x > boxed[0] && x < boxed[2] && y > boxed[1] && y < boxed[3]
            })
        };
        let picked = bounds
            .into_iter()
            .filter(|(_, b)| inside(b))
            .map(|(item, _)| item)
            .collect();
        if let Some(s) = self.scopes.get_mut(panel) {
            s.scope.select_boxed(picked);
        }
    }
}
