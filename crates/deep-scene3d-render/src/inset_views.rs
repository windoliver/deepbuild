use std::collections::BTreeMap;

use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::Scene;
use deep_gpu::device::Device;

use crate::{PassSet, Renderer};

impl Renderer {
    pub(crate) fn prepare_views(&mut self, device: &Device, scene: &Scene, look: &Look3) {
        if scene.views.is_empty() && self.views.is_empty() {
            return;
        }
        if !self.recorded.has(PassSet::VIEWS) {
            self.views.clear();
            let key =
                |v: &deep_canvas_scene3d::views::View| deep_canvas_scene3d::inset::view_key(&v.id);
            let blank = scene
                .views
                .iter()
                .map(|v| (key(v), self.glass_stub.clone()));
            self.maps.set_views(blank.collect());
            return;
        }
        let mut views = std::mem::take(&mut self.views);
        views.retain(|id, _| scene.views.iter().any(|v| &v.id == id));
        let mut pictures = BTreeMap::new();
        for v in &scene.views {
            if !views.contains_key(&v.id) {
                views.insert(v.id.clone(), Renderer::view_of(device, self.planted));
            }
            let r = views.get_mut(&v.id).expect("inserted above");
            let seen = match r.seen.take() {
                Some(mut s) => {
                    deep_canvas_scene3d::views::seen_into(&mut s, scene, v);
                    s
                }
                None => Box::new(deep_canvas_scene3d::views::seen(scene, v)),
            };
            if self.planted.inset_takes_view_cascades {
                r.planted_view = Some((scene.camera.clone(), self.camera.0));
            }
            self.lend(r);
            r.prepare(device, &seen, look);
            self.lend(r);
            r.seen = Some(seen);
            if let Some((_, view)) = r.linear() {
                pictures.insert(deep_canvas_scene3d::inset::view_key(&v.id), view.clone());
            }
        }
        self.views = views;
        self.maps.set_views(pictures);
    }
}
