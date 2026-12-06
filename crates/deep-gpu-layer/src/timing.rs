//! The `adapter` and `tick` calls (issue #379; tests/acceptance/379/README.md, Other calls): the
//! device's timestamp features as the meter uses them, and one waited submission bracketed by
//! timestamp writes, whose ticks the proof checks against the host's wall time.

use std::time::Instant;

use deep_gpu::counted::CountedView as _;
use deep_gpu::device::{Backend, Device};
use serde_json::{json, Value};

use crate::{refused, App};

const SHADER: &str = include_str!("tick.wgsl");
const SIZE: u32 = 1024;

pub fn adapter(app: &mut App) -> Value {
    let backend = app.backend;
    app.worker.run(move |state| {
        let d = state.gpu.device();
        let ts = d.timestamps;
        let mut reply = json!({
            "backend": match backend {
                Backend::Noop => "noop",
                Backend::Gpu if cfg!(target_os = "macos") => "metal",
                Backend::Gpu => "gpu",
            },
            "name": d.name,
            "timestamps": {
                "query": ts.query, "inside_encoders": ts.inside_encoders, "inside_passes": ts.inside_passes,
                "period_ns": ts.period_ns,
            },
            "withheld": [],
        });
        crate::seam::adapter(&state.gpu, &mut reply);
        reply
    })
}

/// A full-screen pass of `loops` iterations per pixel, timed by its timestamp writes.
struct Spin {
    pipeline: wgpu::RenderPipeline,
    bind: wgpu::BindGroup,
    uniform: wgpu::Buffer,
    target: wgpu::TextureView,
    query: wgpu::QuerySet,
    resolve: wgpu::Buffer,
    read: wgpu::Buffer,
}

impl Spin {
    fn new(device: &Device) -> Spin {
        let d = &device.device;
        let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("tick"),
            source: wgpu::ShaderSource::Wgsl(SHADER.into()),
        });
        let layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("tick"),
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::FRAGMENT,
                ty: wgpu::BindingType::Buffer {
                    ty: wgpu::BufferBindingType::Uniform,
                    has_dynamic_offset: false,
                    min_binding_size: None,
                },
                count: None,
            }],
        });
        let uniform = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some("tick loops"),
            size: 16,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let bind = d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("tick"),
            layout: &layout,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: uniform.as_entire_binding(),
            }],
        });
        let pipeline_layout = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("tick"),
            bind_group_layouts: &[Some(&layout)],
            immediate_size: 0,
        });
        let format = wgpu::TextureFormat::Rgba8Unorm;
        let pipeline = d.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("tick"),
            layout: Some(&pipeline_layout),
            vertex: wgpu::VertexState {
                module: &module,
                entry_point: Some("full"),
                compilation_options: Default::default(),
                buffers: &[],
            },
            primitive: Default::default(),
            depth_stencil: None,
            multisample: Default::default(),
            fragment: Some(wgpu::FragmentState {
                module: &module,
                entry_point: Some("spin"),
                compilation_options: Default::default(),
                targets: &[Some(format.into())],
            }),
            multiview_mask: None,
            cache: None,
        });
        let target = d
            .create_texture(&wgpu::TextureDescriptor {
                label: Some("tick"),
                size: wgpu::Extent3d {
                    width: SIZE,
                    height: SIZE,
                    depth_or_array_layers: 1,
                },
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format,
                usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
                view_formats: &[],
            })
            .counted_view(&Default::default());
        let query = d.create_query_set(&wgpu::QuerySetDescriptor {
            label: Some("tick"),
            ty: wgpu::QueryType::Timestamp,
            count: 2,
        });
        let buffer = |usage| {
            d.create_buffer(&wgpu::BufferDescriptor {
                label: Some("tick times"),
                size: 16,
                usage,
                mapped_at_creation: false,
            })
        };
        Spin {
            pipeline,
            bind,
            uniform,
            target,
            query,
            resolve: buffer(wgpu::BufferUsages::QUERY_RESOLVE | wgpu::BufferUsages::COPY_SRC),
            read: buffer(wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST),
        }
    }

    /// One submission of `loops`, waited for: its ticks, and the wall time from submit to the
    /// wait's return in ns.
    fn run(&self, device: &Device, loops: u32) -> Option<(u64, u64)> {
        device
            .queue
            .write_buffer(&self.uniform, 0, bytemuck::cast_slice(&[loops, 0, 0, 0]));
        let mut encoder = device.device.create_command_encoder(&Default::default());
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("tick"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &self.target,
                    resolve_target: None,
                    depth_slice: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color::BLACK),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                timestamp_writes: Some(wgpu::RenderPassTimestampWrites {
                    query_set: &self.query,
                    beginning_of_pass_write_index: Some(0),
                    end_of_pass_write_index: Some(1),
                }),
                ..Default::default()
            });
            pass.set_pipeline(&self.pipeline);
            pass.set_bind_group(0, &self.bind, &[]);
            pass.draw(0..3, 0..1);
        }
        let buffer = encoder.finish();
        let started = Instant::now();
        device.queue.submit([buffer]);
        let _ = deep_gpu::wait::poll(&device.device, "timing::run");
        let wall = started.elapsed().as_nanos() as u64;
        // The samples are resolved in a submission of their own, once the pass's has completed:
        // resolved in the pass's command buffer, the end-of-pass sample can land after the
        // resolve on Apple GPUs, so a trial reads the last trial's end, or nothing.
        let mut encoder = device.device.create_command_encoder(&Default::default());
        encoder.resolve_query_set(&self.query, 0..2, &self.resolve, 0);
        encoder.copy_buffer_to_buffer(&self.resolve, 0, &self.read, 0, 16);
        device.queue.submit([encoder.finish()]);
        let _ = deep_gpu::wait::poll(&device.device, "timing::run");
        let slice = self.read.slice(..);
        slice.map_async(wgpu::MapMode::Read, |_| {});
        let _ = deep_gpu::wait::poll(&device.device, "timing::run");
        let ticks = {
            let data = slice.get_mapped_range().ok()?;
            let begin = u64::from_le_bytes(data[..8].try_into().ok()?);
            let end = u64::from_le_bytes(data[8..16].try_into().ok()?);
            end.saturating_sub(begin)
        };
        self.read.unmap();
        Some((ticks, wall))
    }
}

/// The next trial's loop count: the last one scaled toward `target` from the `ns` it took, by
/// at most 16, and always at least one more, up to the u32 maximum (timestamps that read zero
/// grow it sixteenfold a trial; the count saturates instead of overflowing).
fn grown(loops: u32, ns: f64, target: f64) -> u32 {
    let grow = if ns > 0.0 {
        (target / ns).clamp(1.0, 16.0)
    } else {
        16.0
    };
    ((f64::from(loops) * grow) as u32).max(loops.saturating_add(1))
}

/// What one trial decides: the next trial's loop count, a submission sized, or timestamps
/// that read zero.
#[derive(Debug, PartialEq)]
enum Trial {
    Grow(u32),
    Sized,
    ZeroTicks,
}

/// One trial of `loops` loops that read `ns` of GPU time and took `wall_ns` to come back, judged
/// against `target`: sized once the GPU time reaches 80% of it; past four times the target of
/// wall time the ladder stops, since growing would only run the GPU longer: zero ticks then
/// say the timestamps don't work, and anything else is sized as it is; else grown.
fn judge(loops: u32, ns: f64, wall_ns: f64, target: f64) -> Trial {
    if ns > target * 0.8 {
        Trial::Sized
    } else if wall_ns > target * 4.0 {
        if ns > 0.0 {
            Trial::Sized
        } else {
            Trial::ZeroTicks
        }
    } else {
        Trial::Grow(grown(loops, ns, target))
    }
}

/// `{"call": "tick", "gpu_ms"}`: a submission sized, from short trial runs, to take about
/// `gpu_ms` of GPU time.
pub fn tick(app: &mut App, call: &Value) -> Value {
    let Some(gpu_ms) = call["gpu_ms"]
        .as_f64()
        .filter(|g| *g > 0.0 && *g <= 10_000.0)
    else {
        return refused("bad_input", "gpu_ms is a time in ms");
    };
    app.worker.run(move |state| {
        let device = state.gpu.device();
        let Some(period) = device.timestamps.period_ns.map(f64::from) else {
            return refused("no_timestamps", "the device writes no pass timestamps");
        };
        let spin = Spin::new(&device);
        let target = gpu_ms * 1e6;
        let mut loops = 64u32;
        // The last trial: its loop count and the ticks it read.
        let mut tried = (loops, 0u64);
        for _ in 0..8 {
            let Some((ticks, wall)) = spin.run(&device, loops) else {
                return refused("no_read_back", "the timestamps didn't map");
            };
            tried = (loops, ticks);
            match judge(loops, ticks as f64 * period, wall as f64, target) {
                Trial::Grow(next) => loops = next,
                Trial::Sized | Trial::ZeroTicks => break,
            }
        }
        // Timestamps that still read zero at the last trial can't size a submission; the call
        // says so, naming that trial, rather than reporting a zero interval.
        if tried.1 == 0 {
            return refused(
                "no_timestamps",
                format!("the pass timestamps read zero at {} loops", tried.0),
            );
        }
        match spin.run(&device, loops) {
            Some((ticks, wall)) => json!({
                "ticks": ticks, "period_ns": period, "gpu_ns": ticks as f64 * period, "wall_ns": wall, "loops": loops,
            }),
            None => refused("no_read_back", "the timestamps didn't map"),
        }
    })
}

#[cfg(test)]
mod tests {
    use super::{grown, judge, Trial};

    /// Timestamps that read zero grow the trial sixteenfold each time; eight trials from 64
    /// loops pass the u32 maximum, where the count saturates instead of overflowing.
    #[test]
    fn zero_ticks_saturate_the_loop_count() {
        let mut loops = 64u32;
        for _ in 0..8 {
            loops = grown(loops, 0.0, 50e6);
        }
        assert_eq!(loops, u32::MAX);
    }

    /// A trial that took four times the target of wall time and read no ticks says the
    /// timestamps don't work; growing it would only lengthen the submission.
    #[test]
    fn a_long_trial_that_reads_zero_is_zero_ticks() {
        assert_eq!(
            judge(1 << 20, 0.0, 4.0 * 50e6 + 1.0, 50e6),
            Trial::ZeroTicks
        );
    }

    /// A trial that took four times the target of wall time but read a tenth of it is sized as
    /// it is: the timers under-read, and growing it would run the GPU longer still.
    #[test]
    fn a_long_trial_that_under_reads_is_sized() {
        assert_eq!(judge(1 << 20, 0.1 * 50e6, 5.0 * 50e6, 50e6), Trial::Sized);
    }

    /// A short trial that read too little grows.
    #[test]
    fn a_short_trial_grows() {
        assert_eq!(judge(64, 1e5, 2e5, 50e6), Trial::Grow(1024));
    }
}
