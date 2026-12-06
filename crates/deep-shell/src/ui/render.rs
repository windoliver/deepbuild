use std::collections::HashMap;
use std::ops::Range;
use std::sync::{Arc, Weak};

use deep_text::{Atlas, PAGE};
use wgpu::util::DeviceExt;

use super::color::{Hsla, Rgba};
use super::geometry::{Bounds, Pixels};
use super::scene::{paint_order, Paint, Primitive, RenderImage};

pub const ATLAS_PAGES: u32 = 4;

const KIND_QUAD: f32 = 0.;
const KIND_SHADOW: f32 = 1.;
const KIND_GLYPH: f32 = 2.;
const KIND_IMAGE: f32 = 3.;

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

#[derive(Clone, Copy)]
struct PathVertex {
    at: [f32; 2],
    color: [f32; 4],
    clip: [f32; 4],
}

enum Op {
    Instances(Range<u32>),
    Picture(PictureKey, u32),
    Path(Range<u32>),
}

#[derive(Clone, Copy, PartialEq, Eq, Hash)]
enum PictureKey {
    Image(u64),
    Surface(u64),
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

impl PathVertex {
    fn floats(&self) -> impl Iterator<Item = f32> + '_ {
        self.at.into_iter().chain(self.color).chain(self.clip)
    }
}

fn le_bytes(values: impl IntoIterator<Item = f32>) -> Vec<u8> {
    values.into_iter().flat_map(f32::to_le_bytes).collect()
}

fn rgba(c: Hsla) -> [f32; 4] {
    let c = Rgba::from(c);
    [c.r, c.g, c.b, c.a]
}

pub struct Renderer {
    device: wgpu::Device,
    queue: wgpu::Queue,
    quads: wgpu::RenderPipeline,
    clears: wgpu::RenderPipeline,
    paths: wgpu::RenderPipeline,
    picture_layout: wgpu::BindGroupLayout,
    globals: wgpu::BindGroup,
    screen: wgpu::Buffer,
    atlas: wgpu::Texture,
    atlas_seen: Vec<(u32, u64)>,
    sampler: wgpu::Sampler,
    blank: wgpu::BindGroup,
    images: HashMap<u64, (Weak<RenderImage>, wgpu::BindGroup)>,
    surfaces: HashMap<u64, wgpu::BindGroup>,
    pub glyphs_left_out: u64,
}

impl Renderer {
    pub fn new(
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        format: wgpu::TextureFormat,
    ) -> Renderer {
        let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("deep-shell ui"),
            source: wgpu::ShaderSource::Wgsl(include_str!("ui.wgsl").into()),
        });
        let atlas = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("deep-shell ui glyphs"),
            size: wgpu::Extent3d {
                width: PAGE,
                height: PAGE,
                depth_or_array_layers: ATLAS_PAGES,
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
            ],
        });
        let picture_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("deep-shell ui picture"),
            entries: &[entry(0, texture(wgpu::TextureViewDimension::D2))],
        });
        let atlas_view = atlas.create_view(&wgpu::TextureViewDescriptor {
            dimension: Some(wgpu::TextureViewDimension::D2Array),
            ..Default::default()
        });
        let globals = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("deep-shell ui globals"),
            layout: &globals_layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: screen.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: wgpu::BindingResource::TextureView(&atlas_view),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: wgpu::BindingResource::Sampler(&sampler),
                },
            ],
        });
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
        let quad_pipeline = |blend: Option<wgpu::BlendState>, label| {
            device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some(label),
                layout: Some(&layout),
                vertex: wgpu::VertexState {
                    module: &module,
                    entry_point: Some("vs"),
                    compilation_options: Default::default(),
                    buffers: &[Some(wgpu::VertexBufferLayout {
                        array_stride: std::mem::size_of::<Instance>() as u64,
                        step_mode: wgpu::VertexStepMode::Instance,
                        attributes: &attributes,
                    })],
                },
                fragment: Some(wgpu::FragmentState {
                    module: &module,
                    entry_point: Some("fs"),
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
        let quads = quad_pipeline(blend, "deep-shell ui quads");
        let clears = quad_pipeline(None, "deep-shell ui clears");
        let path_attributes =
            wgpu::vertex_attr_array![0 => Float32x2, 1 => Float32x4, 2 => Float32x4];
        let paths = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("deep-shell ui paths"),
            layout: Some(&layout),
            vertex: wgpu::VertexState {
                module: &module,
                entry_point: Some("path_vs"),
                compilation_options: Default::default(),
                buffers: &[Some(wgpu::VertexBufferLayout {
                    array_stride: std::mem::size_of::<PathVertex>() as u64,
                    step_mode: wgpu::VertexStepMode::Vertex,
                    attributes: &path_attributes,
                })],
            },
            fragment: Some(wgpu::FragmentState {
                module: &module,
                entry_point: Some("path_fs"),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::ColorTargetState {
                    format,
                    blend,
                    write_mask: wgpu::ColorWrites::ALL,
                })],
            }),
            primitive: wgpu::PrimitiveState::default(),
            depth_stencil: None,
            multisample: wgpu::MultisampleState::default(),
            multiview_mask: None,
            cache: None,
        });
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
            &blank_texture.create_view(&Default::default()),
        );
        Renderer {
            device: device.clone(),
            queue: queue.clone(),
            quads,
            clears,
            paths,
            picture_layout,
            globals,
            screen,
            atlas,
            atlas_seen: Vec::new(),
            sampler,
            blank,
            images: HashMap::new(),
            surfaces: HashMap::new(),
            glyphs_left_out: 0,
        }
    }

    pub fn device(&self) -> &wgpu::Device {
        &self.device
    }

    pub fn queue(&self) -> &wgpu::Queue {
        &self.queue
    }

    pub fn sampler(&self) -> &wgpu::Sampler {
        &self.sampler
    }

    pub fn set_surface(&mut self, id: u64, view: &wgpu::TextureView) {
        let group = picture_group(&self.device, &self.picture_layout, view);
        self.surfaces.insert(id, group);
    }

    pub fn remove_surface(&mut self, id: u64) {
        self.surfaces.remove(&id);
    }

    fn upload_image(&mut self, image: &Arc<RenderImage>) {
        if self.images.contains_key(&image.id) {
            return;
        }
        let Some(bgra) = image.as_bytes(0) else {
            return;
        };
        let size = image.size(0);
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
            &texture.create_view(&Default::default()),
        );
        self.images.insert(image.id, (Arc::downgrade(image), group));
    }

    pub fn upload_atlas(&mut self, atlas: &Atlas) {
        for (index, page) in atlas.pages().iter().enumerate().take(ATLAS_PAGES as usize) {
            let layer = index as u32;
            let seen = self.atlas_seen.get(index).copied();
            let write = |rect: deep_text::Rect| {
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
                    page.bytes(),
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
            };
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
        self.images.retain(|_, (image, _)| image.strong_count() > 0);
        let device_rect = |b: &Bounds<Pixels>| {
            [
                b.origin.x.0 * scale,
                b.origin.y.0 * scale,
                b.size.width.0 * scale,
                b.size.height.0 * scale,
            ]
        };
        let scissors: Vec<[u32; 4]> = match damage {
            None => vec![[0, 0, size[0], size[1]]],
            Some(rects) => rects
                .iter()
                .filter_map(|r| {
                    let d = device_rect(r);
                    let x0 = d[0].floor().max(0.) as u32;
                    let y0 = d[1].floor().max(0.) as u32;
                    let x1 = ((d[0] + d[2]).ceil() as u32).min(size[0]);
                    let y1 = ((d[1] + d[3]).ceil() as u32).min(size[1]);
                    (x1 > x0 && y1 > y0).then_some([x0, y0, x1 - x0, y1 - y0])
                })
                .collect(),
        };
        if scissors.is_empty() {
            return;
        }
        self.queue.write_buffer(
            &self.screen,
            0,
            &le_bytes([size[0] as f32, size[1] as f32, scale, 0.]),
        );
        let mut instances = vec![Instance {
            rect: [0., 0., size[0] as f32, size[1] as f32],
            clip: [0., 0., size[0] as f32, size[1] as f32],
            color: rgba(clear),
            params: [KIND_QUAD, 0., 0., 0.],
            ..Instance::default()
        }];
        let mut vertices: Vec<PathVertex> = Vec::new();
        let mut ops: Vec<Op> = Vec::new();
        let push_instance = |ops: &mut Vec<Op>, index: u32| match ops.last_mut() {
            Some(Op::Instances(r)) if r.end == index => r.end += 1,
            _ => ops.push(Op::Instances(index..index + 1)),
        };
        for p in paint_order(scene) {
            let rect = device_rect(&p.bounds);
            let clip = device_rect(&p.clip);
            let index = instances.len() as u32;
            match &p.paint {
                Paint::Quad {
                    background,
                    border_color,
                    border,
                    radii,
                } => {
                    instances.push(Instance {
                        rect,
                        clip,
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
                        params: [KIND_QUAD, 0., 0., 0.],
                        ..Instance::default()
                    });
                    push_instance(&mut ops, index);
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
                    push_instance(&mut ops, index);
                }
                Paint::Glyph { color, page, uv } => {
                    if *page >= ATLAS_PAGES {
                        self.glyphs_left_out += 1;
                        continue;
                    }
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
                        params: [KIND_GLYPH, 0., 0., *page as f32],
                        ..Instance::default()
                    });
                    push_instance(&mut ops, index);
                }
                Paint::Image {
                    image,
                    radii,
                    grayscale,
                } => {
                    self.upload_image(image);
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
                    ops.push(Op::Picture(PictureKey::Image(image.id), index));
                }
                Paint::Surface { id } => {
                    instances.push(Instance {
                        rect,
                        clip,
                        color: [1., 1., 1., 1.],
                        uv: [0., 0., 1., 1.],
                        params: [KIND_IMAGE, 0., 0., 0.],
                        ..Instance::default()
                    });
                    ops.push(Op::Picture(PictureKey::Surface(*id), index));
                }
                Paint::Path { color, triangles } => {
                    let start = vertices.len() as u32;
                    let color = rgba(*color);
                    vertices.extend(triangles.iter().map(|p| PathVertex {
                        at: [p.x.0 * scale, p.y.0 * scale],
                        color,
                        clip,
                    }));
                    let end = vertices.len() as u32 - (vertices.len() as u32 - start) % 3;
                    ops.push(Op::Path(start..end));
                }
            }
        }
        let instance_buffer = self
            .device
            .create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some("deep-shell ui instances"),
                contents: &le_bytes(instances.iter().flat_map(Instance::floats)),
                usage: wgpu::BufferUsages::VERTEX,
            });
        let vertex_buffer = (!vertices.is_empty()).then(|| {
            self.device
                .create_buffer_init(&wgpu::util::BufferInitDescriptor {
                    label: Some("deep-shell ui paths"),
                    contents: &le_bytes(vertices.iter().flat_map(PathVertex::floats)),
                    usage: wgpu::BufferUsages::VERTEX,
                })
        });
        let mut encoder = self
            .device
            .create_command_encoder(&wgpu::CommandEncoderDescriptor {
                label: Some("deep-shell ui"),
            });
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("deep-shell ui"),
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
            });
            pass.set_bind_group(0, &self.globals, &[]);
            pass.set_bind_group(1, &self.blank, &[]);
            pass.set_vertex_buffer(0, instance_buffer.slice(..));
            for s in &scissors {
                pass.set_scissor_rect(s[0], s[1], s[2], s[3]);
                pass.set_pipeline(&self.clears);
                pass.set_vertex_buffer(0, instance_buffer.slice(..));
                pass.draw(0..4, 0..1);
                pass.set_pipeline(&self.quads);
                let mut on_paths = false;
                for op in &ops {
                    match op {
                        Op::Instances(range) => {
                            if on_paths {
                                pass.set_pipeline(&self.quads);
                                pass.set_vertex_buffer(0, instance_buffer.slice(..));
                                on_paths = false;
                            }
                            pass.draw(0..4, range.clone());
                        }
                        Op::Picture(key, index) => {
                            let group = match key {
                                PictureKey::Image(id) => self.images.get(id).map(|(_, g)| g),
                                PictureKey::Surface(id) => self.surfaces.get(id),
                            };
                            let Some(group) = group else {
                                continue;
                            };
                            if on_paths {
                                pass.set_pipeline(&self.quads);
                                pass.set_vertex_buffer(0, instance_buffer.slice(..));
                                on_paths = false;
                            }
                            pass.set_bind_group(1, group, &[]);
                            pass.draw(0..4, *index..*index + 1);
                            pass.set_bind_group(1, &self.blank, &[]);
                        }
                        Op::Path(range) => {
                            let Some(buffer) = &vertex_buffer else {
                                continue;
                            };
                            if !on_paths {
                                pass.set_pipeline(&self.paths);
                                pass.set_vertex_buffer(0, buffer.slice(..));
                                on_paths = true;
                            }
                            pass.draw(range.clone(), 0..1);
                        }
                    }
                }
                if on_paths {
                    pass.set_pipeline(&self.quads);
                    pass.set_vertex_buffer(0, instance_buffer.slice(..));
                }
            }
        }
        self.queue.submit([encoder.finish()]);
    }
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
    pub fn new(size: [u32; 2]) -> Result<Offscreen, String> {
        let instance = wgpu::Instance::new(wgpu::InstanceDescriptor::new_without_display_handle());
        let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
            force_fallback_adapter: false,
            ..Default::default()
        }))
        .map_err(|e| format!("no adapter: {e}"))?;
        let (device, queue) = pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor {
            label: Some("deep-shell offscreen"),
            ..Default::default()
        }))
        .map_err(|e| format!("no device: {e}"))?;
        let format = wgpu::TextureFormat::Rgba8Unorm;
        let renderer = Renderer::new(&device, &queue, format);
        let texture = offscreen_texture(&device, size, format);
        Ok(Offscreen {
            renderer,
            texture,
            size,
        })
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
        let view = self.texture.create_view(&Default::default());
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
        let view = self.texture.create_view(&Default::default());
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
        self.renderer.queue().submit([encoder.finish()]);
        let slice = buffer.slice(..);
        slice.map_async(wgpu::MapMode::Read, |_| {});
        let _ = device.poll(wgpu::PollType::wait_indefinitely());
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

fn offscreen_texture(
    device: &wgpu::Device,
    size: [u32; 2],
    format: wgpu::TextureFormat,
) -> wgpu::Texture {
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
