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
                let (normal, offset) = m.plane_in(scene);
                r.picture().map(|p| (p, m.strength, offset / normal[1]))
            }
            _ => None,
        };
        let lighting = water::Lighting::of(scene);
        let reversed = self.depth_grows_nearer();
        let samples = (self.families.samples, self.families.first_sample);
        let Some(t) = self.targets.as_ref() else {
            return;
        };
        let resolved = [&t.ids_view, &t.depth_view, &t.linear_view].map(Clone::clone);
        let sampled = [&t.drawn.ids_ms, &t.drawn.depth_ms, &t.drawn.color.0].map(Clone::clone);
        let frame = water::Frame {
            camera: &self.camera.0,
            reversed,
            size: self.internal(),
            mirror: mirror.as_ref().map(|(p, s, level)| (p, *s, *level)),
            picks: &self.picks,
            lighting,
            planted: self.planted.water,
            above: (!left_out::backed_by_sky(scene)).then(|| scene.ground.map(decode)),
        };
        let sea = w.sea.is_some();
        if self.waterer.as_ref().is_some_and(|held| held.sea != sea) {
            self.waterer = None;
        }
        let planted = self.planted.water;
        self.waterer
            .get_or_insert_with(|| {
                Box::new(water::Waterer::new(device, reversed, samples, sea, planted))
            })
            .prepare(
                device,
                scene,
                w,
                &frame,
                resolved.each_ref(),
                sampled.each_ref(),
            );
        self.watering = true;
    }
}
