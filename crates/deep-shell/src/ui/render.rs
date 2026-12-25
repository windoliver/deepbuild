use std::collections::HashMap;
use std::ops::Range;
use std::sync::{mpsc, Arc, Weak};

use deep_gpu::counted::{CountedView as _, Wgpu};
use deep_text::{Atlas, PAGE};

use super::color::{Hsla, Rgba};
use super::geometry::{Bounds, Pixels};
use super::gpu_ledger::{self, Submission};
use super::gpu_surfaces::{self, Event, Planted};
use super::held::{Held, Holder};
use super::path_atlas::{self, overlaps, path_tile, PathVertex, Paths, Tile, TileDraw};
use super::scene::{Paint, Primitive, RenderImage};

pub const ATLAS_PAGES: u32 = 4;

const KIND_QUAD: f32 = 0.;
const KIND_SHADOW: f32 = 1.;
const KIND_GLYPH: f32 = 2.;
const KIND_IMAGE: f32 = 3.;
const KIND_GRADIENT: f32 = 4.;
const KIND_PATH: f32 = 5.;

#[derive(Clone, Copy, Default)]
struct Instance {
    rect: [f32; 4],
    clip: [f32; 4],
    color: [f32; 4],
    border_color: [f32; 4],
    border: [f32; 4],
    radii: [f32; 4],
    uv: [f32; 4],
    params: [f32; 4],
}

enum Op {
    Instances(Range<u32>),
    Picture(PictureKey, u32),
    Surface(u64, u32),
    Clear(u32),
    Chrome(usize),
}

#[derive(Clone, Copy, PartialEq, Eq, Hash)]
enum PictureKey {
    Image(u64, usize),
}

impl Instance {
    fn floats(&self) -> impl Iterator<Item = f32> + '_ {
        [
            self.rect,
            self.clip,
            self.color,
            self.border_color,
            self.border,
            self.radii,
            self.uv,
            self.params,
        ]
        .into_iter()
        .flatten()
    }
}

fn le_bytes(values: [f32; 4]) -> [u8; 16] {
    let mut bytes = [0; 16];
    for (out, v) in bytes.as_chunks_mut::<4>().0.iter_mut().zip(values) {
        *out = v.to_le_bytes();
    }
    bytes
}

#[derive(Default)]
struct Scratch {
    sampled: Vec<u64>,
    order: Vec<usize>,
    scissors: Vec<[u32; 4]>,
    instances: Vec<Instance>,
    vertices: Vec<PathVertex>,
    tiles: Vec<Tile>,
    tile_draws: Vec<TileDraw>,
    ops: Vec<Op>,
    late: Vec<Op>,
    chrome: Vec<usize>,
    bytes: Vec<u8>,
}

struct Grown {
    label: &'static str,
    buffer: Option<wgpu::Buffer>,
}

impl Grown {
    fn new(label: &'static str) -> Grown {
        Grown {
            label,
            buffer: None,
        }
    }

    fn write(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, bytes: &[u8]) -> wgpu::Buffer {
        let size = (bytes.len() as u64).max(4).next_power_of_two();
        if self.buffer.as_ref().is_none_or(|b| b.size() < size) {
            self.buffer = Some(device.create_buffer(&wgpu::BufferDescriptor {
                label: Some(self.label),
                size,
                usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: false,
            }));
        }
        let buffer = self.buffer.clone().expect("grown buffer");
        queue.write_buffer(&buffer, 0, bytes);
        buffer
    }
}

fn rgba(c: Hsla) -> [f32; 4] {
    let c = Rgba::from(c);
    [c.r, c.g, c.b, c.a]
}

pub struct Renderer {
    device: Wgpu,
    queue: wgpu::Queue,
    quads: wgpu::RenderPipeline,
    clears: wgpu::RenderPipeline,
    paths: Paths,
    picture_layout: wgpu::BindGroupLayout,
    globals_layout: wgpu::BindGroupLayout,
    glyph_view: wgpu::TextureView,
    globals: wgpu::BindGroup,
    screen: wgpu::Buffer,
    screen_written: Option<[u8; 16]>,
    atlas: wgpu::Texture,
    atlas_seen: Vec<(u32, u64)>,
    sampler: wgpu::Sampler,
    blank: wgpu::BindGroup,
    // cache: entries 16_384, bytes 512_000_000
    images: HashMap<(u64, usize), (Weak<RenderImage>, wgpu::BindGroup, Held)>,
    surfaces: HashMap<u64, wgpu::BindGroup>,
    surface_pipelines: [wgpu::RenderPipeline; 2],
    completions: Completions,
    _glyphs: Held,
    pub glyphs_left_out: u64,
    chrome: super::chrome_render::Passes,
    scratch: Scratch,
    instance_buffer: Grown,
    vertex_buffer: Grown,
    copy_after: Option<(wgpu::Texture, wgpu::Texture)>,
}

fn compile_on_first_use(device: &Wgpu) {
    const LABEL: &str = "deep-shell compiled on first use";
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some(LABEL),
        source: wgpu::ShaderSource::Wgsl(
            "@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> { return vec4<f32>(f32(i), 0.0, 0.0, 1.0); }".into(),
        ),
    });
    drop(
        device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some(LABEL),
            layout: None,
            vertex: wgpu::VertexState {
                module: &module,
                entry_point: Some("vs"),
                compilation_options: Default::default(),
                buffers: &[],
            },
            fragment: None,
            primitive: wgpu::PrimitiveState::default(),
            depth_stencil: None,
            multisample: wgpu::MultisampleState::default(),
            multiview_mask: None,
            cache: None,
        }),
    );
}

struct Completions {
    wake: Option<mpsc::Sender<()>>,
    thread: Option<std::thread::JoinHandle<()>>,
}

impl Completions {
    fn start(device: &wgpu::Device) -> Completions {
        let (wake, woken) = mpsc::channel::<()>();
        let polled = device.clone();
        let thread = std::thread::Builder::new()
            .name("deep-shell completions".into())
            .spawn(move || {
                while woken.recv().is_ok() {
                    let _ = deep_gpu::wait::poll(&polled, "deep-shell completions");
                }
            })
            .ok();
        Completions {
            wake: Some(wake),
            thread,
        }
    }

    fn wake(&self) {
        if let Some(wake) = &self.wake {
            let _ = wake.send(());
        }
    }
}

impl Drop for Completions {
    fn drop(&mut self) {
        self.wake.take();
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

impl Renderer {
    pub fn new(device: &Wgpu, queue: &wgpu::Queue, format: wgpu::TextureFormat) -> Renderer {
        let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("deep-shell ui"),
            source: wgpu::ShaderSource::Wgsl(include_str!("ui.wgsl").into()),
        });
        let atlas = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("deep-shell ui glyphs"),
            size: wgpu::Extent3d {
                width: PAGE,
                height: PAGE,
                depth_or_array_layers: ATLAS_PAGES + super::label::LAYERS,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::R8Unorm,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        });
        let screen = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("deep-shell ui screen"),
            size: 16,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let sampler = device.create_sampler(&wgpu::SamplerDescriptor {
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            ..Default::default()
        });
        let entry = |binding, ty| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
            ty,
            count: None,
        };
        let texture = |dimension| wgpu::BindingType::Texture {
            sample_type: wgpu::TextureSampleType::Float { filterable: true },
            view_dimension: dimension,
            multisampled: false,
        };
        let globals_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("deep-shell ui globals"),
            entries: &[
                entry(
                    0,
                    wgpu::BindingType::Buffer {
                        ty: wgpu::BufferBindingType::Uniform,
                        has_dynamic_offset: false,
                        min_binding_size: None,
                    },
                ),
                entry(1, texture(wgpu::TextureViewDimension::D2Array)),
                entry(
                    2,
                    wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
                ),
                entry(3, texture(wgpu::TextureViewDimension::D2Array)),
            ],
        });
        let picture_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("deep-shell ui picture"),
            entries: &[entry(0, texture(wgpu::TextureViewDimension::D2))],
        });
        let glyph_view = atlas.counted_view(&wgpu::TextureViewDescriptor {
            dimension: Some(wgpu::TextureViewDimension::D2Array),
            ..Default::default()
        });
        let paths = Paths::new(device, &module);
        let globals = globals_group(
            device,
            &globals_layout,
            &screen,
            [&glyph_view, paths.coverage()],
            &sampler,
        );
        let layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("deep-shell ui"),
            bind_group_layouts: &[Some(&globals_layout), Some(&picture_layout)],
            immediate_size: 0,
        });
        let attributes = wgpu::vertex_attr_array![
            0 => Float32x4, 1 => Float32x4, 2 => Float32x4, 3 => Float32x4,
            4 => Float32x4, 5 => Float32x4, 6 => Float32x4, 7 => Float32x4
        ];
        let blend = Some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING);
        let surface_module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("deep-shell ui surfaces"),
            source: wgpu::ShaderSource::Wgsl(
                concat!(include_str!("ui.wgsl"), include_str!("surface.wgsl")).into(),
            ),
        });
        let pipeline =
            |module: &wgpu::ShaderModule, fragment, blend: Option<wgpu::BlendState>, label| {
                device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                    label: Some(label),
                    layout: Some(&layout),
                    vertex: wgpu::VertexState {
                        module,
                        entry_point: Some("vs"),
                        compilation_options: Default::default(),
                        buffers: &[Some(wgpu::VertexBufferLayout {
                            array_stride: std::mem::size_of::<Instance>() as u64,
                            step_mode: wgpu::VertexStepMode::Instance,
                            attributes: &attributes,
                        })],
                    },
                    fragment: Some(wgpu::FragmentState {
                        module,
                        entry_point: Some(fragment),
                        compilation_options: Default::default(),
                        targets: &[Some(wgpu::ColorTargetState {
                            format,
                            blend,
                            write_mask: wgpu::ColorWrites::ALL,
                        })],
                    }),
                    primitive: wgpu::PrimitiveState {
                        topology: wgpu::PrimitiveTopology::TriangleStrip,
                        ..Default::default()
                    },
                    depth_stencil: None,
                    multisample: wgpu::MultisampleState::default(),
                    multiview_mask: None,
                    cache: None,
                })
            };
        let quads = pipeline(&module, "fs", blend, "deep-shell ui quads");
        let clears = pipeline(&module, "fs", None, "deep-shell ui clears");
        let surface_pipelines = [
            pipeline(
                &surface_module,
                "surface_fs",
                blend,
                "deep-shell ui surfaces",
            ),
            pipeline(
                &surface_module,
                "surface_divided_fs",
                Some(wgpu::BlendState::ALPHA_BLENDING),
                "deep-shell ui surfaces divided",
            ),
        ];
        let completions = Completions::start(device);
        let blank_texture = device.create_texture_with_data(
            queue,
            &wgpu::TextureDescriptor {
                label: Some("deep-shell ui blank"),
                size: wgpu::Extent3d {
                    width: 1,
                    height: 1,
                    depth_or_array_layers: 1,
                },
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format: wgpu::TextureFormat::Rgba8Unorm,
                usage: wgpu::TextureUsages::TEXTURE_BINDING,
                view_formats: &[],
            },
            wgpu::util::TextureDataOrder::LayerMajor,
            &[0, 0, 0, 0],
        );
        let blank = picture_group(
            device,
            &picture_layout,
            &blank_texture.counted_view(&Default::default()),
        );
        Renderer {
            device: device.clone(),
            queue: queue.clone(),
            quads,
            clears,
            paths,
            picture_layout,
            globals_layout,
            glyph_view,
            globals,
            screen,
            screen_written: None,
            atlas,
            atlas_seen: Vec::new(),
            sampler,
            blank,
            images: HashMap::new(),
            surfaces: HashMap::new(),
            surface_pipelines,
            completions,
            _glyphs: Held::texture(
                Holder::Glyphs,
                [PAGE, PAGE],
                ATLAS_PAGES + super::label::LAYERS,
                wgpu::TextureFormat::R8Unorm,
            ),
            glyphs_left_out: 0,
            chrome: super::chrome_render::Passes::new(device, format),
            scratch: Scratch::default(),
            instance_buffer: Grown::new("deep-shell ui instances"),
            vertex_buffer: Grown::new("deep-shell ui paths"),
            copy_after: None,
        }
    }

    pub fn device(&self) -> &Wgpu {
        &self.device
    }

    pub fn queue(&self) -> &wgpu::Queue {
        &self.queue
    }

    pub(super) fn commit(&self, submission: Submission, work: wgpu::CommandBuffer) {
        gpu_ledger::submit(&self.queue, submission, work, |_| {});
        self.completions.wake();
    }

    pub fn sampler(&self) -> &wgpu::Sampler {
        &self.sampler
    }

    fn upload_image(&mut self, image: &Arc<RenderImage>, frame: usize) {
        if self.images.contains_key(&(image.id, frame)) {
            return;
        }
        let Some(bgra) = image.as_bytes(frame) else {
            return;
        };
        let size = image.size(frame);
        let texture = self.device.create_texture_with_data(
            &self.queue,
            &wgpu::TextureDescriptor {
                label: Some("deep-shell ui image"),
                size: wgpu::Extent3d {
                    width: (size.width.0 as u32).max(1),
                    height: (size.height.0 as u32).max(1),
                    depth_or_array_layers: 1,
                },
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format: wgpu::TextureFormat::Bgra8Unorm,
                usage: wgpu::TextureUsages::TEXTURE_BINDING,
                view_formats: &[],
            },
            wgpu::util::TextureDataOrder::LayerMajor,
            bgra,
        );
        let group = picture_group(
            &self.device,
            &self.picture_layout,
            &texture.counted_view(&Default::default()),
        );
        let held = Held::texture(
            Holder::Images,
            [texture.width(), texture.height()],
            1,
            texture.format(),
        );
        self.images
            .insert((image.id, frame), (Arc::downgrade(image), group, held));
    }

    pub(crate) fn write_atlas(&self, layer: u32, bytes: &[u8], rect: deep_text::Rect) {
        self.queue.write_texture(
            wgpu::TexelCopyTextureInfo {
                texture: &self.atlas,
                mip_level: 0,
                origin: wgpu::Origin3d {
                    x: rect.x,
                    y: rect.y,
                    z: layer,
                },
                aspect: wgpu::TextureAspect::All,
            },
            bytes,
            wgpu::TexelCopyBufferLayout {
                offset: u64::from(rect.y * PAGE + rect.x),
                bytes_per_row: Some(PAGE),
                rows_per_image: None,
            },
            wgpu::Extent3d {
                width: rect.w,
                height: rect.h,
                depth_or_array_layers: 1,
            },
        );
    }

    pub fn upload_atlas(&mut self, atlas: &Atlas) {
        for (index, page) in atlas.pages().iter().enumerate().take(ATLAS_PAGES as usize) {
            let layer = index as u32;
            let seen = self.atlas_seen.get(index).copied();
            let write = |rect: deep_text::Rect| self.write_atlas(layer, page.bytes(), rect);
            match seen {
                Some((generation, written)) if generation == page.generation() => {
                    for rect in page.changed_since(written) {
                        write(rect);
                    }
                }
                _ => write(deep_text::Rect {
                    x: 0,
                    y: 0,
                    w: PAGE,
                    h: PAGE,
                }),
            }
            let now = (page.generation(), page.written());
            if index < self.atlas_seen.len() {
                self.atlas_seen[index] = now;
            } else {
                self.atlas_seen.push(now);
            }
        }
    }

    pub fn draw(
        &mut self,
        target: &wgpu::TextureView,
        size: [u32; 2],
        scale: f32,
        scene: &[Primitive],
        damage: Option<&[Bounds<Pixels>]>,
        clear: Hsla,
    ) {
        if super::frame_log::compiles_now() {
            compile_on_first_use(&self.device);
        }
        self.images
            .retain(|_, (image, ..)| image.strong_count() > 0);
        let mut scratch = std::mem::take(&mut self.scratch);
        let Scratch {
            sampled,
            order,
            scissors,
            instances,
            vertices,
            tiles,
            tile_draws,
            ops,
            late,
            chrome,
            bytes,
        } = &mut scratch;
        sampled.clear();
        order.clear();
        scissors.clear();
        instances.clear();
        vertices.clear();
        tiles.clear();
        tile_draws.clear();
        ops.clear();
        late.clear();
        chrome.clear();
        for p in scene {
            if let Paint::Surface { id, view } = &p.paint {
                if !sampled.contains(id) {
                    sampled.push(*id);
                }
                if !self.surfaces.contains_key(id) {
                    let group = picture_group(&self.device, &self.picture_layout, view);
                    self.surfaces.insert(*id, group);
                }
            }
        }
        self.surfaces.retain(|id, _| sampled.contains(id));
        let surfaces_last = gpu_surfaces::planted() == Planted::AfterScene;
        let device_rect = |b: &Bounds<Pixels>| {
            [
                b.origin.x.0 * scale,
                b.origin.y.0 * scale,
                b.size.width.0 * scale,
                b.size.height.0 * scale,
            ]
        };
        let spread = super::chrome_render::spread(scene, damage);
        match spread.as_deref() {
            None => scissors.push([0, 0, size[0], size[1]]),
            Some(rects) => scissors.extend(rects.iter().filter_map(|r| {
                let d = device_rect(r);
                let x0 = d[0].floor().max(0.) as u32;
                let y0 = d[1].floor().max(0.) as u32;
                let x1 = ((d[0] + d[2]).ceil() as u32).min(size[0]);
                let y1 = ((d[1] + d[3]).ceil() as u32).min(size[1]);
                (x1 > x0 && y1 > y0).then_some([x0, y0, x1 - x0, y1 - y0])
            })),
        }
        if scissors.is_empty() {
            self.scratch = scratch;
            if self.copy_after.is_some() {
                let mut encoder = self.device.create_command_encoder(&Default::default());
                self.encode_copy(&mut encoder);
                self.commit(Submission::Copy, encoder.finish());
            }
            return;
        }
        let screen = le_bytes([size[0] as f32, size[1] as f32, scale, 0.]);
        if self.screen_written != Some(screen) {
            self.queue.write_buffer(&self.screen, 0, &screen);
            self.screen_written = Some(screen);
        }
        instances.push(Instance {
            rect: [0., 0., size[0] as f32, size[1] as f32],
            clip: [0., 0., size[0] as f32, size[1] as f32],
            color: rgba(clear),
            params: [KIND_QUAD, 0., 0., 0.],
            ..Instance::default()
        });
        let push_instance = |ops: &mut Vec<Op>, index: u32| match ops.last_mut() {
            Some(Op::Instances(r)) if r.end == index => r.end += 1,
            _ => ops.push(Op::Instances(index..index + 1)),
        };
        let touched = |p: &Primitive| {
            path_tile(device_rect(&p.bounds), device_rect(&p.clip), size)
                .is_some_and(|(device, _)| scissors.iter().any(|s| overlaps(*s, device)))
        };
        order.extend((0..scene.len()).filter(|&i| match &scene[i].paint {
            Paint::Image { .. } | Paint::Chrome(_) => true,
            _ => touched(&scene[i]),
        }));
        let effects_last = super::chrome_layers::effects_last();
        order.sort_unstable_by_key(|&i| {
            let after_frame = effects_last
                && matches!(
                    scene[i].paint,
                    Paint::Chrome(super::chrome_layers::Chrome::Effect(_))
                );
            (after_frame, scene[i].band, i)
        });
        for &at in order.iter() {
            let p = &scene[at];
            let rect = device_rect(&p.bounds);
            let clip = device_rect(&p.clip);
            let index = instances.len() as u32;
            match &p.paint {
                Paint::Quad {
                    background,
                    gradient,
                    border_color,
                    border,
                    radii,
                } => {
                    let (uv, params) = match gradient {
                        Some(g) => (
                            rgba(g.to),
                            [KIND_GRADIENT, g.angle, g.from_percentage, g.to_percentage],
                        ),
                        None => ([0.; 4], [KIND_QUAD, 0., 0., 0.]),
                    };
                    instances.push(Instance {
                        rect,
                        clip,
                        uv,
                        color: rgba(*background),
                        border_color: rgba(*border_color),
                        border: [border.top.0, border.right.0, border.bottom.0, border.left.0]
                            .map(|v| v * scale),
                        radii: [
                            radii.top_left.0,
                            radii.top_right.0,
                            radii.bottom_right.0,
                            radii.bottom_left.0,
                        ]
                        .map(|v| v * scale),
                        params,
                    });
                    push_instance(ops, index);
                }
                Paint::Shadow { color, blur, radii } => {
                    instances.push(Instance {
                        rect,
                        clip,
                        color: rgba(*color),
                        radii: [
                            radii.top_left.0,
                            radii.top_right.0,
                            radii.bottom_right.0,
                            radii.bottom_left.0,
                        ]
                        .map(|v| v * scale),
                        params: [KIND_SHADOW, blur.0 * scale, 0., 0.],
                        ..Instance::default()
                    });
                    push_instance(ops, index);
                }
                Paint::Glyph { color, page, uv } => {
                    let Some(layer) = super::label::layer(*page) else {
                        self.glyphs_left_out += 1;
                        continue;
                    };
                    let snapped = [
                        rect[0].round(),
                        rect[1].round(),
                        rect[2].round(),
                        rect[3].round(),
                    ];
                    instances.push(Instance {
                        rect: snapped,
                        clip,
                        color: rgba(*color),
                        uv: *uv,
                        params: [KIND_GLYPH, 0., 0., layer as f32],
                        ..Instance::default()
                    });
                    push_instance(ops, index);
                }
                Paint::Image {
                    image,
                    frame,
                    radii,
                    grayscale,
                } => {
                    self.upload_image(image, *frame);
                    instances.push(Instance {
                        rect,
                        clip,
                        color: [1., 1., 1., 1.],
                        radii: [
                            radii.top_left.0,
                            radii.top_right.0,
                            radii.bottom_right.0,
                            radii.bottom_left.0,
                        ]
                        .map(|v| v * scale),
                        uv: [0., 0., 1., 1.],
                        params: [KIND_IMAGE, 0., f32::from(u8::from(*grayscale)), 0.],
                        ..Instance::default()
                    });
                    ops.push(Op::Picture(PictureKey::Image(image.id, *frame), index));
                }
                Paint::Surface { id, .. } => {
                    instances.push(Instance {
                        rect,
                        clip,
                        color: [1., 1., 1., 1.],
                        uv: [0., 0., 1., 1.],
                        params: [KIND_IMAGE, 0., 0., 0.],
                        ..Instance::default()
                    });
                    match surfaces_last {
                        true => late.push(Op::Surface(*id, index)),
                        false => ops.push(Op::Surface(*id, index)),
                    }
                }
                Paint::Clear => {
                    instances.push(Instance {
                        rect,
                        clip,
                        params: [KIND_QUAD, 0., 0., 0.],
                        ..Instance::default()
                    });
                    ops.push(Op::Clear(index));
                }
                Paint::Path { color, triangles } => {
                    let Some((device, whole)) = path_tile(rect, clip, size) else {
                        continue;
                    };
                    let corners = &triangles[..triangles.len() / 3 * 3];
                    let apart = path_atlas::planted() == path_atlas::Planted::TrianglesApart;
                    let each = if apart { 3 } else { corners.len().max(1) };
                    for corners in corners.chunks(each) {
                        let index = instances.len() as u32;
                        let start = vertices.len() as u32;
                        vertices.extend(corners.iter().map(|c| PathVertex {
                            at: [c.at.x.0 * scale, c.at.y.0 * scale],
                            inside: c.inside * scale,
                        }));
                        let drawn = start..vertices.len() as u32;
                        tiles.push(Tile::new(index as usize, drawn, device, whole));
                        instances.push(Instance {
                            rect: device.map(|v| v as f32),
                            clip,
                            color: rgba(*color),
                            params: [KIND_PATH, 0., 0., 0.],
                            ..Instance::default()
                        });
                        push_instance(ops, index);
                    }
                }
                Paint::Chrome(_) => {
                    ops.push(Op::Chrome(chrome.len()));
                    chrome.push(at);
                }
            }
        }
        ops.append(late);
        let place = |instance: usize, at: Option<[f32; 3]>| {
            let instance = &mut instances[instance];
            match at {
                Some([x, y, layer]) => {
                    instance.uv = [x, y, 0., 0.];
                    instance.params[3] = layer;
                }
                None => instance.color = [0.; 4],
            }
        };
        if self
            .paths
            .lay_out(&self.device, tiles, tile_draws, vertices, place)
        {
            self.globals = globals_group(
                &self.device,
                &self.globals_layout,
                &self.screen,
                [&self.glyph_view, self.paths.coverage()],
                &self.sampler,
            );
        }
        bytes.clear();
        bytes.extend(
            instances
                .iter()
                .flat_map(Instance::floats)
                .flat_map(f32::to_le_bytes),
        );
        let instance_buffer = self.instance_buffer.write(&self.device, &self.queue, bytes);
        let vertex_buffer = (!vertices.is_empty()).then(|| {
            bytes.clear();
            bytes.extend(
                vertices
                    .iter()
                    .flat_map(PathVertex::floats)
                    .flat_map(f32::to_le_bytes),
            );
            self.vertex_buffer.write(&self.device, &self.queue, bytes)
        });
        let mut encoder = self
            .device
            .create_command_encoder(&wgpu::CommandEncoderDescriptor::default());
        if let Some(buffer) = vertex_buffer.as_ref() {
            self.paths.encode(&mut encoder, tile_draws, buffer);
        }
        if chrome.is_empty() {
            let mut pass = Self::begin_pass(&mut encoder, target);
            for s in scissors.iter() {
                self.record_segment(&mut pass, ops, *s, true, &instance_buffer);
            }
        } else {
            let mut frame = super::chrome_render::Frame::new(target, size, scale);
            for s in scissors.iter() {
                let mut start = 0;
                let mut clear = true;
                for (at, op) in ops.iter().enumerate() {
                    let Op::Chrome(index) = op else {
                        continue;
                    };
                    if frame.drawing() {
                        self.encode_segment(
                            &mut encoder,
                            frame.target(),
                            &ops[start..at],
                            *s,
                            clear,
                            &instance_buffer,
                        );
                    }
                    clear = false;
                    self.chrome
                        .step(&mut encoder, &mut frame, &scene[chrome[*index]], *s);
                    start = at + 1;
                }
                if frame.drawing() {
                    self.encode_segment(
                        &mut encoder,
                        frame.target(),
                        &ops[start..],
                        *s,
                        clear,
                        &instance_buffer,
                    );
                }
                self.chrome.finish(&mut encoder, &mut frame, *s);
            }
        }
        self.encode_copy(&mut encoder);
        let report =
            (!sampled.is_empty() && gpu_surfaces::has_hook()).then(gpu_surfaces::next_frame);
        if let Some(frame) = report {
            gpu_surfaces::report(Event::Encoded {
                frame,
                surfaces: sampled.clone(),
            });
        }
        gpu_ledger::submit(
            &self.queue,
            Submission::Frame,
            encoder.finish(),
            move |gpu_ns| {
                if let Some(frame) = report {
                    gpu_surfaces::report(Event::Completed { frame, gpu_ns });
                }
            },
        );
        self.completions.wake();
        self.scratch = scratch;
    }

    pub fn copy_after_draw(&mut self, from: &wgpu::Texture, to: &wgpu::Texture) {
        self.copy_after = Some((from.clone(), to.clone()));
    }

    fn encode_copy(&mut self, encoder: &mut wgpu::CommandEncoder) {
        let Some((from, to)) = self.copy_after.take() else {
            return;
        };
        encoder.copy_texture_to_texture(
            from.as_image_copy(),
            to.as_image_copy(),
            wgpu::Extent3d {
                width: from.width().min(to.width()),
                height: from.height().min(to.height()),
                depth_or_array_layers: 1,
            },
        );
    }

    fn encode_segment(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        target: &wgpu::TextureView,
        ops: &[Op],
        s: [u32; 4],
        clear: bool,
        instance_buffer: &wgpu::Buffer,
    ) {
        if ops.is_empty() && !clear {
            return;
        }
        let mut pass = Self::begin_pass(encoder, target);
        self.record_segment(&mut pass, ops, s, clear, instance_buffer);
    }

    fn begin_pass<'e>(
        encoder: &'e mut wgpu::CommandEncoder,
        target: &wgpu::TextureView,
    ) -> wgpu::RenderPass<'e> {
        encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: None,
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: target,
                depth_slice: None,
                resolve_target: None,
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Load,
                    store: wgpu::StoreOp::Store,
                },
            })],
            depth_stencil_attachment: None,
            timestamp_writes: None,
            occlusion_query_set: None,
            multiview_mask: None,
        })
    }

    fn record_segment(
        &self,
        pass: &mut wgpu::RenderPass<'_>,
        ops: &[Op],
        s: [u32; 4],
        clear: bool,
        instance_buffer: &wgpu::Buffer,
    ) {
        pass.set_bind_group(0, &self.globals, &[]);
        pass.set_bind_group(1, &self.blank, &[]);
        pass.set_vertex_buffer(0, instance_buffer.slice(..));
        pass.set_scissor_rect(s[0], s[1], s[2], s[3]);
        if clear {
            pass.set_pipeline(&self.clears);
            pass.draw(0..4, 0..1);
        }
        pass.set_pipeline(&self.quads);
        for op in ops {
            match op {
                Op::Instances(range) => pass.draw(0..4, range.clone()),
                Op::Picture(key, index) => {
                    let group = match key {
                        PictureKey::Image(id, frame) => {
                            self.images.get(&(*id, *frame)).map(|(_, g, _)| g)
                        }
                    };
                    let Some(group) = group else {
                        continue;
                    };
                    pass.set_bind_group(1, group, &[]);
                    pass.draw(0..4, *index..*index + 1);
                    pass.set_bind_group(1, &self.blank, &[]);
                }
                Op::Surface(id, index) => {
                    let Some(group) = self.surfaces.get(id) else {
                        continue;
                    };
                    let divided = gpu_surfaces::planted() == Planted::DividesAlpha;
                    pass.set_pipeline(&self.surface_pipelines[usize::from(divided)]);
                    pass.set_bind_group(1, group, &[]);
                    pass.draw(0..4, *index..*index + 1);
                    pass.set_bind_group(1, &self.blank, &[]);
                    pass.set_pipeline(&self.quads);
                }
                Op::Clear(index) => {
                    pass.set_pipeline(&self.clears);
                    pass.draw(0..4, *index..*index + 1);
                    pass.set_pipeline(&self.quads);
                }
                Op::Chrome(_) => {}
            }
        }
    }
}

fn globals_group(
    device: &Wgpu,
    layout: &wgpu::BindGroupLayout,
    screen: &wgpu::Buffer,
    [glyphs, paths]: [&wgpu::TextureView; 2],
    sampler: &wgpu::Sampler,
) -> wgpu::BindGroup {
    device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some("deep-shell ui globals"),
        layout,
        entries: &[
            wgpu::BindGroupEntry {
                binding: 0,
                resource: screen.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 1,
                resource: wgpu::BindingResource::TextureView(glyphs),
            },
            wgpu::BindGroupEntry {
                binding: 2,
                resource: wgpu::BindingResource::Sampler(sampler),
            },
            wgpu::BindGroupEntry {
                binding: 3,
                resource: wgpu::BindingResource::TextureView(paths),
            },
        ],
    })
}

fn picture_group(
    device: &wgpu::Device,
    layout: &wgpu::BindGroupLayout,
    view: &wgpu::TextureView,
) -> wgpu::BindGroup {
    device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some("deep-shell ui picture"),
        layout,
        entries: &[wgpu::BindGroupEntry {
            binding: 0,
            resource: wgpu::BindingResource::TextureView(view),
        }],
    })
}

pub struct Offscreen {
    pub renderer: Renderer,
    texture: wgpu::Texture,
    size: [u32; 2],
}

impl Offscreen {
    pub fn on(device: &Wgpu, queue: &wgpu::Queue, size: [u32; 2]) -> Offscreen {
        let format = wgpu::TextureFormat::Rgba8Unorm;
        Offscreen {
            renderer: Renderer::new(device, queue, format),
            texture: offscreen_texture(device, size, format),
            size,
        }
    }

    pub fn new(size: [u32; 2]) -> Result<Offscreen, String> {
        let instance = wgpu::Instance::new(wgpu::InstanceDescriptor::new_without_display_handle());
        let adapter =
            futures::executor::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
                force_fallback_adapter: false,
                ..Default::default()
            }))
            .map_err(|e| format!("no adapter: {e}"))?;
        let (device, queue) =
            futures::executor::block_on(adapter.request_device(&wgpu::DeviceDescriptor {
                label: Some("deep-shell offscreen"),
                ..Default::default()
            }))
            .map_err(|e| format!("no device: {e}"))?;
        Ok(Offscreen::on(
            &Wgpu::new(device, Arc::default()),
            &queue,
            size,
        ))
    }

    pub fn size(&self) -> [u32; 2] {
        self.size
    }

    pub fn resize(&mut self, size: [u32; 2]) {
        if size != self.size {
            self.size = size;
            self.texture = offscreen_texture(
                self.renderer.device(),
                size,
                wgpu::TextureFormat::Rgba8Unorm,
            );
        }
    }

    pub fn render(&mut self, scene: &[Primitive], scale: f32, atlas: &Atlas, clear: Hsla) {
        self.renderer.upload_atlas(atlas);
        let view = self.texture.counted_view(&Default::default());
        self.renderer
            .draw(&view, self.size, scale, scene, None, clear);
    }

    pub fn render_damage(
        &mut self,
        scene: &[Primitive],
        damage: &[Bounds<Pixels>],
        scale: f32,
        atlas: &Atlas,
        clear: Hsla,
    ) {
        self.renderer.upload_atlas(atlas);
        let view = self.texture.counted_view(&Default::default());
        self.renderer
            .draw(&view, self.size, scale, scene, Some(damage), clear);
    }

    pub fn read(&self) -> Vec<u8> {
        let [w, h] = self.size;
        let row = (w * 4).div_ceil(256) * 256;
        let device = self.renderer.device();
        let buffer = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("deep-shell offscreen read"),
            size: u64::from(row * h),
            usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
            mapped_at_creation: false,
        });
        let mut encoder = device.create_command_encoder(&Default::default());
        encoder.copy_texture_to_buffer(
            wgpu::TexelCopyTextureInfo {
                texture: &self.texture,
                mip_level: 0,
                origin: wgpu::Origin3d::ZERO,
                aspect: wgpu::TextureAspect::All,
            },
            wgpu::TexelCopyBufferInfo {
                buffer: &buffer,
                layout: wgpu::TexelCopyBufferLayout {
                    offset: 0,
                    bytes_per_row: Some(row),
                    rows_per_image: Some(h),
                },
            },
            wgpu::Extent3d {
                width: w,
                height: h,
                depth_or_array_layers: 1,
            },
        );
        self.renderer
            .commit(Submission::OffscreenRead, encoder.finish());
        deep_gpu::readback::submit_to_host(device, self.renderer.queue());
        let slice = buffer.slice(..);
        slice.map_async(wgpu::MapMode::Read, |_| {});
        let _ = deep_gpu::wait::poll(device, "deep-shell surface read-back");
        let Ok(data) = slice.get_mapped_range() else {
            return Vec::new();
        };
        let mut out = Vec::with_capacity((w * h * 4) as usize);
        for y in 0..h {
            let start = (y * row) as usize;
            out.extend_from_slice(&data[start..start + (w * 4) as usize]);
        }
        out
    }
}

fn offscreen_texture(device: &Wgpu, size: [u32; 2], format: wgpu::TextureFormat) -> wgpu::Texture {
    device.create_texture(&wgpu::TextureDescriptor {
        label: Some("deep-shell offscreen"),
        size: wgpu::Extent3d {
            width: size[0].max(1),
            height: size[1].max(1),
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format,
        usage: wgpu::TextureUsages::RENDER_ATTACHMENT
            | wgpu::TextureUsages::COPY_SRC
            | wgpu::TextureUsages::TEXTURE_BINDING,
        view_formats: &[],
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::bands::Band;
    use crate::ui::{bounds, point, px, rgb, size};

    #[test]
    fn a_repainted_row_draws_only_what_touches_it() {
        let row = |k: u8| {
            let at = bounds(
                point(px(0.), px(f32::from(k) * 20.)),
                size(px(100.), px(18.)),
            );
            Primitive {
                band: Band::Canvas,
                bounds: at,
                clip: at,
                paint: Paint::Quad {
                    background: rgb(0x2050D0).into(),
                    gradient: None,
                    border_color: rgb(0x000000).into(),
                    border: Default::default(),
                    radii: Default::default(),
                },
                private: false,
            }
        };
        let scene: Vec<Primitive> = (0..200).map(row).collect();
        let mut gpu = Offscreen::new([100, 4000]).expect("a GPU adapter");
        let white = rgb(0xFFFFFF).into();
        gpu.render_damage(&scene, &[scene[100].bounds], 1., &Atlas::new(), white);
        let drawn = gpu.renderer.scratch.instances.len();
        assert_eq!(drawn, 2, "the ground and the row, of 200 rows");
    }
}
