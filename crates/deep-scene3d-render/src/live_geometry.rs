use deep_gpu::device::Device;

use crate::passes::geometry_pass;
use crate::{crop_px, Clock, Profiler, Renderer, GEOMETRY_PASS};

impl Renderer {
    pub fn record_geometry(
        &mut self,
        device: &Device,
        encoder: &mut wgpu::CommandEncoder,
        clock: Option<&mut dyn Clock>,
    ) {
        let mut untimed: Option<Profiler> = None;
        let clock: &mut dyn Clock = match clock {
            Some(c) => c,
            None => &mut untimed,
        };
        for run in std::mem::take(&mut self.cull_runs) {
            run.record(encoder);
        }
        if let Some(job) = self.occlusion_job() {
            job(encoder);
        }
        let hidden = self.hidden_frame(device);
        if self.targets.is_none() {
            return;
        }
        for (_, job) in self.cascade_jobs() {
            job(encoder);
        }
        if let Some(ao) = self.ao_frame() {
            match self.rays.on {
                true => ao.record(clock, encoder),
                false => ao.record(&mut None::<Profiler>, encoder),
            }
        }
        if let Some((_, fog)) = self.froxel_job(device) {
            fog(clock, encoder);
        }
        let Some(t) = self.targets.as_ref() else {
            return;
        };
        clock.timed(GEOMETRY_PASS, encoder, &mut |encoder, timestamps| {
            let bundles = self
                .order
                .iter()
                .filter_map(|id| self.batches.get(id)?.bundle.as_ref());
            geometry_pass(
                encoder,
                &t.drawn,
                self.ground,
                self.clear_depth(),
                [self.sky_draw(), self.fog_draw()],
                bundles,
                self.puff_draw().as_ref(),
                timestamps,
                None,
            );
        });
        if let Some(core) = self.core_draws() {
            core.record(encoder);
        }
        if let Some(h) = &hidden {
            let crop = self.crop.map(|c| crop_px(c, t.size));
            let over = [&t.linear_view, &t.drawn.ids];
            h.record(encoder, over, self.clear_depth(), crop, &self.profiler);
        }
    }

    pub fn record_air(
        &mut self,
        device: &Device,
        encoder: &mut wgpu::CommandEncoder,
        clock: &mut dyn Clock,
    ) {
        for (_, job) in [self.shafts_job(device), self.volume_job(device)]
            .into_iter()
            .flatten()
        {
            job(clock, encoder);
        }
    }

    pub fn hold_air(&mut self, device: &Device) {
        drop(self.froxel_job(device));
        drop(self.shafts_job(device));
        drop(self.volume_job(device));
    }

    pub fn traces_still(&self) -> bool {
        self.planted.rays.traces_still
    }
}
