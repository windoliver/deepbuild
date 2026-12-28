//! The status guard and the status colors (issue #382; canvas primitives: Status guard, The
//! status-color rule): the two passes after the finish, wherever status can show. The guard runs
//! over the finished frame (display-referred, sRGB-encoded, f32), moving every pixel within the
//! look's distance of a status color to the nearest allowed color and counting what it moved
//! (the `status_guard {pixels_moved}` notice); the status colors then composite the status layer,
//! the marks and the legend the driver rasterized, over the slot, so their pixels are exact and
//! nothing the frame drew covers them. Below internal scale 1 the guard writes the internal frame
//! and the status colors draw after the upscale (#386). Neither runs in a document where status can't show: the
//! driver attaches the stage only there.

use std::sync::{Arc, Mutex};

use bytemuck::{Pod, Zeroable};
use deep_gpu::counted::CountedView as _;
use deep_gpu::device::Device;
use deep_gpu::encode::Job;
use deep_gpu::render::{Determinism, Pass, Resolution};
use deep_gpu::surface::FORMAT;

use crate::{
    bind_group, buffer_entry, full_pass, pipeline, read_back, read_texture, target, texture2d,
    texture_entry, timed, write_texture, After, AfterFrame, Profiler,
};

const SHADER: &str = include_str!("status.wgsl");
/// The pass that moves operator pixels off the status colors, in the frame's status_guard place.
pub const GUARD_PASS: &str = "status.guard";
/// The pass that draws the status marks and the legend, in the frame's status_colors place.
pub const COLORS_PASS: &str = "status.colors";
/// The finished frame's format: display-referred, sRGB-encoded, in f32 so the guard's move is
/// exact before the slot quantizes it.
pub const FINISHED: wgpu::TextureFormat = wgpu::TextureFormat::Rgba32Float;

/// How the guard moves a clashing pixel.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mode {
    /// To the nearest allowed color, along the OKLab line from a lone status color it clashes with.
    Line,
    /// The planted guard: every clashing pixel to grey OKLab (0.80, 0, 0).
    Grey,
}

/// The look's status map as the guard reads it: each status color in OKLab, and the distance.
#[derive(Clone, Debug, PartialEq)]
pub struct Guard {
    pub colors: Vec<[f64; 3]>,
    pub min_distance: f64,
    pub mode: Mode,
}

deep_gpu::paired! { guard_uniform: "status.wgsl", Guard;
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct GuardUniform {
    colors: [[f32; 4]; 9],
    count: u32,
    min_distance: f32,
    mode: u32,
    quantize: u32,
}
}

impl Guard {
    /// The uniform; `quantize` when the run's target is an 8-bit slot.
    fn uniform(&self, quantize: bool) -> GuardUniform {
        let mut colors = [[0f32; 4]; 9];
        for (slot, c) in colors.iter_mut().zip(&self.colors) {
            *slot = [c[0] as f32, c[1] as f32, c[2] as f32, 0.0];
        }
        GuardUniform {
            colors,
            count: self.colors.len().min(9) as u32,
            min_distance: self.min_distance as f32,
            mode: match self.mode {
                Mode::Line => 0,
                Mode::Grey => 1,
            },
            quantize: u32::from(quantize),
        }
    }
}

/// The status layer the driver rasterized: premultiplied RGBA, rows top-down, at the frame's size.
#[derive(Clone, Debug, PartialEq)]
pub struct Layer {
    pub size: [u32; 2],
    pub rgba: Arc<[u8]>,
    /// The boxes its marks and legend entries own, px `[x, y, w, h]`, which the finish leaves
    /// undithered whether or not the layer's shapes fill them (#418).
    pub covers: Vec<[f64; 4]>,
}

/// The stage's GPU side: the two pipelines, the guard's uniform and its counter, and the layer.
pub struct Stage {
    guard_layout: wgpu::BindGroupLayout,
    guard_slot: wgpu::RenderPipeline,
    guard_f32: wgpu::RenderPipeline,
    uniform: wgpu::Buffer,
    counter: wgpu::Buffer,
    colors_layout: wgpu::BindGroupLayout,
    colors_pipeline: wgpu::RenderPipeline,
    layer_texture: Option<(wgpu::Texture, wgpu::TextureView, [u32; 2])>,
    pub guard: Option<Guard>,
    pub layer: Option<Layer>,
    pub profiler: Option<Profiler>,
}

/// The stage shared between the GPU-layer view (which runs its passes) and the driver (which sets
/// the guard and the layer each frame and reads the count after it).
pub type SharedStage = Arc<Mutex<Stage>>;

/// A lock that outlives a panic on the other side.
pub fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

fn buffer_layout(binding: u32, ty: wgpu::BufferBindingType) -> wgpu::BindGroupLayoutEntry {
    buffer_entry(binding, wgpu::ShaderStages::FRAGMENT, ty)
}

impl Stage {
    pub fn new(device: &Device) -> Stage {
        let d = &device.device;
        let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("status"),
            source: wgpu::ShaderSource::Wgsl(SHADER.into()),
        });
        let guard_layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some(GUARD_PASS),
            entries: &[
                texture_entry(),
                buffer_layout(1, wgpu::BufferBindingType::Uniform),
                buffer_layout(2, wgpu::BufferBindingType::Storage { read_only: false }),
            ],
        });
        let colors_layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some(COLORS_PASS),
            entries: &[texture_entry()],
        });
        let pipeline = |label: &str,
                        layout: &wgpu::BindGroupLayout,
                        entry: &str,
                        format: wgpu::TextureFormat,
                        blend: Option<wgpu::BlendState>| {
            let pl = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                label: Some(label),
                bind_group_layouts: &[Some(layout)],
                immediate_size: 0,
            });
            let targets = [target(format, blend)];
            pipeline(
                d,
                label,
                Some(&pl),
                &module,
                ("full_vs", &[]),
                Some((entry, &targets)),
                None,
            )
        };
        let guard_slot = pipeline(GUARD_PASS, &guard_layout, "guard_fs", FORMAT, None);
        let guard_f32 = pipeline(GUARD_PASS, &guard_layout, "guard_fs", FINISHED, None);
        let colors_pipeline = pipeline(
            COLORS_PASS,
            &colors_layout,
            "colors_fs",
            FORMAT,
            Some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING),
        );
        let uniform = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some("status guard"),
            size: std::mem::size_of::<GuardUniform>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let counter = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some("status guard moved"),
            size: 4,
            usage: wgpu::BufferUsages::STORAGE
                | wgpu::BufferUsages::COPY_DST
                | wgpu::BufferUsages::COPY_SRC,
            mapped_at_creation: false,
        });
        Stage {
            guard_layout,
            guard_slot,
            guard_f32,
            uniform,
            counter,
            colors_layout,
            colors_pipeline,
            layer_texture: None,
            guard: None,
            layer: None,
            profiler: None,
        }
    }

    /// Writes the guard's uniform and clears its counter for one run; `quantize` when the run's
    /// target is an 8-bit slot.
    fn arm(&self, device: &Device, guard: &Guard, quantize: bool) {
        deep_gpu::alloc::outside(|| {
            device.queue.write_buffer(
                &self.uniform,
                0,
                bytemuck::bytes_of(&guard.uniform(quantize)),
            );
            device.queue.write_buffer(&self.counter, 0, &[0, 0, 0, 0]);
        });
    }

    fn guard_bind(&self, device: &Device, input: &wgpu::TextureView) -> wgpu::BindGroup {
        deep_gpu::alloc::outside(|| {
            bind_group(
                &device.device,
                GUARD_PASS,
                &self.guard_layout,
                [
                    wgpu::BindingResource::TextureView(input),
                    self.uniform.as_entire_binding(),
                    self.counter.as_entire_binding(),
                ],
            )
        })
    }

    /// The layer's texture at its size, written from the layer's bytes.
    fn upload_layer(&mut self, device: &Device, layer: &Layer) -> wgpu::TextureView {
        let d = &device.device;
        if self
            .layer_texture
            .as_ref()
            .is_none_or(|(_, _, s)| *s != layer.size)
        {
            let texture = deep_gpu::alloc::outside(|| {
                texture2d(
                    d,
                    "status layer",
                    layer.size,
                    wgpu::TextureFormat::Rgba8Unorm,
                    wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
                )
            });
            let view = texture.counted_view(&Default::default());
            self.layer_texture = Some((texture, view, layer.size));
        }
        let (texture, view, _) = self.layer_texture.as_ref().expect("made above");
        deep_gpu::alloc::outside(|| {
            let row = layer.size[0] * 4;
            write_texture(&device.queue, texture, 0, &layer.rgba, row, layer.size);
        });
        view.clone()
    }

    /// How many pixels the last run's guard moved: the counter, read back once the run is done.
    pub fn moved(&self, device: &Device) -> Option<u32> {
        let data = read_back(
            device,
            "status guard moved read back",
            4,
            |encoder, staging| encoder.copy_buffer_to_buffer(&self.counter, 0, staging, 0, 4),
        )?;
        Some(u32::from_le_bytes(data[..4].try_into().ok()?))
    }

    /// Runs the guard from `source` into `target`, both [`FINISHED`], on `device`'s queue (#430: the
    /// pixels a 2D writer layer's operators wrote).
    pub fn guard_into(
        &mut self,
        device: &Device,
        guard: &Guard,
        source: &wgpu::TextureView,
        target: &wgpu::TextureView,
    ) {
        self.arm(device, guard, false);
        let bind = self.guard_bind(device, source);
        let mut encoder = device.device.create_command_encoder(&Default::default());
        full_pass(
            &mut encoder,
            GUARD_PASS,
            target,
            wgpu::LoadOp::Clear(wgpu::Color::BLACK),
            &self.guard_f32,
            &bind,
            None,
        );
        device.queue.submit([encoder.finish()]);
    }

    /// Runs the guard alone over `input` (f32 RGBA, rows top-down, `size`): the guarded image in
    /// the same shape and how many pixels moved (the `guard` call).
    pub fn guard_image(
        &mut self,
        device: &Device,
        guard: &Guard,
        input: &[u8],
        size: [u32; 2],
    ) -> Option<(Vec<u8>, u32)> {
        self.guard_image_as(device, guard, input, size, false)
    }

    fn guard_image_as(
        &mut self,
        device: &Device,
        guard: &Guard,
        input: &[u8],
        size: [u32; 2],
        quantize: bool,
    ) -> Option<(Vec<u8>, u32)> {
        let d = &device.device;
        let texture = |label, usage| texture2d(d, label, size, FINISHED, usage);
        let source = texture(
            "status guard input",
            wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
        );
        write_texture(&device.queue, &source, 0, input, size[0] * 16, size);
        let target = texture(
            "status guard output",
            wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
        );
        self.arm(device, guard, quantize);
        let bind = self.guard_bind(device, &source.counted_view(&Default::default()));
        let mut encoder = d.create_command_encoder(&Default::default());
        full_pass(
            &mut encoder,
            GUARD_PASS,
            &target.counted_view(&Default::default()),
            wgpu::LoadOp::Clear(wgpu::Color::BLACK),
            &self.guard_f32,
            &bind,
            None,
        );
        device.queue.submit([encoder.finish()]);
        let out = read_texture(device, &target, size, 16)?;
        let moved = self.moved(device)?;
        Some((out, moved))
    }
}

/// The stage as the frame's passes after the finish.
pub struct Shared(pub SharedStage);

impl After for Shared {
    fn passes(&self) -> Vec<Pass> {
        let pass = |name: &str, place, ns_per_px| Pass {
            name: name.into(),
            place,
            order: 0,
            reads: vec!["slot"],
            writes: vec!["slot"],
            keeps: Vec::new(),
            resolution: Resolution::Full,
            ns_per_px,
            determinism: Determinism::SameMachine,
        };
        let mut colors = pass(COLORS_PASS, "status_colors", 0.02);
        // Status outlines are depth-tested against the core's depth target (#386).
        colors.reads.push("depth");
        vec![pass(GUARD_PASS, "status_guard", 0.08), colors]
    }

    fn covers(&self) -> Option<Layer> {
        lock(&self.0).layer.clone()
    }

    fn jobs(&mut self, device: &Device, frame: &AfterFrame<'_>) -> Vec<(String, Job)> {
        let mut s = lock(&self.0);
        let mut jobs: Vec<(String, Job)> = Vec::new();
        let profiler = s.profiler.clone();
        // The guard: the finished frame into the slot, every clashing pixel moved. Without a
        // guard (status can't show) the stage isn't attached, so this always runs here.
        let guard = s.guard.clone().unwrap_or(Guard {
            colors: Vec::new(),
            min_distance: 0.0,
            mode: Mode::Line,
        });
        s.arm(device, &guard, true);
        let bind = s.guard_bind(device, frame.finished);
        let (slot, pipeline, p) = (
            frame.guarded.clone(),
            s.guard_slot.clone(),
            profiler.clone(),
        );
        jobs.push((
            GUARD_PASS.into(),
            Box::new(move |encoder| {
                timed(&p, GUARD_PASS, encoder, |encoder, timestamps| {
                    full_pass(
                        encoder,
                        GUARD_PASS,
                        &slot,
                        wgpu::LoadOp::Clear(wgpu::Color::BLACK),
                        &pipeline,
                        &bind,
                        timestamps,
                    )
                })
            }),
        ));
        // The status colors: the layer over the slot, exact.
        if let Some(layer) = s.layer.clone() {
            let view = s.upload_layer(device, &layer);
            let bind = deep_gpu::alloc::outside(|| {
                bind_group(
                    &device.device,
                    COLORS_PASS,
                    &s.colors_layout,
                    [wgpu::BindingResource::TextureView(&view)],
                )
            });
            let (slot, pipeline) = (frame.slot.clone(), s.colors_pipeline.clone());
            jobs.push((
                COLORS_PASS.into(),
                Box::new(move |encoder| {
                    timed(&profiler, COLORS_PASS, encoder, |encoder, timestamps| {
                        full_pass(
                            encoder,
                            COLORS_PASS,
                            &slot,
                            wgpu::LoadOp::Load,
                            &pipeline,
                            &bind,
                            timestamps,
                        )
                    })
                }),
            ));
        }
        jobs
    }
}

#[cfg(test)]
mod tests {
    use deep_canvas::color::{srgb_to_oklab, Oklab, Srgb};
    use deep_gpu::device::{Backend, Gpu};

    use super::{Guard, Mode, Stage};

    const RELIEF_CUT: [[u8; 3]; 9] = [
        [0x00, 0x74, 0x29],
        [0xbf, 0x23, 0x2b],
        [0x86, 0x45, 0xb0],
        [0x80, 0x2c, 0x01],
        [0x63, 0x5a, 0x01],
        [0x00, 0x63, 0xb8],
        [0x9b, 0x50, 0x05],
        [0x03, 0x5d, 0x53],
        [0x63, 0x64, 0x64],
    ];

    fn oklab(srgb: [f64; 3]) -> [f64; 3] {
        let Oklab { l, a, b } = srgb_to_oklab(Srgb {
            r: srgb[0],
            g: srgb[1],
            b: srgb[2],
        });
        [l, a, b]
    }

    fn code(c: [u8; 3]) -> [f64; 3] {
        oklab(c.map(|v| f64::from(v) / 255.0))
    }

    fn apart(a: [f64; 3], b: [f64; 3]) -> f64 {
        (0..3).map(|k| (a[k] - b[k]).powi(2)).sum::<f64>().sqrt()
    }

    fn guarded_on_an_8_bit_slot(pixel: [u8; 3]) -> ([f64; 3], f64, f64) {
        let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
        let device = gpu.device();
        let colors: Vec<[f64; 3]> = RELIEF_CUT.iter().map(|c| code(*c)).collect();
        let guard = Guard {
            colors: colors.clone(),
            min_distance: 0.1,
            mode: Mode::Line,
        };
        let input: Vec<u8> = pixel
            .iter()
            .map(|v| f32::from(*v) / 255.0)
            .chain([1.0])
            .flat_map(f32::to_le_bytes)
            .collect();
        let (out, moved) = Stage::new(&device)
            .guard_image_as(&device, &guard, &input, [1, 1], true)
            .expect("the guard's output reads back");
        assert_eq!(moved, 1);
        let at = |k: usize| f32::from_le_bytes(out[k * 4..k * 4 + 4].try_into().unwrap());
        let landed = [at(0), at(1), at(2)].map(|v| (f64::from(v) * 255.0).round() / 255.0);
        let lab = oklab(landed);
        let nearest = colors
            .iter()
            .map(|c| apart(lab, *c))
            .fold(f64::MAX, f64::min);
        (landed, nearest, apart(lab, code(pixel)))
    }

    #[test]
    fn an_8_bit_slot_moves_the_relief_cut_band_to_the_nearest_allowed_code() {
        let (landed, nearest, moved_by) = guarded_on_an_8_bit_slot([0x64, 0x44, 0x26]);
        assert!(
            nearest >= 0.1,
            "{landed:?} is {nearest} from a status color"
        );
        assert!(
            moved_by <= 0.0398 + 0.01,
            "{landed:?} moved {moved_by}, past the nearest allowed code #504230 at 0.0398 + 0.01"
        );
    }

    #[test]
    fn a_crowded_pixel_at_the_gamut_edge_moves_no_farther_than_the_line_takes_it() {
        let (landed, nearest, moved_by) = guarded_on_an_8_bit_slot([178, 69, 8]);
        assert!(
            nearest >= 0.1,
            "{landed:?} is {nearest} from a status color"
        );
        assert!(
            moved_by <= 0.0934 + 0.003,
            "{landed:?} moved {moved_by}, past the line's allowed #e14800 at 0.0934"
        );
    }
}
