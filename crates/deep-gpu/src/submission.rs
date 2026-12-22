use std::time::Instant;

use crate::device::Device;
use crate::failed::{self, PlantedBuffer, Status};
use crate::seam::Clock;
use crate::{memory, wait};

pub struct Submissions<'a> {
    device: &'a Device,
    clock: Option<Clock>,
    held_before: Option<u64>,
    pub longest_ms: f64,
    pub peak_bytes: Option<u64>,
}

impl<'a> Submissions<'a> {
    pub fn begin(device: &'a Device, clock: Option<Clock>) -> Submissions<'a> {
        memory::drain(device);
        Submissions {
            device,
            clock,
            held_before: memory::allocated(device),
            longest_ms: 0.0,
            peak_bytes: None,
        }
    }

    pub fn complete(
        &mut self,
        encoder: wgpu::CommandEncoder,
        label: &str,
        paths: u64,
    ) -> Result<(), String> {
        let device = self.device;
        let commands = encoder.finish();
        let clocked = self.clock.map(|c| (c.ns_per_path * paths) as f64 / 1e6);
        let limit = self.clock.map(|c| c.limit_ms as f64);
        if clocked > limit {
            let timed_out = PlantedBuffer {
                label: label.to_string(),
                statuses: vec![Status::Error],
            };
            failed::plant_next_submission(device, &[timed_out]);
        }
        let started = Instant::now();
        let sent = device.queue.submit([commands]);
        let ours = failed::last_submission(device);
        let held = memory::allocated(device).zip(self.held_before);
        let grown = held.map(|(now, before)| now.saturating_sub(before));
        self.peak_bytes = self.peak_bytes.max(grown);
        wait::poll_until(&device.device, sent, label)?;
        let took = started.elapsed().as_secs_f64() * 1e3;
        if device.is_lost() {
            return Err(format!("the GPU device was lost under {label}"));
        }
        if let Some(buffer) = failed::claim(device, |submission| submission == ours).first() {
            return Err(buffer.describe());
        }
        self.longest_ms = self.longest_ms.max(clocked.unwrap_or(took));
        wait::submission_finished();
        Ok(())
    }
}
