use std::collections::BTreeSet;

use deep_canvas_scene3d::light::{self, LightKind};
use deep_canvas_scene3d::scene::Scene;

use crate::module::Clocked;
use crate::{colored, cull, local, Renderer, CASCADE_PASS};

pub(crate) const CASCADE_PASSES: [&str; 4] = [
    "scene3d.cascade.0",
    "scene3d.cascade.1",
    "scene3d.cascade.2",
    "scene3d.cascade.3",
];

impl Renderer {
    pub(crate) fn select_shadows(
        &self,
        scene: &Scene,
        policy: &light::Policy,
        scores: &[f64],
    ) -> light::Shadowed {
        let key = if self.planted.local.binds_first_sun {
            light::key_sun(&scene.lights).map(|i| scene.lights[i].id.as_str())
        } else {
            scene.sun.as_ref().map(|s| s.id.as_str())
        };
        let mut shadowed =
            light::shadowed(&scene.lights, policy, &self.shadowing(scene), scores, key);
        if let (true, Some(key)) = (self.planted.local.swaps_shadow_ids, key) {
            for id in &mut shadowed.dropped {
                if scene
                    .lights
                    .iter()
                    .any(|l| *l.id == **id && l.kind == LightKind::Sun)
                {
                    *id = key.to_string();
                }
            }
        }
        shadowed.dropped.sort();
        shadowed
    }

    pub(crate) fn cascade_jobs(&mut self) -> Vec<(String, Clocked)> {
        let mut jobs: Vec<(String, Clocked)> = Vec::new();
        if let Some(copy) = self.colored.copy_job(self.env.air.texture()) {
            jobs.push((
                colored::PASS.to_string(),
                Box::new(move |_, encoder| copy(encoder)),
            ));
        }
        let c = &self.cascaded;
        if let Some((_, layers)) = &c.texture {
            for &i in &c.stale {
                let job = self
                    .depth_job(
                        CASCADE_PASS.into(),
                        layers[i].clone(),
                        c.frames[i].1.clone(),
                        c.casters.as_ref(),
                        Some(cull::CASCADES + i),
                        None,
                    )
                    .0;
                jobs.push((CASCADE_PASSES[i].to_string(), job));
                let draws = self.colored_draws(c.casters.as_ref());
                if let Some(job) = self.colored.job(1 + i, c.frames[i].1.clone(), draws) {
                    jobs.push((colored::PASS.to_string(), job));
                }
            }
        }
        self.stale_local_face_jobs(&mut jobs);
        jobs
    }

    fn stale_local_face_jobs(&self, jobs: &mut Vec<(String, Clocked)>) {
        let nothing = BTreeSet::new();
        let skips = self.planted.rays.skips_maps && self.rays.on;
        for &slot in &self.locals.stale {
            let m = &self.locals.list[slot];
            for &(offset, _) in &m.map.faces {
                let Some((view, tile)) = self.locals.target(m, offset) else {
                    continue;
                };
                let frame = self.locals.frames[(m.frame + offset) as usize].1.clone();
                let tile = tile.zip(self.locals.clearing());
                let label = format!("{}.{}", local::TIMED, self.locals.label(slot));
                let job = self
                    .depth_job(
                        label,
                        view,
                        frame,
                        Some(if skips { &nothing } else { &m.casters }),
                        None,
                        tile,
                    )
                    .0;
                jobs.push((local::PASS.to_string(), job));
            }
        }
    }
}
