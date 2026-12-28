use std::collections::BTreeMap;
use std::sync::Arc;

use deep_gpu::counted::CountedView as _;
use deep_gpu::device::Device;
use deep_gpu::encode::Job;
use deep_gpu::stamps::resolve_after_passes;
use deep_scene3d_render::Profiler;

use super::Effects;
use crate::reference::target;
use crate::runner::LINEAR;

impl Effects {
    pub(super) fn counts_job(&mut self, device: &Device, size: [u32; 2]) -> Job {
        if self.counts.as_ref().is_none_or(|c| c.0 != size) {
            let tex = target(device, "particles overdraw", size, LINEAR);
            let view = tex.counted_view(&Default::default());
            self.counts = Some((size, tex, view));
        }
        let into = self.counts.as_ref().expect("made above").2.clone();
        Box::new(move |encoder| {
            encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("particles overdraw"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &into,
                    resolve_target: None,
                    depth_slice: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                ..Default::default()
            });
        })
    }

    pub fn read_overdraw(&mut self, device: &Device) -> Option<u32> {
        let (_, tex, _) = self.counts.take()?;
        let bytes = crate::reference::read(device, &tex, wgpu::TextureAspect::All, 8);
        let (w, h) = (tex.width() as usize, tex.height() as usize);
        let row = (w * 8).div_ceil(256) * 256;
        let most = (0..h)
            .flat_map(|y| (0..w).map(move |x| y * row + x * 8))
            .map(|i| half(u16::from_le_bytes([bytes[i], bytes[i + 1]])))
            .fold(0.0f32, f32::max);
        Some(most.round() as u32)
    }
}

pub fn profiler(device: &Device) -> Option<Profiler> {
    let p = wgpu_profiler::GpuProfiler::new(&device.device, Default::default()).ok()?;
    Some(Arc::new(std::sync::Mutex::new(p)))
}

pub fn pass_ms(device: &Device, p: &Profiler) -> BTreeMap<String, f64> {
    let mut p = p.lock().unwrap_or_else(|e| e.into_inner());
    let wait = "audit::pass_ms";
    resolve_after_passes(&device.device, &device.queue, wait, |enc| {
        p.resolve_queries(enc)
    });
    if p.end_frame().is_err() {
        return BTreeMap::new();
    }
    let _ = deep_gpu::wait::poll(&device.device, "audit::pass_ms");
    let period = device.queue.get_timestamp_period();
    let mut out = BTreeMap::new();
    while let Some(results) = p.process_finished_frame(period) {
        out = timings(&results).1;
    }
    out
}

fn half(bits: u16) -> f32 {
    let (sign, exp, frac) = (bits >> 15, (bits >> 10) & 0x1f, f32::from(bits & 0x3ff));
    let v = match exp {
        0 => frac * (-24f32).exp2(),
        31 => f32::INFINITY,
        e => (1.0 + frac / 1024.0) * (f32::from(e) - 15.0).exp2(),
    };
    if sign == 1 {
        -v
    } else {
        v
    }
}

pub fn timings(results: &[wgpu_profiler::GpuTimerQueryResult]) -> (f64, BTreeMap<String, f64>) {
    let mut spans: Vec<(&str, f64, f64)> = results
        .iter()
        .filter_map(|r| r.time.as_ref().map(|t| (r.label.as_str(), t.start, t.end)))
        .collect();
    spans.sort_by(|a, b| a.2.total_cmp(&b.2));
    let mut per = BTreeMap::new();
    let (Some(first), Some(last)) = (
        spans.iter().map(|s| s.1).reduce(f64::min),
        spans.last().map(|s| s.2),
    ) else {
        return (0.0, per);
    };
    let mut reached = first;
    for (label, start, end) in &spans {
        let own = (end - start.max(reached)).max(0.0);
        *per.entry(label.to_string()).or_insert(0.0) += own * 1e3;
        reached = reached.max(*end);
    }
    ((last - first) * 1e3, per)
}
