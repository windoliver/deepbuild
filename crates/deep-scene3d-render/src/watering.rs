use deep_canvas_scene3d::scene::Scene;
use deep_canvas_scene3d::water::Water;
use deep_gpu::device::Device;

use crate::{decode, left_out, water, PassSet, Renderer, WATER_PASS};

impl Renderer {
    pub(crate) fn prepare_counted_water(&mut self, device: &Device, scene: &Scene, w: &Water) {
        let from = device.device.counts().read();
        self.prepare_water(device, scene, w);
        self.spent(device, (WATER_PASS, PassSet::WATER), true, from);
    }

    fn prepare_water(&mut self, device: &Device, scene: &Scene, w: &Water) {
        for id in &w.parts {
            self.pick(id);
        }
        if !self.recorded.has(PassSet::WATER) {
            return;
        }
        let mirror = match (&scene.mirror, &self.mirrorer) {
            (Some(m), Some(r)) if self.mirroring && m.material == w.material => {
                r.picture().map(|p| (p, m.strength))
            }
            _ => None,
        };
        let lighting = water::Lighting::of(scene);
        let reversed = self.depth_grows_nearer();
        let samples = self.families.samples;
        let Some(t) = self.targets.as_ref() else {
            return;
        };
        let (ids, depth) = (t.ids_view.clone(), t.depth_view.clone());
        let (ids_ms, depth_ms) = (t.drawn.ids_ms.clone(), t.drawn.depth_ms.clone());
        let frame = water::Frame {
            camera: &self.camera.0,
            reversed,
            size: self.internal(),
            mirror: mirror.as_ref().map(|(p, s)| (p, *s)),
            picks: &self.picks,
            lighting,
            planted: self.planted.water,
            above: (!left_out::backed_by_sky(scene)).then(|| scene.ground.map(decode)),
        };
        let sea = w.sea.is_some();
        if self.waterer.as_ref().is_some_and(|held| held.sea != sea) {
            self.waterer = None;
        }
        self.waterer
            .get_or_insert_with(|| Box::new(water::Waterer::new(device, reversed, samples, sea)))
            .prepare(device, scene, w, &frame, &ids, &depth, [&ids_ms, &depth_ms]);
        self.watering = true;
    }
}
