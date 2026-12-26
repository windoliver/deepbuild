use std::sync::{Arc, Mutex};

use deep_gpu::device::Device;
use deep_scene3d_render::{read_passes, PassSet};

use super::{Mark, Timer, View};

impl Timer {
    fn add(&mut self, name: String, seconds: [f64; 2], session: usize) {
        let period = self.period_ns().unwrap_or(1.0);
        let mark = Mark {
            name: name.into(),
            session,
            cpu: [0, 0],
            ticks: seconds.map(|s| (s * 1e9 / period).round() as u64),
            idle: false,
        };
        match self.marks.get_mut(self.n) {
            Some(free) => *free = mark,
            None => self.marks.push(mark),
        }
        self.n += 1;
    }
}

impl View {
    pub fn record_every_pass(&mut self, device: &Device) -> Result<(), String> {
        let profiler = wgpu_profiler::GpuProfiler::new(&device.device, Default::default())
            .map_err(|e| e.to_string())?;
        self.renderer.profiler = Some(Arc::new(Mutex::new(profiler)));
        self.renderer.recorded = PassSet::DRAWN;
        self.prepared = false;
        Ok(())
    }

    pub(super) fn records_every_pass(&self) -> bool {
        self.renderer.recorded == PassSet::DRAWN
    }

    pub fn read_every_pass(&self, device: &Device, timer: &mut Timer, session: usize) -> bool {
        let Some(profiler) = &self.renderer.profiler else {
            return true;
        };
        let Some(passes) = read_passes(device, profiler, "liveview::read_every_pass") else {
            return false;
        };
        for (name, seconds) in passes {
            timer.add(name, seconds, session);
        }
        true
    }
}
