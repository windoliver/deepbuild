use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::module::{
    DATA_VOLUME_PASS, DOF_PASS, FLARE_PASS, HELD_PASS, INSET_UNLIT_PASS, LENS_RESAMPLE_PASS,
    LOCAL_TONE_PASS, MIRROR_PASS, OUTPUT_PASS, SHAFTS_PASS, VOLUME_PASS, WATER_PASS,
};
use deep_canvas_scene3d::scene::Scene;
use deep_gpu::counted::CountedView as _;
use deep_gpu::degradations::Pipelined as _;
use deep_gpu::device::Device;

use crate::env::f32_to_f16;
use crate::module::Shared;
use crate::{pipeline, read_texture, texture2d, After, Post, Renderer, DEPTH, IDS};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Rect {
    pub target: [u32; 2],
    pub at: [u32; 2],
}

impl Rect {
    pub fn bounds(&self, size: [u32; 2]) -> [u32; 4] {
        [self.at[0], self.at[1], size[0], size[1]]
    }
}

const DEPTH_NOISE: &str = "
@group(0) @binding(0) var<uniform> noise: vec4<u32>;

fn hash(v: u32) -> u32 {
    var x = v;
    x = x ^ (x >> 16u);
    x = x * 0x7feb352du;
    x = x ^ (x >> 15u);
    x = x * 0x846ca68bu;
    return x ^ (x >> 16u);
}

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4<f32> {
    let x = f32((vi << 1u) & 2u);
    let y = f32(vi & 2u);
    return vec4<f32>(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0);
}

@fragment
fn fs(@builtin(position) p: vec4<f32>) -> @builtin(frag_depth) f32 {
    let i = u32(p.y) * noise.y + u32(p.x);
    return f32(hash(noise.x ^ hash(i)) >> 8u) / 16777216.0;
}
";

fn hash(v: u32) -> u32 {
    let mut x = v;
    x ^= x >> 16;
    x = x.wrapping_mul(0x7feb_352d);
    x ^= x >> 15;
    x = x.wrapping_mul(0x846c_a68b);
    x ^ (x >> 16)
}

fn stream(seed: u32, layer: u32) -> u32 {
    hash(seed ^ hash(layer.wrapping_mul(0x9e37_79b9).wrapping_add(1)))
}

pub fn seed_texture(device: &Device, texture: &wgpu::Texture, seed: u32, layer: u32) {
    let [w, h] = [texture.width(), texture.height()];
    let bytes = texture.format().block_copy_size(None).unwrap_or(4);
    let base = stream(seed, layer);
    let draws = |n: u32| (0..n).map(move |i| hash(base ^ hash(i)));
    let data: Vec<u8> = match texture.format() {
        wgpu::TextureFormat::Rgba16Float | wgpu::TextureFormat::Rg16Float => {
            draws(w * h * bytes / 2)
                .flat_map(|x| f32_to_f16((x >> 8) as f32 / 4_194_304.0).to_le_bytes())
                .collect()
        }
        _ => draws(w * h * bytes / 4)
            .flat_map(u32::to_le_bytes)
            .collect(),
    };
    device.queue.write_texture(
        texture.as_image_copy(),
        &data,
        wgpu::TexelCopyBufferLayout {
            offset: 0,
            bytes_per_row: Some(w * bytes),
            rows_per_image: Some(h),
        },
        texture.size(),
    );
}

pub fn seed_depth(device: &Device, view: &wgpu::TextureView, seed: u32, layer: u32) {
    let d = &device.device;
    let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some("scene3d depth noise"),
        source: wgpu::ShaderSource::Wgsl(DEPTH_NOISE.into()),
    });
    let depth = wgpu::DepthStencilState {
        format: DEPTH,
        depth_write_enabled: Some(true),
        depth_compare: Some(wgpu::CompareFunction::Always),
        stencil: Default::default(),
        bias: Default::default(),
    };
    let pipe = pipeline(
        d,
        "scene3d depth noise",
        None,
        &module,
        ("vs", &[]),
        Some(("fs", &[])),
        Some(depth),
    );
    let buffer = d.create_buffer(&wgpu::BufferDescriptor {
        label: Some("scene3d depth noise"),
        size: 16,
        usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    let width = view.texture().width();
    let words = [stream(seed, layer), width, 0, 0];
    device
        .queue
        .write_buffer(&buffer, 0, bytemuck::cast_slice(&words));
    let bind = d.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some("scene3d depth noise"),
        layout: &pipe.get_bind_group_layout(0),
        entries: &[wgpu::BindGroupEntry {
            binding: 0,
            resource: buffer.as_entire_binding(),
        }],
    });
    let mut encoder = d.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("scene3d depth noise"),
            depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                view,
                depth_ops: Some(wgpu::Operations {
                    load: wgpu::LoadOp::Load,
                    store: wgpu::StoreOp::Store,
                }),
                stencil_ops: None,
            }),
            ..Default::default()
        });
        pass.uses(&pipe);
        pass.set_bind_group(0, &bind, &[]);
        pass.draw(0..3, 0..1);
    }
    device.queue.submit([encoder.finish()]);
}

pub(crate) struct Place {
    pub(crate) from: wgpu::Texture,
    pub(crate) into: wgpu::Texture,
    pub(crate) at: [u32; 4],
}

impl Place {
    pub(crate) fn record(&self, encoder: &mut wgpu::CommandEncoder) {
        let [x, y, width, height] = self.at;
        encoder.copy_texture_to_texture(
            self.from.as_image_copy(),
            wgpu::TexelCopyTextureInfo {
                texture: &self.into,
                mip_level: 0,
                origin: wgpu::Origin3d { x, y, z: 0 },
                aspect: wgpu::TextureAspect::All,
            },
            wgpu::Extent3d {
                width,
                height,
                depth_or_array_layers: 1,
            },
        );
    }
}

#[derive(Clone)]
pub(crate) struct Alone {
    pub(crate) ids: wgpu::TextureView,
    pub(crate) depth: wgpu::TextureView,
    pub(crate) resolve: wgpu::BindGroup,
}

impl Alone {
    pub(crate) fn new(
        device: &Device,
        size: [u32; 2],
        resolve: &wgpu::RenderPipeline,
        [ids_ms, depth_ms]: [&wgpu::TextureView; 2],
    ) -> Alone {
        let d = &device.device;
        let made = |label, format, usage| {
            let usage = wgpu::TextureUsages::RENDER_ATTACHMENT | usage;
            texture2d(d, label, size, format, usage).counted_view(&Default::default())
        };
        let ids = made("scene3d ids alone", IDS, wgpu::TextureUsages::empty());
        let depth = made(
            "scene3d depth alone",
            DEPTH,
            wgpu::TextureUsages::TEXTURE_BINDING,
        );
        let origin = origin(device, None);
        let view = |binding, view| wgpu::BindGroupEntry {
            binding,
            resource: wgpu::BindingResource::TextureView(view),
        };
        let resolve = d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("scene3d resolve alone"),
            layout: &resolve.get_bind_group_layout(0),
            entries: &[
                view(0, ids_ms),
                view(1, depth_ms),
                wgpu::BindGroupEntry {
                    binding: 4,
                    resource: origin.as_entire_binding(),
                },
            ],
        });
        Alone {
            ids,
            depth,
            resolve,
        }
    }
}

impl crate::Drawn {
    pub(crate) fn core_depth(&self) -> &wgpu::TextureView {
        self.alone.as_ref().map_or(&self.depth, |a| &a.depth)
    }
}

pub(crate) fn cleared(rect: Option<[u32; 4]>) -> wgpu::LoadOp<wgpu::Color> {
    match rect {
        Some(_) => wgpu::LoadOp::Load,
        None => wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
    }
}

pub(crate) fn place(pass: &mut wgpu::RenderPass<'_>, rect: Option<[u32; 4]>) {
    if let Some([x, y, w, h]) = rect {
        pass.set_viewport(x as f32, y as f32, w as f32, h as f32, 0.0, 1.0);
        pass.set_scissor_rect(x, y, w, h);
    }
}

pub(crate) fn origin(device: &Device, at: Option<[u32; 4]>) -> wgpu::Buffer {
    let buffer = device.device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("scene3d origin"),
        size: 16,
        usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    let [x, y, ..] = at.unwrap_or_default();
    let words = [x as i32, y as i32, 0, 0];
    device
        .queue
        .write_buffer(&buffer, 0, bytemuck::cast_slice(&words));
    buffer
}

impl crate::Targets {
    pub(crate) fn whole(&self) -> [u32; 2] {
        self.rect.map_or(self.size, |r| r.target)
    }
}

impl crate::Renderer {
    fn unplaced(&self, after: bool) -> Option<&'static str> {
        let glass = self.glass.is_some()
            && (!self.clear_kind_draws(crate::GLASS).is_empty()
                || self.late_draws().iter().any(|(_, reads)| *reads));
        let hidden = self.hidden.is_some() && self.batches.values().any(|b| !b.hidden.is_empty());
        [
            (
                self.oit.active,
                crate::CLEAR_NAMES[usize::from(crate::PER_PIXEL)],
            ),
            (self.subsurface.is_some(), crate::sss::SPREAD_PASS),
            (glass, crate::glass::PASS),
            (hidden, crate::hidden::PASS),
            (self.mirroring && self.mirrorer.is_some(), MIRROR_PASS),
            (self.watering && self.waterer.is_some(), WATER_PASS),
            (self.shafting && self.shafter.is_some(), SHAFTS_PASS),
            (
                self.volumer.is_some() && self.counts.volumes.on,
                VOLUME_PASS,
            ),
            (
                self.data_volumer.as_ref().is_some_and(|v| v.drawn()),
                DATA_VOLUME_PASS,
            ),
            (
                self.planted.guard_refuses_dof && self.dofing && self.doffer.is_some(),
                DOF_PASS,
            ),
            (self.bends(), LENS_RESAMPLE_PASS),
            (!self.in_hand.is_empty(), HELD_PASS),
            (self.flaring && self.flarer.is_some(), FLARE_PASS),
            (
                self.toning && self.toner.is_some() && !self.planted.guard_passes_local_tone,
                LOCAL_TONE_PASS,
            ),
            (self.crop.is_some(), OUTPUT_PASS),
            (
                self.print.is_some() && !self.planted.draws_black,
                crate::print::PRINT_PASS,
            ),
            (
                self.frame_history.jobs.is_some(),
                crate::history::RESOLVE_PASS,
            ),
            (
                self.upscale.is_some() && self.shown_internal() != self.shown_size(),
                crate::surface::UPSCALE_PASS,
            ),
            (self.insets.unlit && self.unlit.is_some(), INSET_UNLIT_PASS),
            (
                self.outline_draw(false).is_some(),
                crate::surface::OUTLINE_PASS,
            ),
            (self.label_draw().is_some(), crate::surface::LABEL_PASS),
            (after, crate::status::GUARD_PASS),
            (self.hdr.is_some(), crate::hdr::HDR_PASS),
            (
                self.core.lens.open.is_some(),
                crate::targets::lens::LENS_PASS,
            ),
        ]
        .into_iter()
        .find_map(|(on, pass)| on.then_some(pass))
    }

    pub fn draw_into(&mut self, rect: Option<Rect>) {
        self.rect = rect;
    }

    pub(crate) fn place(&self) -> [i32; 4] {
        match (self.rect, &self.targets) {
            (Some(r), Some(t)) => [r.at[0], r.at[1], t.size[0], t.size[1]].map(|n| n as i32),
            _ => [0; 4],
        }
    }

    pub fn seed(&self, device: &Device, seed: u32) {
        let Some(t) = self.targets.as_ref() else {
            return;
        };
        seed_texture(device, &t.linear, seed, 0);
        seed_texture(device, &t.ids, seed, 1);
        seed_depth(device, &t.depth_view, seed, 2);
        let core = [&self.core.velocity, &self.core.normal, &self.core.emission];
        for (k, target) in (3..).zip(core) {
            if let Some(target) = target {
                seed_texture(device, &target.texture, seed, k);
            }
        }
    }
}

pub fn slot(device: &Device, size: [u32; 2]) -> wgpu::Texture {
    let usage = wgpu::TextureUsages::RENDER_ATTACHMENT
        | wgpu::TextureUsages::TEXTURE_BINDING
        | wgpu::TextureUsages::COPY_SRC
        | wgpu::TextureUsages::COPY_DST;
    texture2d(
        &device.device,
        "scene3d rectangle slot",
        size,
        deep_gpu::surface::FORMAT,
        usage,
    )
}

pub fn read_slot(device: &Device, slot: &wgpu::Texture) -> Option<Vec<u8>> {
    read_texture(device, slot, [slot.width(), slot.height()], 4)
}

#[allow(clippy::too_many_arguments)]
pub fn draw(
    shared: &mut Shared,
    device: &Device,
    (scene, look): (&Scene, &Look3),
    slot: &wgpu::Texture,
    rect: Rect,
    seed: u32,
    seeded: impl FnOnce(&Renderer),
) -> Option<Result<(), &'static str>> {
    let Shared {
        renderer,
        post,
        after,
        clouds,
        hdr,
        ..
    } = shared;
    let renderer = renderer.as_mut()?;
    renderer.draw_into(Some(rect));
    renderer.clouds.clone_from(clouds);
    renderer.hdr.clone_from(hdr);
    if let Some(p) = post.as_deref_mut() {
        renderer.feed(p.sources(device));
    }
    renderer.prepare(device, scene, look);
    renderer.stage_window(device, scene);
    renderer.core.lens.open.clone_from(&look.lens);
    if let Some(pass) = renderer.unplaced(after.is_some()) {
        return Some(Err(pass));
    }
    renderer.seed(device, seed);
    seed_texture(device, slot, seed, 6);
    seeded(renderer);
    let view = slot.counted_view(&Default::default());
    let jobs = crate::targets::lens::jobs(
        renderer,
        device,
        &view,
        rect.target,
        post.as_deref_mut().map(|p| p as &mut dyn Post),
        after.as_deref_mut().map(|a| a as &mut dyn After),
    );
    let mut encoder = device.device.create_command_encoder(&Default::default());
    for (_, job) in jobs {
        job(&mut encoder);
    }
    device.queue.submit([encoder.finish()]);
    let _ = deep_gpu::wait::poll(&device.device, "deep-scene3d-render::rect::draw");
    Some(Ok(()))
}
