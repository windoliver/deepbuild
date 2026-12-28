use std::ops::Range;
use std::sync::atomic::{AtomicU8, Ordering};

use deep_gpu::counted::{CountedView as _, Wgpu};

use super::held::{Held, Holder};

const SAMPLES: u32 = 4;
const FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::R8Unorm;
const SIDE: u32 = 1024;
const BYTES: u64 = 512_000_000;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Planted {
    None = 0,
    OneSample = 1,
    TrianglesApart = 2,
}

static PLANTED: AtomicU8 = AtomicU8::new(Planted::None as u8);

pub fn plant(planted: Planted) {
    PLANTED.store(planted as u8, Ordering::SeqCst);
}

pub(super) fn planted() -> Planted {
    match PLANTED.load(Ordering::SeqCst) {
        1 => Planted::OneSample,
        2 => Planted::TrianglesApart,
        _ => Planted::None,
    }
}

#[derive(Clone, Copy)]
pub(super) struct PathVertex {
    pub(super) at: [f32; 2],
    pub(super) inside: f32,
}

impl PathVertex {
    pub(super) fn floats(&self) -> impl Iterator<Item = f32> + '_ {
        self.at.into_iter().chain([self.inside])
    }
}

pub(super) struct Tile {
    instance: usize,
    vertices: Range<u32>,
    device: [u32; 4],
    whole: bool,
    at: [u32; 2],
    layer: u32,
}

impl Tile {
    pub(super) fn new(
        instance: usize,
        vertices: Range<u32>,
        device: [u32; 4],
        whole: bool,
    ) -> Tile {
        Tile {
            instance,
            vertices,
            device,
            whole,
            at: [0, 0],
            layer: 0,
        }
    }
}

pub(super) struct TileDraw {
    layer: u32,
    vertices: Range<u32>,
    scissor: Option<[u32; 4]>,
}

struct Atlas {
    side: [u32; 2],
    coverage: wgpu::TextureView,
    layers: Vec<wgpu::TextureView>,
    samples: wgpu::TextureView,
    _held: Held,
}

pub(super) struct Paths {
    pipeline: wgpu::RenderPipeline,
    samples: u32,
    atlas: Atlas,
}

pub(super) fn path_tile(
    rect: [f32; 4],
    clip: [f32; 4],
    size: [u32; 2],
) -> Option<([u32; 4], bool)> {
    let drawn = [
        rect[0].floor() - 1.,
        rect[1].floor() - 1.,
        (rect[0] + rect[2]).ceil() + 1.,
        (rect[1] + rect[3]).ceil() + 1.,
    ];
    let seen = [
        clip[0].floor().max(0.),
        clip[1].floor().max(0.),
        (clip[0] + clip[2]).ceil().min(size[0] as f32),
        (clip[1] + clip[3]).ceil().min(size[1] as f32),
    ];
    let x0 = drawn[0].max(seen[0]);
    let y0 = drawn[1].max(seen[1]);
    let x1 = drawn[2].min(seen[2]);
    let y1 = drawn[3].min(seen[3]);
    let whole = [x0, y0, x1, y1] == drawn;
    let device = [x0 as u32, y0 as u32, (x1 - x0) as u32, (y1 - y0) as u32];
    (x1 > x0 && y1 > y0).then_some((device, whole))
}

pub(super) fn overlaps(a: [u32; 4], b: [u32; 4]) -> bool {
    a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]
}

fn pack_tiles(tiles: &mut [Tile], side: [u32; 2]) -> u32 {
    let (mut x, mut y, mut row, mut layer) = (0, 0, 0, 0);
    for tile in tiles.iter_mut() {
        let [w, h] = [tile.device[2], tile.device[3]];
        if x + w > side[0] {
            (x, y, row) = (0, y + row, 0);
        }
        if y + h > side[1] {
            (x, y, row, layer) = (0, 0, 0, layer + 1);
        }
        tile.at = [x, y];
        tile.layer = layer;
        x += w;
        row = row.max(h);
    }
    if tiles.is_empty() {
        0
    } else {
        layer + 1
    }
}

impl Atlas {
    fn new(device: &Wgpu, side: [u32; 2], layers: u32, samples: u32) -> Atlas {
        let texture = |label, layers, sample_count, usage| {
            device.create_texture(&wgpu::TextureDescriptor {
                label: Some(label),
                size: wgpu::Extent3d {
                    width: side[0],
                    height: side[1],
                    depth_or_array_layers: layers,
                },
                mip_level_count: 1,
                sample_count,
                dimension: wgpu::TextureDimension::D2,
                format: FORMAT,
                usage,
                view_formats: &[],
            })
        };
        let coverage = texture(
            "deep-shell ui path coverage",
            layers,
            1,
            wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING,
        );
        let sampled = texture(
            "deep-shell ui path samples",
            1,
            samples,
            wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TRANSIENT_ATTACHMENT,
        );
        let layer_view = |layer| {
            coverage.counted_view(&wgpu::TextureViewDescriptor {
                dimension: Some(wgpu::TextureViewDimension::D2),
                base_array_layer: layer,
                array_layer_count: Some(1),
                ..Default::default()
            })
        };
        Atlas {
            side,
            coverage: coverage.counted_view(&wgpu::TextureViewDescriptor {
                dimension: Some(wgpu::TextureViewDimension::D2Array),
                ..Default::default()
            }),
            layers: (0..layers).map(layer_view).collect(),
            samples: sampled.counted_view(&Default::default()),
            _held: Held::texture(Holder::Paths, side, layers, FORMAT),
        }
    }
}

impl Paths {
    pub(super) fn new(device: &Wgpu, module: &wgpu::ShaderModule) -> Paths {
        let samples = match planted() {
            Planted::OneSample => 1,
            _ => SAMPLES,
        };
        let attributes = wgpu::vertex_attr_array![0 => Float32x2, 1 => Float32];
        let most = wgpu::BlendComponent {
            src_factor: wgpu::BlendFactor::One,
            dst_factor: wgpu::BlendFactor::One,
            operation: wgpu::BlendOperation::Max,
        };
        let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("deep-shell ui paths"),
            layout: Some(
                &device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                    label: Some("deep-shell ui paths"),
                    bind_group_layouts: &[],
                    immediate_size: 0,
                }),
            ),
            vertex: wgpu::VertexState {
                module,
                entry_point: Some("path_vs"),
                compilation_options: Default::default(),
                buffers: &[Some(wgpu::VertexBufferLayout {
                    array_stride: std::mem::size_of::<PathVertex>() as u64,
                    step_mode: wgpu::VertexStepMode::Vertex,
                    attributes: &attributes,
                })],
            },
            fragment: Some(wgpu::FragmentState {
                module,
                entry_point: Some("path_fs"),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::ColorTargetState {
                    format: FORMAT,
                    blend: Some(wgpu::BlendState {
                        color: most,
                        alpha: most,
                    }),
                    write_mask: wgpu::ColorWrites::ALL,
                })],
            }),
            primitive: wgpu::PrimitiveState::default(),
            depth_stencil: None,
            multisample: wgpu::MultisampleState {
                count: samples,
                ..Default::default()
            },
            multiview_mask: None,
            cache: None,
        });
        Paths {
            pipeline,
            samples,
            atlas: Atlas::new(device, [1, 1], 1, samples),
        }
    }

    pub(super) fn coverage(&self) -> &wgpu::TextureView {
        &self.atlas.coverage
    }

    pub(super) fn lay_out(
        &mut self,
        device: &Wgpu,
        tiles: &mut [Tile],
        draws: &mut Vec<TileDraw>,
        vertices: &mut [PathVertex],
        mut place: impl FnMut(usize, Option<[f32; 3]>),
    ) -> bool {
        if tiles.is_empty() {
            return false;
        }
        let limits = device.limits();
        let need = |k: usize| {
            let most = tiles.iter().map(|t| t.device[k]).max().unwrap_or(1);
            self.atlas.side[k - 2]
                .max(most.max(SIDE).next_multiple_of(256))
                .min(limits.max_texture_dimension_2d)
        };
        let side = [need(2), need(3)];
        let most = (BYTES / (u64::from(side[0]) * u64::from(side[1]))).max(1) as u32;
        let layers = pack_tiles(tiles, side)
            .min(limits.max_texture_array_layers)
            .min(most);
        let rebuilt = side != self.atlas.side || layers > self.atlas.layers.len() as u32;
        if rebuilt {
            self.atlas = Atlas::new(device, side, layers, self.samples);
        }
        let to_clip = |p: f32, side: u32| p / side as f32 * 2. - 1.;
        for tile in tiles.iter() {
            if tile.layer >= layers {
                place(tile.instance, None);
                continue;
            }
            place(
                tile.instance,
                Some([tile.at[0] as f32, tile.at[1] as f32, tile.layer as f32]),
            );
            let shift = [0, 1].map(|k| tile.at[k] as f32 - tile.device[k] as f32);
            for v in &mut vertices[tile.vertices.start as usize..tile.vertices.end as usize] {
                v.at = [
                    to_clip(v.at[0] + shift[0], side[0]),
                    -to_clip(v.at[1] + shift[1], side[1]),
                ];
            }
            let scissor =
                (!tile.whole).then_some([tile.at[0], tile.at[1], tile.device[2], tile.device[3]]);
            match draws.last_mut() {
                Some(d)
                    if d.layer == tile.layer
                        && d.scissor.is_none()
                        && scissor.is_none()
                        && d.vertices.end == tile.vertices.start =>
                {
                    d.vertices.end = tile.vertices.end;
                }
                _ => draws.push(TileDraw {
                    layer: tile.layer,
                    vertices: tile.vertices.clone(),
                    scissor,
                }),
            }
        }
        rebuilt
    }

    pub(super) fn encode(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        draws: &[TileDraw],
        vertices: &wgpu::Buffer,
    ) {
        let side = self.atlas.side;
        let mut rest = draws;
        while let Some(first) = rest.first() {
            let count = rest.iter().take_while(|d| d.layer == first.layer).count();
            let (these, after) = rest.split_at(count);
            rest = after;
            let layer = &self.atlas.layers[first.layer as usize];
            let (view, resolve_target, store) = match self.samples {
                1 => (layer, None, wgpu::StoreOp::Store),
                _ => (&self.atlas.samples, Some(layer), wgpu::StoreOp::Discard),
            };
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("deep-shell ui paths"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view,
                    depth_slice: None,
                    resolve_target,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                        store,
                    },
                })],
                depth_stencil_attachment: None,
                timestamp_writes: None,
                occlusion_query_set: None,
                multiview_mask: None,
            });
            pass.set_pipeline(&self.pipeline);
            pass.set_vertex_buffer(0, vertices.slice(..));
            for d in these {
                let [x, y, w, h] = d.scissor.unwrap_or([0, 0, side[0], side[1]]);
                pass.set_scissor_rect(x, y, w, h);
                pass.draw(d.vertices.clone(), 0..1);
            }
        }
    }
}
