// Copyright 2026 the Vello Authors
// SPDX-License-Identifier: Apache-2.0 OR MIT

use deep_gpu::counted::CountedView as _;
use std::ops::{Range, RangeInclusive};
use std::sync::Arc;

use glifo::{AtlasCacher, AtlasPaint, AtlasSlot, Glyph, GlyphPrepCache, GlyphRenderError};
use vello_common::clip::{ClipRef, ClipShape};
use vello_common::encode::{
    invert_paint_transform, EncodeExt, EncodedKind, EncodedPaint, RadialKind,
};
use vello_common::fearless_simd::{Fallback, Level};
use vello_common::geometry::RectU16;
use vello_common::kurbo::{Affine, BezPath, Rect, Stroke};
use vello_common::mask::Mask;
use vello_common::paint::{Image, ImageSource, Paint, PaintType, Tint, TintMode};
use vello_common::peniko::color::palette::css::BLACK;
use vello_common::peniko::color::{AlphaColor, Srgb};
use vello_common::peniko::{BlendMode, Extend, Fill, ImageQuality};
use vello_common::pixmap::Pixmap;
use vello_common::strip::{visit_strip_fill_segments, StripAlphaFillSegment, StripFillSegment};
use vello_common::strip_generator::{GenerationMode, StripStorage};
use vello_common::util::into_fast_path_rect;
use vello_common::viewport::ViewportState;

const FULL: u32 = u32::MAX;
const RECT: u32 = 1 << 31;

#[derive(Clone, Copy, PartialEq, Debug)]
pub(crate) enum Source {
    None,
    Pixmap(u32),
    External(u64),
}

pub(crate) enum Op {
    Draw(Source, Range<u32>),
    Push,
    Pop(Option<u32>, Range<u32>),
    Part { holds: [u32; 4], paints: [u32; 4] },
}

#[derive(Clone)]
pub(crate) struct State {
    pub(crate) transform: Affine,
    pub(crate) paint_transform: Affine,
    paint: PaintType,
    tint: Option<Tint>,
    fill: Fill,
    stroke: Stroke,
}

impl Default for State {
    fn default() -> Self {
        State {
            transform: Affine::IDENTITY,
            paint_transform: Affine::IDENTITY,
            paint: PaintType::Solid(BLACK),
            tint: None,
            fill: Fill::NonZero,
            stroke: Stroke::default(),
        }
    }
}

struct Layer {
    clip: Option<Range<usize>>,
    blend: BlendMode,
    opacity: f32,
    mask: Option<u32>,
}

pub(crate) struct Recorder {
    width: u16,
    height: u16,
    viewport: ViewportState,
    storage: StripStorage,
    encoded: Vec<EncodedPaint>,
    pub(crate) instances: Vec<[u32; 4]>,
    pub(crate) rects: Vec<[f32; 4]>,
    solid: Option<([f32; 4], u32)>,
    pub(crate) paints: Vec<[u32; 20]>,
    pub(crate) luts: Vec<[f32; 4]>,
    pub(crate) ops: Vec<Op>,
    pub(crate) masks: Vec<u8>,
    pub(crate) pixmaps: Vec<Arc<Pixmap>>,
    layers: Vec<Layer>,
    pub(crate) state: State,
    threshold: Option<u8>,
    temp: BezPath,
}

impl Recorder {
    pub(crate) fn new() -> Self {
        Recorder {
            width: 1,
            height: 1,
            viewport: ViewportState::new(1, 1, Level::fallback()),
            storage: StripStorage::new(GenerationMode::Append),
            encoded: Vec::new(),
            instances: Vec::new(),
            rects: Vec::new(),
            solid: None,
            paints: Vec::new(),
            luts: Vec::new(),
            ops: Vec::new(),
            masks: Vec::new(),
            pixmaps: Vec::new(),
            layers: Vec::new(),
            state: State::default(),
            threshold: None,
            temp: BezPath::new(),
        }
    }

    pub(crate) fn reset(&mut self, width: u16, height: u16) {
        if (width, height) != (self.width, self.height) {
            self.viewport = ViewportState::new(width, height, Level::fallback());
        } else {
            self.viewport.reset(width, height);
        }
        self.width = width;
        self.height = height;
        self.storage.clear();
        self.encoded.clear();
        self.instances.clear();
        self.rects.clear();
        self.solid = None;
        self.paints.clear();
        self.luts.clear();
        self.ops.clear();
        self.masks.clear();
        self.pixmaps.clear();
        self.layers.clear();
        self.state = State::default();
        self.threshold = None;
    }

    pub(crate) fn width(&self) -> u16 {
        self.width
    }

    pub(crate) fn height(&self) -> u16 {
        self.height
    }

    pub(crate) fn open_layers(&self) -> usize {
        self.layers.len()
    }

    pub(crate) fn set_transform(&mut self, transform: Affine) {
        self.state.transform = transform;
    }

    pub(crate) fn transform(&self) -> Affine {
        self.state.transform
    }

    pub(crate) fn set_paint(&mut self, paint: PaintType) {
        self.state.paint = paint;
    }

    pub(crate) fn set_paint_transform(&mut self, transform: Affine) {
        self.state.paint_transform = transform;
    }

    pub(crate) fn set_fill_rule(&mut self, fill: Fill) {
        self.state.fill = fill;
    }

    pub(crate) fn set_stroke(&mut self, stroke: Stroke) {
        self.state.stroke = stroke;
    }

    pub(crate) fn set_aliasing_threshold(&mut self, threshold: Option<u8>) {
        self.threshold = threshold;
    }

    fn tiles(&self) -> RectU16 {
        RectU16 {
            x0: 0,
            y0: 0,
            x1: self.width.div_ceil(4),
            y1: self.height.div_ceil(4),
        }
    }

    fn paint_has_area(&self) -> bool {
        matches!(self.state.paint, PaintType::Solid(_))
            || invert_paint_transform(self.state.transform * self.state.paint_transform).is_some()
    }

    fn encode(&mut self) -> Option<(u32, Source)> {
        if let (PaintType::Solid(c), Some((k, i))) = (&self.state.paint, self.solid) {
            if k == c.components {
                return Some((i, Source::None));
            }
        }
        if !self.paint_has_area() {
            return None;
        }
        let t = self.state.transform * self.state.paint_transform;
        let paint = match &self.state.paint {
            PaintType::Solid(c) => Paint::from(*c),
            PaintType::Gradient(g) => g.encode_into(&mut self.encoded, t, None)?,
            PaintType::Image(i) => i.encode_into(&mut self.encoded, t, self.state.tint)?,
        };
        let mut r = [0u32; 20];
        let mut source = Source::None;
        match paint {
            Paint::Solid(c) => put(&mut r, 0, c.as_premul_f32().components),
            Paint::Indexed(i) => match &self.encoded[i.index()] {
                EncodedPaint::Gradient(g) => {
                    let lut = g.f32_lut(Fallback::new());
                    let (kind, flags, a, b) = match &g.kind {
                        EncodedKind::Linear(_) => (1, 0, 0.0, 0.0),
                        EncodedKind::Radial(RadialKind::Radial { bias, scale }) => {
                            (2, 0, *bias, *scale)
                        }
                        EncodedKind::Radial(RadialKind::Strip { scaled_r0_squared }) => {
                            (3, 0, *scaled_r0_squared, 0.0)
                        }
                        EncodedKind::Radial(RadialKind::Focal {
                            focal_data: f,
                            fp0,
                            fp1,
                        }) => {
                            let bit = |on: bool, b: u32| if on { b } else { 0 };
                            let flags = bit(f.is_focal_on_circle(), 0x200)
                                | bit(f.is_well_behaved(), 0x400)
                                | bit(f.is_swapped(), 0x800)
                                | bit(f.is_natively_focal(), 0x1000)
                                | bit(1.0 - f.f_focal_x < 0.0, 0x2000);
                            (4, flags, *fp0, *fp1)
                        }
                        EncodedKind::Sweep(s) => (5, 0, s.start_angle, s.inv_angle_delta),
                    };
                    affine(&mut r, g.transform);
                    r[12] = kind;
                    r[13] = flags | extend(g.extend);
                    r[14] = self.luts.len() as u32;
                    r[15] = lut.width() as u32;
                    r[16] = lut.scale_factor().to_bits();
                    r[17] = f32::to_bits(a);
                    r[18] = f32::to_bits(b);
                    self.luts.extend_from_slice(lut.lut());
                }
                EncodedPaint::Image(im) => {
                    let (size, at) = match &im.source {
                        ImageSource::Pixmap(p) => {
                            let i = match self.pixmaps.iter().position(|q| Arc::ptr_eq(q, p)) {
                                Some(i) => i,
                                None => {
                                    self.pixmaps.push(p.clone());
                                    self.pixmaps.len() - 1
                                }
                            };
                            source = Source::Pixmap(i as u32);
                            ([p.width(), p.height()], [0, 0])
                        }
                        ImageSource::ExternalTexture {
                            id, source_region, ..
                        } => {
                            source = Source::External(id.0);
                            let s = source_region;
                            ([s.x1 - s.x0, s.y1 - s.y0], [s.x0, s.y0])
                        }
                        ImageSource::OpaqueId { .. } => return None,
                    };
                    affine(&mut r, im.transform);
                    r[10] = f32::from(size[0]).to_bits();
                    r[11] = f32::from(size[1]).to_bits();
                    let quality = match im.sampler.quality {
                        ImageQuality::Low => 0,
                        ImageQuality::Medium => 1,
                        ImageQuality::High => 2,
                    };
                    let tint = match &im.tint {
                        Some(t) => {
                            put(&mut r, 0, t.color.premultiply().components);
                            match t.mode {
                                TintMode::AlphaMask => 1,
                                TintMode::Multiply => 2,
                            }
                        }
                        None => 0,
                    };
                    r[12] = 6;
                    r[13] = extend(im.sampler.x_extend)
                        | extend(im.sampler.y_extend) << 2
                        | quality << 4
                        | tint << 6;
                    r[16] = f32::from(at[0]).to_bits();
                    r[17] = f32::from(at[1]).to_bits();
                }
                _ => return None,
            },
        }
        if let PaintType::Solid(c) = &self.state.paint {
            self.solid = Some((c.components, self.paints.len() as u32));
        }
        self.paints.push(r);
        Some((self.paints.len() as u32 - 1, source))
    }

    fn emit(&mut self, start: usize, (paint, source): (u32, Source)) {
        let first = self.instances.len() as u32;
        let tiles = self.tiles();
        let width = self.width;
        visit(
            &self.storage.strips[start..],
            tiles,
            &mut self.instances,
            paint,
            width,
        );
        self.drawn(first, source);
    }

    fn drawn(&mut self, first: u32, source: Source) {
        let last = self.instances.len() as u32;
        if first == last {
            return;
        }
        if let Some(Op::Draw(s, r)) = self.ops.last_mut() {
            if *s == source && r.end == first {
                r.end = last;
                return;
            }
        }
        self.ops.push(Op::Draw(source, first..last));
    }

    pub(crate) fn fill_path(&mut self, path: &BezPath) {
        let Some(p) = self.encode() else {
            return;
        };
        let start = self.storage.strips.len();
        let (fill, t, th) = (self.state.fill, self.state.transform, self.threshold);
        filled(&mut self.viewport, &mut self.storage, path, fill, t, th);
        self.emit(start, p);
    }

    pub(crate) fn stroke_path(&mut self, path: &BezPath) {
        let Some(p) = self.encode() else {
            return;
        };
        let start = self.storage.strips.len();
        let (stroke, t, th) = (&self.state.stroke, self.state.transform, self.threshold);
        let storage = &mut self.storage;
        self.viewport.with_generator_and_clip(|g, clip| {
            g.generate_stroked_path(path, stroke, t, th, storage, clip.map(|c| c.path));
        });
        self.emit(start, p);
    }

    pub(crate) fn fill_rect(&mut self, rect: &Rect) {
        let Some(p) = self.encode() else {
            return;
        };
        let start = self.storage.strips.len();
        let (fill, t, th) = (self.state.fill, self.state.transform, self.threshold);
        if let Some(r) = into_fast_path_rect(*rect, &t, th) {
            let r = r.abs();
            let view = Rect::new(0.0, 0.0, f64::from(self.width), f64::from(self.height));
            let bounds = match self.viewport.clip() {
                None => Some(view),
                Some(ClipRef {
                    shape: ClipShape::AxisAlignedRect(c),
                    ..
                }) => Some(c.intersect(view)),
                Some(_) => None,
            };
            if let Some(b) = bounds {
                self.analytic(r.intersect(b), p);
                return;
            }
            let storage = &mut self.storage;
            self.viewport.with_generator_and_clip(|g, clip| {
                g.generate_filled_rect_fast(&r, storage, clip);
            });
        } else {
            rect_path(&mut self.temp, rect);
            filled(
                &mut self.viewport,
                &mut self.storage,
                &self.temp,
                fill,
                t,
                th,
            );
        }
        self.emit(start, p);
    }

    fn analytic(&mut self, r: Rect, (paint, source): (u32, Source)) {
        if r.width() <= 0.0 || r.height() <= 0.0 {
            return;
        }
        let [x0, y0, x1, y1] = [r.x0, r.y0, r.x1, r.y1].map(|v| v as f32);
        let (px0, py0) = (x0.floor() as u32, y0.floor() as u32);
        let px1 = (x1.ceil() as u32).min(u32::from(self.width));
        let py1 = (y1.ceil() as u32).min(u32::from(self.height));
        if px1 <= px0 || py1 <= py0 {
            return;
        }
        let first = self.instances.len() as u32;
        let at = self.rects.len() as u32;
        self.rects.push([x0, y0, x1, y1]);
        self.instances.push([
            px0 | (px1 << 16),
            py0 | ((py1 - py0) << 16),
            RECT | at,
            paint,
        ]);
        self.drawn(first, source);
    }

    pub(crate) fn push_clip_rect(&mut self, rect: &Rect) {
        let t = self.state.transform;
        if let Some(r) = into_fast_path_rect(*rect, &t, self.threshold) {
            self.viewport.push_clip_rect(&r);
        } else {
            rect_path(&mut self.temp, rect);
            self.viewport
                .push_clip_path(&self.temp, self.state.fill, t, self.threshold);
        }
    }

    pub(crate) fn push_clip_path(&mut self, path: &BezPath) {
        let t = self.state.transform;
        self.viewport
            .push_clip_path(path, self.state.fill, t, self.threshold);
    }

    pub(crate) fn pop_clip(&mut self) {
        self.viewport.pop_clip();
    }

    pub(crate) fn push_layer(
        &mut self,
        clip: Option<&BezPath>,
        blend: Option<BlendMode>,
        opacity: Option<f32>,
        mask: Option<Mask>,
    ) {
        let (w, h) = (self.width, self.height);
        let mask = mask.filter(|m| m.width() == w && m.height() == h).map(|m| {
            let at = self.masks.len() as u32;
            for y in 0..h {
                for x in 0..w {
                    self.masks.push(m.sample(x, y));
                }
            }
            at
        });
        let clip = clip.map(|path| {
            let start = self.storage.strips.len();
            let (fill, t, th) = (self.state.fill, self.state.transform, self.threshold);
            filled(&mut self.viewport, &mut self.storage, path, fill, t, th);
            start..self.storage.strips.len()
        });
        self.layers.push(Layer {
            clip,
            blend: blend.unwrap_or_default(),
            opacity: opacity.unwrap_or(1.0).clamp(0.0, 1.0),
            mask,
        });
        self.ops.push(Op::Push);
    }

    pub(crate) fn pop_layer(&mut self) {
        let Some(l) = self.layers.pop() else {
            return;
        };
        let mut r = [0u32; 20];
        r[0] = l.opacity.to_bits();
        r[12] = l.blend.mix as u32;
        r[13] = l.blend.compose as u32;
        r[14] = u32::from(l.mask.is_some());
        self.paints.push(r);
        let paint = self.paints.len() as u32 - 1;
        let first = self.instances.len() as u32;
        match l.clip {
            Some(range) => {
                let tiles = self.tiles();
                let strips = &self.storage.strips[range];
                visit(strips, tiles, &mut self.instances, paint, self.width);
            }
            None => self.instances.push([
                u32::from(self.width) << 16,
                u32::from(self.height) << 16,
                FULL,
                paint,
            ]),
        }
        let last = self.instances.len() as u32;
        self.ops.push(Op::Pop(l.mask, first..last));
    }

    pub(crate) fn part(&mut self, holds: [u32; 4], paints: [u32; 4]) {
        self.ops.push(Op::Part { holds, paints });
    }

    pub(crate) fn alphas(&self) -> &[u8] {
        &self.storage.alphas
    }
}

fn put(r: &mut [u32; 20], at: usize, v: [f32; 4]) {
    for (i, c) in v.into_iter().enumerate() {
        r[at + i] = c.to_bits();
    }
}

fn affine(r: &mut [u32; 20], t: Affine) {
    let c = t.as_coeffs().map(|v| v as f32);
    put(r, 4, [c[0], c[1], c[2], c[3]]);
    r[8] = c[4].to_bits();
    r[9] = c[5].to_bits();
}

fn extend(e: Extend) -> u32 {
    match e {
        Extend::Pad => 0,
        Extend::Repeat => 1,
        Extend::Reflect => 2,
    }
}

fn rect_path(path: &mut BezPath, r: &Rect) {
    path.truncate(0);
    path.move_to((r.x0, r.y0));
    path.line_to((r.x1, r.y0));
    path.line_to((r.x1, r.y1));
    path.line_to((r.x0, r.y1));
    path.close_path();
}

fn filled(
    viewport: &mut ViewportState,
    storage: &mut StripStorage,
    path: &BezPath,
    fill: Fill,
    t: Affine,
    th: Option<u8>,
) {
    viewport.with_generator_and_clip(|g, clip| {
        g.generate_filled_path(path, fill, t, th, storage, clip.map(|c| c.path));
    });
}

fn visit(
    strips: &[vello_common::strip::Strip],
    tiles: RectU16,
    out: &mut Vec<[u32; 4]>,
    paint: u32,
    width: u16,
) {
    let span = move |s: StripFillSegment| {
        let x0 = u32::from(s.tile_x0) * 4;
        let x1 = (u32::from(s.tile_x1) * 4).min(u32::from(width));
        [x0 | (x1 << 16), (u32::from(s.tile_y) * 4) | (4 << 16)]
    };
    visit_strip_fill_segments(
        strips,
        tiles,
        out,
        |out, s: StripAlphaFillSegment| {
            let [x, y] = span(s.fill);
            out.push([x, y, s.alpha_idx, paint]);
        },
        |out, s| {
            let [x, y] = span(s);
            out.push([x, y, FULL, paint]);
        },
    );
}

pub(crate) const SHADER: &str = "crates/deep-marks-render/src/strips.wgsl";

struct Grown {
    buffer: wgpu::Buffer,
    usage: wgpu::BufferUsages,
}

impl Grown {
    fn new(device: &deep_gpu::counted::Wgpu, usage: wgpu::BufferUsages) -> Self {
        Grown {
            buffer: buffer(device, 256, usage),
            usage,
        }
    }

    fn write(
        &mut self,
        device: &deep_gpu::counted::Wgpu,
        belt: &mut wgpu::util::StagingBelt,
        encoder: &mut wgpu::CommandEncoder,
        bytes: &[u8],
    ) -> bool {
        let need = (bytes.len() as u64).max(16).next_multiple_of(16);
        let grew = need > self.buffer.size();
        if grew {
            self.buffer = buffer(device, need.next_power_of_two(), self.usage);
        }
        if let Some(size) = wgpu::BufferSize::new((bytes.len() as u64).next_multiple_of(4)) {
            let mut view = belt.write_buffer(encoder, &self.buffer, 0, size);
            view.slice(..bytes.len()).copy_from_slice(bytes);
            view.slice(bytes.len()..).fill(0);
        }
        grew
    }
}

fn buffer(device: &deep_gpu::counted::Wgpu, size: u64, usage: wgpu::BufferUsages) -> wgpu::Buffer {
    device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("strips"),
        size,
        usage: usage | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    })
}

fn texture(
    device: &deep_gpu::counted::Wgpu,
    [w, h]: [u32; 2],
    format: wgpu::TextureFormat,
    usage: wgpu::TextureUsages,
) -> wgpu::Texture {
    device.create_texture(&wgpu::TextureDescriptor {
        label: Some("strips"),
        size: wgpu::Extent3d {
            width: w,
            height: h,
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format,
        usage,
        view_formats: &[],
    })
}

pub(crate) struct Fine {
    format: wgpu::TextureFormat,
    layouts: [wgpu::BindGroupLayout; 2],
    strip: wgpu::RenderPipeline,
    pop: wgpu::RenderPipeline,
    blit: wgpu::RenderPipeline,
    wipe: wgpu::RenderPipeline,
    view: wgpu::Buffer,
    instances: Grown,
    alphas: Grown,
    paints: Grown,
    luts: Grown,
    rects: Grown,
    belt: wgpu::util::StagingBelt,
    shared: Option<wgpu::BindGroup>,
    size: [u32; 2],
    canvas: [u32; 2],
    layers: Vec<(wgpu::Texture, wgpu::TextureView)>,
    backdrop: Option<(wgpu::Texture, wgpu::TextureView)>,
    masks: Vec<(wgpu::Texture, wgpu::TextureView)>,
    blank: wgpu::TextureView,
    nothing: wgpu::BindGroup,
    layer: wgpu::TextureFormat,
    pub(crate) stamps: Option<wgpu::QuerySet>,
}

impl Fine {
    pub(crate) fn new(device: &deep_gpu::counted::Wgpu, format: wgpu::TextureFormat) -> Self {
        let layer = if device
            .features()
            .contains(wgpu::Features::FLOAT32_BLENDABLE)
        {
            // wide-target: a layer blends its marks in place, and a half float rounds each blend by up to
            // 2.4e-4 at values to 1, a quarter of a 10-bit code, so four overlapping marks can drift a
            // whole code, as groups' ACC states; an adapter that can't blend f32 takes the half float
            wgpu::TextureFormat::Rgba32Float
        } else {
            wgpu::TextureFormat::Rgba16Float
        };
        let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("strips"),
            source: wgpu::ShaderSource::Wgsl(include_str!("strips.wgsl").into()),
        });
        let storage = |binding| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
            ty: wgpu::BindingType::Buffer {
                ty: wgpu::BufferBindingType::Storage { read_only: true },
                has_dynamic_offset: false,
                min_binding_size: None,
            },
            count: None,
        };
        let image = |binding| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: wgpu::ShaderStages::FRAGMENT,
            ty: wgpu::BindingType::Texture {
                sample_type: wgpu::TextureSampleType::Float { filterable: false },
                view_dimension: wgpu::TextureViewDimension::D2,
                multisampled: false,
            },
            count: None,
        };
        let shared = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("strips shared"),
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
                    ty: wgpu::BindingType::Buffer {
                        ty: wgpu::BufferBindingType::Uniform,
                        has_dynamic_offset: false,
                        min_binding_size: None,
                    },
                    count: None,
                },
                storage(1),
                storage(2),
                storage(3),
                storage(4),
                storage(5),
            ],
        });
        let images = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("strips images"),
            entries: &[image(0), image(1), image(2)],
        });
        let layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("strips"),
            bind_group_layouts: &[Some(&shared), Some(&images)],
            immediate_size: 0,
        });
        let pipeline = |vs: &str, fs: &str, format, blend| {
            device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some(fs),
                layout: Some(&layout),
                vertex: wgpu::VertexState {
                    module: &module,
                    entry_point: Some(vs),
                    compilation_options: Default::default(),
                    buffers: &[],
                },
                fragment: Some(wgpu::FragmentState {
                    module: &module,
                    entry_point: Some(fs),
                    compilation_options: Default::default(),
                    targets: &[Some(wgpu::ColorTargetState {
                        format,
                        blend,
                        write_mask: wgpu::ColorWrites::ALL,
                    })],
                }),
                primitive: Default::default(),
                depth_stencil: None,
                multisample: Default::default(),
                multiview_mask: None,
                cache: None,
            })
        };
        let over = Some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING);
        let strip = pipeline("vs_strip", "fs_strip", layer, over);
        let pop = pipeline("vs_strip", "fs_pop", layer, None);
        let blit = pipeline("vs_full", "fs_blit", format, None);
        let wipe = pipeline("vs_full", "fs_wipe", layer, None);
        let usage = wgpu::BufferUsages::STORAGE;
        let blank = texture(
            device,
            [1, 1],
            wgpu::TextureFormat::Rgba8Unorm,
            wgpu::TextureUsages::TEXTURE_BINDING,
        )
        .counted_view(&Default::default());
        let nothing = pictures(device, &images, [&blank, &blank, &blank]);
        Fine {
            format,
            layouts: [shared, images],
            strip,
            pop,
            blit,
            wipe,
            view: buffer(device, 16, wgpu::BufferUsages::UNIFORM),
            instances: Grown::new(device, usage),
            alphas: Grown::new(device, usage),
            paints: Grown::new(device, usage),
            luts: Grown::new(device, usage),
            rects: Grown::new(device, usage),
            belt: wgpu::util::StagingBelt::new(wgpu::Device::clone(device), 1 << 20),
            shared: None,
            size: [0, 0],
            canvas: [0, 0],
            layers: Vec::new(),
            backdrop: None,
            masks: Vec::new(),
            blank,
            nothing,
            layer,
            stamps: None,
        }
    }

    pub(crate) fn format(&self) -> wgpu::TextureFormat {
        self.format
    }

    fn stamp(&self, i: u32) -> Option<wgpu::RenderPassTimestampWrites<'_>> {
        self.stamps
            .as_ref()
            .map(|set| wgpu::RenderPassTimestampWrites {
                query_set: set,
                beginning_of_pass_write_index: (i == 0).then_some(0),
                end_of_pass_write_index: (i == 1).then_some(1),
            })
    }

    fn layer(&mut self, device: &deep_gpu::counted::Wgpu, depth: usize) -> wgpu::TextureView {
        while self.layers.len() <= depth {
            let usage = wgpu::TextureUsages::RENDER_ATTACHMENT
                | wgpu::TextureUsages::TEXTURE_BINDING
                | wgpu::TextureUsages::COPY_SRC;
            let t = texture(device, self.size, self.layer, usage);
            let v = t.counted_view(&Default::default());
            self.layers.push((t, v));
        }
        self.layers[depth].1.clone()
    }

    fn behind(&mut self, device: &deep_gpu::counted::Wgpu) -> (wgpu::Texture, wgpu::TextureView) {
        let (size, layer) = (self.size, self.layer);
        let made = self.backdrop.get_or_insert_with(|| {
            let usage = wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST;
            let t = texture(device, size, layer, usage);
            let v = t.counted_view(&Default::default());
            (t, v)
        });
        made.clone()
    }

    fn images(
        &self,
        device: &deep_gpu::counted::Wgpu,
        image: &wgpu::TextureView,
        backdrop: &wgpu::TextureView,
        mask: &wgpu::TextureView,
    ) -> wgpu::BindGroup {
        pictures(device, &self.layouts[1], [image, backdrop, mask])
    }

    #[allow(clippy::too_many_arguments)]
    pub(crate) fn render(
        &mut self,
        device: &deep_gpu::counted::Wgpu,
        queue: &wgpu::Queue,
        encoder: &mut wgpu::CommandEncoder,
        rec: &Recorder,
        sources: &dyn Fn(Source) -> Option<wgpu::TextureView>,
        (target, size, shift): (&wgpu::TextureView, [u32; 2], [i32; 2]),
    ) -> u64 {
        let uploaded = self.upload(device, queue, encoder, rec);
        self.paint(device, queue, encoder, rec, sources, (target, size, shift));
        uploaded
    }

    fn upload(
        &mut self,
        device: &deep_gpu::counted::Wgpu,
        queue: &wgpu::Queue,
        encoder: &mut wgpu::CommandEncoder,
        rec: &Recorder,
    ) -> u64 {
        let canvas = [u32::from(rec.width()), u32::from(rec.height())];
        if canvas != self.canvas {
            self.canvas = canvas;
            self.masks.clear();
        }
        let mut grew = self.shared.is_none();
        let parts: [(&mut Grown, &[u8]); 5] = [
            (&mut self.instances, bytemuck::cast_slice(&rec.instances)),
            (&mut self.alphas, rec.alphas()),
            (&mut self.paints, bytemuck::cast_slice(&rec.paints)),
            (&mut self.luts, bytemuck::cast_slice(&rec.luts)),
            (&mut self.rects, bytemuck::cast_slice(&rec.rects)),
        ];
        let mut bytes = 0;
        for (grown, part) in parts {
            grew |= grown.write(device, &mut self.belt, encoder, part);
            bytes += part.len() as u64;
        }
        self.belt.finish_and_recall_on_submit(encoder);
        if grew {
            fn whole(binding: u32, b: &wgpu::Buffer) -> wgpu::BindGroupEntry<'_> {
                wgpu::BindGroupEntry {
                    binding,
                    resource: b.as_entire_binding(),
                }
            }
            self.shared = Some(device.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some("strips shared"),
                layout: &self.layouts[0],
                entries: &[
                    whole(0, &self.view),
                    whole(1, &self.instances.buffer),
                    whole(2, &self.alphas.buffer),
                    whole(3, &self.paints.buffer),
                    whole(4, &self.luts.buffer),
                    whole(5, &self.rects.buffer),
                ],
            }));
        }
        let pixels = (canvas[0] * canvas[1]) as usize;
        let count = rec.masks.len() / pixels.max(1);
        while self.masks.len() < count {
            let usage = wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST;
            let t = texture(device, canvas, wgpu::TextureFormat::R8Unorm, usage);
            let v = t.counted_view(&Default::default());
            self.masks.push((t, v));
        }
        for (i, (t, _)) in self.masks.iter().take(count).enumerate() {
            queue.write_texture(
                t.as_image_copy(),
                &rec.masks[i * pixels..(i + 1) * pixels],
                wgpu::TexelCopyBufferLayout {
                    offset: 0,
                    bytes_per_row: Some(canvas[0]),
                    rows_per_image: None,
                },
                wgpu::Extent3d {
                    width: canvas[0],
                    height: canvas[1],
                    depth_or_array_layers: 1,
                },
            );
            bytes += pixels as u64;
        }
        bytes
    }

    #[allow(clippy::too_many_arguments)]
    pub(crate) fn paint(
        &mut self,
        device: &deep_gpu::counted::Wgpu,
        queue: &wgpu::Queue,
        encoder: &mut wgpu::CommandEncoder,
        rec: &Recorder,
        sources: &dyn Fn(Source) -> Option<wgpu::TextureView>,
        (target, size, shift): (&wgpu::TextureView, [u32; 2], [i32; 2]),
    ) {
        if size != self.size {
            self.size = size;
            self.layers.clear();
            self.backdrop = None;
        }
        let view = [
            size[0] as f32,
            size[1] as f32,
            shift[0] as f32,
            shift[1] as f32,
        ];
        queue.write_buffer(&self.view, 0, bytemuck::cast_slice(&view));
        let pixels = (self.canvas[0] * self.canvas[1]) as usize;
        let apart = matches!(rec.ops.first(), Some(Op::Part { .. }));
        let root = self.layer(device, 0);
        let mut within = [0, 0, size[0], size[1]];
        let mut depth = 0;
        let mut pass = Some(begin(encoder, &root, !apart, self.stamp(0)));
        let mut bound = None;
        for op in &rec.ops {
            if empty(within) && !matches!(op, Op::Part { .. }) {
                continue;
            }
            match op {
                Op::Part { holds, paints } => {
                    let p = pass.get_or_insert_with(|| begin(encoder, &root, false, None));
                    self.wipe(p, *holds);
                    within = *paints;
                    scissor(p, within);
                    bound = None;
                }
                Op::Draw(source, range) => {
                    let p = pass.get_or_insert_with(|| {
                        let v = self.layers[depth].1.clone();
                        let mut p = begin(encoder, &v, false, None);
                        scissor(&mut p, within);
                        p
                    });
                    if bound != Some(*source) {
                        let image = sources(*source).unwrap_or_else(|| self.blank.clone());
                        let g = self.images(device, &image, &self.blank, &self.blank);
                        p.set_pipeline(&self.strip);
                        p.set_bind_group(0, self.shared.as_ref(), &[]);
                        p.set_bind_group(1, &g, &[]);
                        bound = Some(*source);
                    }
                    p.draw(0..6, range.clone());
                }
                Op::Push => {
                    drop(pass.take());
                    depth += 1;
                    let v = self.layer(device, depth);
                    let mut p = begin(encoder, &v, !apart, None);
                    if apart {
                        self.wipe(&mut p, within);
                    }
                    pass = Some(p);
                    bound = None;
                }
                Op::Pop(mask, range) => {
                    drop(pass.take());
                    let (back, back_view) = self.behind(device);
                    let [x, y, width, height] = within;
                    let at = |t| wgpu::TexelCopyTextureInfo {
                        origin: wgpu::Origin3d { x, y, z: 0 },
                        ..wgpu::Texture::as_image_copy(t)
                    };
                    encoder.copy_texture_to_texture(
                        at(&self.layers[depth - 1].0),
                        at(&back),
                        wgpu::Extent3d {
                            width,
                            height,
                            depth_or_array_layers: 1,
                        },
                    );
                    let mask = match mask {
                        Some(at) => &self.masks[*at as usize / pixels].1,
                        None => &self.blank,
                    };
                    let g = self.images(device, &self.layers[depth].1, &back_view, mask);
                    depth -= 1;
                    let v = self.layers[depth].1.clone();
                    let mut p = begin(encoder, &v, false, None);
                    scissor(&mut p, within);
                    p.set_pipeline(&self.pop);
                    p.set_bind_group(0, self.shared.as_ref(), &[]);
                    p.set_bind_group(1, &g, &[]);
                    p.draw(0..6, range.clone());
                    pass = Some(p);
                    bound = None;
                }
            }
        }
        drop(pass);
        let g = self.images(device, &root, &self.blank, &self.blank);
        let mut p = begin(encoder, target, !apart, self.stamp(1));
        p.set_pipeline(&self.blit);
        p.set_bind_group(0, self.shared.as_ref(), &[]);
        p.set_bind_group(1, &g, &[]);
        if !apart {
            p.draw(0..3, 0..1);
        }
        for op in &rec.ops {
            if let Op::Part { holds, .. } = op {
                if !empty(*holds) {
                    scissor(&mut p, *holds);
                    p.draw(0..3, 0..1);
                }
            }
        }
    }

    fn wipe(&self, pass: &mut wgpu::RenderPass<'_>, rect: [u32; 4]) {
        if empty(rect) {
            return;
        }
        scissor(pass, rect);
        pass.set_pipeline(&self.wipe);
        pass.set_bind_group(0, self.shared.as_ref(), &[]);
        pass.set_bind_group(1, &self.nothing, &[]);
        pass.draw(0..3, 0..1);
    }
}

fn pictures(
    device: &deep_gpu::counted::Wgpu,
    layout: &wgpu::BindGroupLayout,
    [image, backdrop, mask]: [&wgpu::TextureView; 3],
) -> wgpu::BindGroup {
    let entry = |binding, view| wgpu::BindGroupEntry {
        binding,
        resource: wgpu::BindingResource::TextureView(view),
    };
    device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some("strips images"),
        layout,
        entries: &[entry(0, image), entry(1, backdrop), entry(2, mask)],
    })
}

fn empty([_, _, w, h]: [u32; 4]) -> bool {
    w == 0 || h == 0
}

fn scissor(pass: &mut wgpu::RenderPass<'_>, rect: [u32; 4]) {
    if !empty(rect) {
        pass.set_scissor_rect(rect[0], rect[1], rect[2], rect[3]);
    }
}

fn begin(
    encoder: &mut wgpu::CommandEncoder,
    view: &wgpu::TextureView,
    clear: bool,
    timestamp_writes: Option<wgpu::RenderPassTimestampWrites<'_>>,
) -> wgpu::RenderPass<'static> {
    let load = if clear {
        wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT)
    } else {
        wgpu::LoadOp::Load
    };
    encoder
        .begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("strips"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view,
                resolve_target: None,
                depth_slice: None,
                ops: wgpu::Operations {
                    load,
                    store: wgpu::StoreOp::Store,
                },
            })],
            timestamp_writes,
            ..Default::default()
        })
        .forget_lifetime()
}

pub(crate) struct Text<'a> {
    pub(crate) rec: &'a mut Recorder,
    pub(crate) prep: &'a mut GlyphPrepCache,
}

impl<'a> glifo::GlyphRunBackend<'a> for Text<'a> {
    fn atlas_cache(self, _: bool) -> Self {
        self
    }

    fn fill_glyphs<G>(self, run: glifo::GlyphRun<'a>, glyphs: G) -> Result<(), GlyphRenderError>
    where
        G: Iterator<Item = Glyph> + Clone,
    {
        let mut r = run.build(glyphs, self.prep.as_mut(), AtlasCacher::Disabled);
        r.fill_glyphs(self.rec)
    }

    fn stroke_glyphs<G>(self, run: glifo::GlyphRun<'a>, glyphs: G) -> Result<(), GlyphRenderError>
    where
        G: Iterator<Item = Glyph> + Clone,
    {
        let mut r = run.build(glyphs, self.prep.as_mut(), AtlasCacher::Disabled);
        let width = self.rec.state.stroke.width;
        self.rec.state.stroke.width *= r.stroke_adjustment();
        let out = r.stroke_glyphs(self.rec);
        self.rec.state.stroke.width = width;
        out
    }

    fn render_decoration<G>(
        self,
        run: glifo::GlyphRun<'a>,
        glyphs: G,
        x_range: RangeInclusive<f32>,
        baseline_y: f32,
        offset: f32,
        size: f32,
        buffer: f32,
    ) where
        G: Iterator<Item = Glyph> + Clone,
    {
        let mut r = run.build(glyphs, self.prep.as_mut(), AtlasCacher::Disabled);
        r.render_decoration(x_range, baseline_y, offset, size, buffer, self.rec);
    }
}

impl glifo::DrawSink for Recorder {
    fn set_transform(&mut self, t: Affine) {
        Recorder::set_transform(self, t);
    }

    fn set_paint(&mut self, paint: AtlasPaint) {
        self.state.paint = match paint {
            AtlasPaint::Solid(c) => PaintType::Solid(c),
            AtlasPaint::Gradient(g) => PaintType::Gradient(g),
        };
    }

    fn set_paint_transform(&mut self, t: Affine) {
        Recorder::set_paint_transform(self, t);
    }

    fn fill_path(&mut self, path: &BezPath) {
        Recorder::fill_path(self, path);
    }

    fn fill_rect(&mut self, rect: &Rect) {
        Recorder::fill_rect(self, rect);
    }

    fn push_clip_layer(&mut self, clip: &BezPath) {
        self.push_layer(Some(clip), None, None, None);
    }

    fn push_clip_path(&mut self, clip: &BezPath) {
        Recorder::push_clip_path(self, clip);
    }

    fn push_clip_rect(&mut self, clip: &Rect) {
        Recorder::push_clip_rect(self, clip);
    }

    fn push_blend_layer(&mut self, blend: BlendMode) {
        self.push_layer(None, Some(blend), None, None);
    }

    fn pop_layer(&mut self) {
        Recorder::pop_layer(self);
    }

    fn pop_clip_path(&mut self) {
        Recorder::pop_clip(self);
    }

    fn width(&self) -> u16 {
        self.width
    }

    fn height(&self) -> u16 {
        self.height
    }
}

impl glifo::GlyphRenderer for Recorder {
    type SavedState = State;

    fn save_state(&mut self) -> State {
        self.state.clone()
    }

    fn restore_state(&mut self, state: State) {
        self.state = state;
    }

    fn stroke_path(&mut self, path: &BezPath) {
        Recorder::stroke_path(self, path);
    }

    fn set_paint_image(&mut self, image: Image) {
        self.state.paint = PaintType::Image(image);
    }

    fn set_tint(&mut self, tint: Option<Tint>) {
        self.state.tint = tint;
    }

    fn get_context_color(&self) -> AlphaColor<Srgb> {
        match &self.state.paint {
            PaintType::Solid(c) => *c,
            _ => BLACK,
        }
    }

    fn current_paint(&self) -> &PaintType {
        &self.state.paint
    }

    fn atlas_image_source(&self, slot: &AtlasSlot) -> ImageSource {
        ImageSource::OpaqueId {
            id: slot.image_id,
            may_have_transparency: true,
        }
    }

    fn atlas_paint_transform(&self, slot: &AtlasSlot) -> Affine {
        Affine::translate((-f64::from(slot.x), -f64::from(slot.y)))
    }
}
