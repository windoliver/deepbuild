//! A 2D writer layer drawn by the strip renderer on a wgpu device (issues #385 and #4368; Decided,
//! The 2D renderer): the same painter `raster` draws with, cut into Vello CPU's strips and drawn
//! by `strips.wgsl`, into a texture the caller hands over or into one read back. An image's
//! pixmap is uploaded the first time it's painted and stays while each frame paints it, so it
//! uploads once (#1485). Alpha, luminance and feathered mask layers composite on the GPU.

use std::cell::RefCell;
use std::path::PathBuf;
use std::sync::Arc;

use deep_canvas_marks::places::heat::{Cells, Heat};
use deep_canvas_marks::scene::{Drawn, Scope};
use deep_gpu::counted::CountedView as _;
use deep_marks_vello::Canvas;
use glifo::GlyphPrepCache;
use serde_json::Value;
use vello_cpu::kurbo::{Affine, BezPath, Rect, Stroke};
use vello_cpu::peniko::{self, BlendMode, Brush, FontData};
use vello_cpu::{ImageSource, Mask, PaintType};

use crate::asset::{Kept, Plant};
use crate::raster::{Glyphs, Painter};
use crate::refused;
use crate::strips::{Fine, Recorder, Source, Text};

/// The 2D renderer's version: the vello_common strips it cuts are this version's (a test holds it
/// to the lock).
pub const VELLO_GPU: &str = "0.3.0";

/// Whether the 2D renderer draws mask layers.
pub const MASK_LAYERS: bool = true;

pub const RENDERER: &str = "deep_strips";

pub const SHADERS: &[&str] = &[crate::strips::SHADER];

/// The spike record shipped with the GPU layer: five runs of `deep-gpu`'s `spike2d` on a reference
/// Mac, its build and each run's load beside the frames.
pub const SPIKE: &str = include_str!("../spike/deep_strips_2d.json");

/// Whether Vello GPU draws: the spike record in force and its verdict (Decided, The 2D renderer:
/// "provided its spike shows a second 2D handoff under 1 ms a frame").
pub struct Gate {
    pub record: Value,
    pub enabled: bool,
}

impl Gate {
    /// The gate a record sets; `ignores` plants #385 AC5's wrong program, Vello GPU on whatever the
    /// record says.
    pub fn read(text: &str, ignores: bool) -> Result<Gate, String> {
        let record: Value = serde_json::from_str(text).map_err(|e| e.to_string())?;
        let enabled = ignores || passes(&record);
        Ok(Gate { record, enabled })
    }

    /// The shipped record's gate.
    pub fn shipped() -> Gate {
        Gate::read(SPIKE, false).unwrap_or(Gate {
            record: Value::Null,
            enabled: false,
        })
    }
}

/// The design's budget judge over the record (Every task carries its own budgets): Vello GPU at
/// this build's version, five or more runs of at least 300 frames, each run's p95 handoff within
/// the budget.
fn passes(record: &Value) -> bool {
    if record["renderer"] != serde_json::json!({"name": RENDERER, "version": VELLO_GPU}) {
        return false;
    }
    let budget = record["budget_ms"].as_f64().unwrap_or(1.0);
    let Some(runs) = record["runs"].as_array() else {
        return false;
    };
    let p95 = |frames: &[Value]| -> Option<f64> {
        let mut ms: Vec<f64> = frames.iter().map(Value::as_f64).collect::<Option<_>>()?;
        if ms.len() < 300 {
            return None;
        }
        ms.sort_by(f64::total_cmp);
        Some(ms[(ms.len() * 95).div_ceil(100) - 1])
    };
    runs.len() >= 5
        && runs.iter().all(|r| {
            r["handoff_ms"]
                .as_array()
                .and_then(|f| p95(f))
                .is_some_and(|v| v <= budget)
        })
}

struct Gpu<'a> {
    rec: &'a mut Recorder,
    device: &'a deep_gpu::counted::Wgpu,
    encoder: &'a mut wgpu::CommandEncoder,
    uploaded: &'a mut Vec<Uploaded>,
    uploads: &'a mut u64,
    fills: &'a mut u64,
    per_draw: bool,
    shifts_fill: bool,
    multiply_as_screen: bool,
    grids: &'a mut crate::grid_gpu::Grids,
    prep: &'a mut GlyphPrepCache,
}

type Uploaded = (
    Arc<vello_cpu::Pixmap>,
    wgpu::Texture,
    wgpu::TextureView,
    bool,
);

impl Canvas for Gpu<'_> {
    fn width(&self) -> u16 {
        self.rec.width()
    }

    fn height(&self) -> u16 {
        self.rec.height()
    }

    fn transform(&self) -> Affine {
        self.rec.transform()
    }

    fn set_transform(&mut self, transform: Affine) {
        self.rec.set_transform(transform);
    }

    fn set_paint(&mut self, paint: PaintType) {
        let paint = match paint {
            Brush::Solid(c) if self.shifts_fill => {
                let mut c = c;
                c.components[0] = (c.components[0] + 2.0 / 255.0).min(1.0);
                Brush::Solid(c)
            }
            p => p,
        };
        self.rec.set_paint(paint);
    }

    fn set_paint_transform(&mut self, transform: Affine) {
        self.rec.set_paint_transform(transform);
    }

    fn reset_paint_transform(&mut self) {
        self.rec.set_paint_transform(Affine::IDENTITY);
    }

    fn set_fill_rule(&mut self, rule: peniko::Fill) {
        self.rec.set_fill_rule(rule);
    }

    fn set_stroke(&mut self, stroke: Stroke) {
        self.rec.set_stroke(stroke);
    }

    fn fill_path(&mut self, path: &BezPath) {
        *self.fills += 1;
        self.rec.fill_path(path);
    }

    fn stroke_path(&mut self, path: &BezPath) {
        self.rec.stroke_path(path);
    }

    fn fill_rect(&mut self, rect: &Rect) {
        *self.fills += 1;
        self.rec.fill_rect(rect);
    }

    fn push_clip_rect(&mut self, rect: &Rect) {
        self.rec.push_clip_rect(rect);
    }

    fn pop_clip(&mut self) {
        self.rec.pop_clip();
    }

    fn push_layer(
        &mut self,
        clip: Option<&BezPath>,
        blend: Option<BlendMode>,
        opacity: Option<f32>,
        mask: Option<Mask>,
    ) {
        let blend = blend.map(|mut b| {
            if self.multiply_as_screen && b.mix == peniko::Mix::Multiply {
                b.mix = peniko::Mix::Screen;
            }
            b
        });
        self.rec.push_layer(clip, blend, opacity, mask);
    }

    fn pop_layer(&mut self) {
        self.rec.pop_layer();
    }

    fn set_aliasing_threshold(&mut self, threshold: Option<u8>) {
        self.rec.set_aliasing_threshold(threshold);
    }

    fn grid_source(
        &mut self,
        item: &str,
        grid: &deep_canvas_marks::grid_image::Drawn,
        size: [u16; 2],
    ) -> Option<ImageSource> {
        let device = (self.device, &mut *self.encoder);
        Some(self.grids.source(device, item, grid, size))
    }

    fn heat_source(&mut self, item: &str, heat: &Heat, cells: &Cells) -> Option<ImageSource> {
        let device = (self.device, &mut *self.encoder);
        self.grids.heat(device, item, heat, cells)
    }
}

impl Glyphs for Gpu<'_> {
    fn fill_run(
        &mut self,
        _: &mut vello_cpu::Resources,
        font: &FontData,
        (size, skew, turn): (f32, f32, bool),
        coords: &[i16],
        glyphs: &[vello_cpu::Glyph],
    ) {
        *self.fills += 1;
        let _ = self
            .glyph_run(font)
            .font_size(size)
            .hint(false)
            .glyph_transform(deep_text::atlas::glyph_transform(skew, turn))
            .normalized_coords(coords)
            .fill_glyphs(glyphs.iter().copied());
    }

    fn glyph_stroke(
        &mut self,
        _: &mut vello_cpu::Resources,
        font: &FontData,
        (size, skew, turn): (f32, f32, bool),
        coords: &[i16],
        glyph: vello_cpu::Glyph,
        width: f64,
    ) {
        self.set_stroke(deep_marks_vello::stroke(width));
        *self.fills += 1;
        let _ = self
            .glyph_run(font)
            .font_size(size)
            .hint(false)
            .glyph_transform(deep_text::atlas::glyph_transform(skew, turn))
            .normalized_coords(coords)
            .stroke_glyphs(std::iter::once(glyph));
    }
}

impl Gpu<'_> {
    fn glyph_run(&mut self, font: &FontData) -> glifo::GlyphRunBuilder<'_, Text<'_>> {
        let state = &self.rec.state;
        let (t, pt) = (state.transform, state.paint_transform);
        glifo::GlyphRunBuilder::new(
            font.clone(),
            t,
            pt,
            Text {
                rec: &mut *self.rec,
                prep: &mut *self.prep,
            },
        )
    }

    fn upload(&mut self, queue: &wgpu::Queue) {
        for p in &self.rec.pixmaps {
            if let Some(u) = self.uploaded.iter_mut().find(|u| Arc::ptr_eq(&u.0, p)) {
                u.3 = true;
                continue;
            }
            let size = wgpu::Extent3d {
                width: u32::from(p.width()),
                height: u32::from(p.height()),
                depth_or_array_layers: 1,
            };
            let texture = device_texture(self.device, size);
            queue.write_texture(
                texture.as_image_copy(),
                p.data_as_u8_slice(),
                wgpu::TexelCopyBufferLayout {
                    offset: 0,
                    bytes_per_row: Some(4 * size.width),
                    rows_per_image: None,
                },
                size,
            );
            *self.uploads += 1;
            let view = texture.counted_view(&Default::default());
            self.uploaded.push((p.clone(), texture, view, true));
        }
    }
}

fn device_texture(device: &deep_gpu::counted::Wgpu, size: wgpu::Extent3d) -> wgpu::Texture {
    device.create_texture(&wgpu::TextureDescriptor {
        label: Some("2d image"),
        size,
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: wgpu::TextureFormat::Rgba8Unorm,
        usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
        view_formats: &[],
    })
}

/// #2053: each lit image's normal page read from a store, as the GPU layer's light pass reads it.
pub use crate::asset::{paged, pages};

fn paint_knocking_out<'d>(
    p: &mut Painter<'_, Gpu<'_>>,
    marks: impl IntoIterator<Item = &'d Drawn>,
    knocks: &dyn Fn(&str) -> bool,
    each: bool,
) -> Result<(), Value> {
    let marks: Vec<&Drawn> = marks.into_iter().collect();
    let mut under = false;
    for run in marks.chunk_by(|a, b| !each && knocks(a.mark.item()) == knocks(b.mark.item())) {
        if !knocks(run[0].mark.item()) {
            p.marks(run.iter().copied())?;
            under = true;
        } else if under {
            let out = BlendMode::new(peniko::Mix::Normal, peniko::Compose::DestOut);
            p.ctx.push_layer(None, Some(out), None, None);
            p.marks(run.iter().copied())?;
            p.ctx.pop_layer();
        }
    }
    Ok(())
}

/// The first mark of `marks` Vello GPU can't draw yet, as the live view's refusal naming its
/// item: one inside an alpha or luminance mask, until Vello GPU's mask layers draw.
pub fn refusal<'a>(marks: impl IntoIterator<Item = &'a Drawn>) -> Option<Value> {
    marks.into_iter().find_map(|d| {
        d.scopes.iter().find_map(|s| match s {
            Scope::Mask { item, .. } if !MASK_LAYERS => {
                Some(refused("module_missing", &format!("items/{item}")))
            }
            _ => None,
        })
    })
}

/// [`refusal`] for a live view drawn by Vello GPU alone, which lights nothing (#2031): a lit
/// group is refused too, naming its light; the GPU layer draws it.
pub fn live_refusal<'a>(marks: impl IntoIterator<Item = &'a Drawn> + Clone) -> Option<Value> {
    let lit = marks
        .clone()
        .into_iter()
        .flat_map(|d| &d.scopes)
        .find_map(|s| match s {
            Scope::Opacity {
                item,
                effect: Some(e),
                ..
            } if e.light.is_some() => deep_canvas_marks::light::group_of(item),
            _ => None,
        });
    let lit = lit.map(|g| refused("module_missing", &format!("items/{g}/params/light")));
    refusal(marks).or(lit)
}

/// What a drawing asks beyond its marks.
#[derive(Clone, Copy, Debug)]
pub struct Options {
    /// Device px per u.
    pub zoom: f64,
    pub at: [f64; 2],
    pub margin: u32,
    /// #385 AC1's wrong program: every solid fill two codes redder.
    pub shifts_fill: bool,
    /// #458's wrong program: a group whose blend is multiply composites as screen.
    pub multiply_as_screen: bool,
    /// #1485's wrong program on the drawing's images.
    pub plant: Plant,
    /// #269 AC5's wrong program: a grid image's pixels take their cell's role before the rebuild.
    pub grid_picks_first: bool,
    /// #269 AC3's wrong program: a played frame's grid image holds the step before its own.
    pub grid_keeps_previous: bool,
    pub mask_skips_feather: bool,
    pub mask_luminance_as_alpha: bool,
    pub allocates_each_frame: bool,
    pub knocks_out_each_mark: bool,
}

impl Default for Options {
    fn default() -> Self {
        Options {
            zoom: 1.0,
            at: [0.0, 0.0],
            margin: 0,
            shifts_fill: false,
            multiply_as_screen: false,
            plant: Plant::None,
            grid_picks_first: false,
            grid_keeps_previous: false,
            mask_skips_feather: false,
            mask_luminance_as_alpha: false,
            allocates_each_frame: false,
            knocks_out_each_mark: false,
        }
    }
}

pub struct Part<'a> {
    pub marks: &'a [Drawn],
    pub holds: [u32; 4],
    pub paints: [u32; 4],
}

/// Vello GPU on one device, drawing into targets of one format: its renderer and resources, kept
/// from drawing to drawing, and the images it decoded and the pixmaps in its atlas, kept while
/// each frame draws them.
pub struct Vello2d {
    rec: Recorder,
    fine: Fine,
    prep: GlyphPrepCache,
    store: Option<PathBuf>,
    kept: RefCell<Kept>,
    uploaded: Vec<Uploaded>,
    uploads: u64,
    fills: u64,
    grids: crate::grid_gpu::Grids,
    grid_frame: crate::grid_gpu::GridFrame,
    uploaded_bytes: u64,
    cut: Option<u32>,
    moving: Arc<crate::formulas::Moving>,
}

impl Vello2d {
    pub fn new(device: &deep_gpu::counted::Wgpu, format: wgpu::TextureFormat) -> Self {
        Vello2d {
            rec: Recorder::new(),
            fine: Fine::new(device, format),
            prep: GlyphPrepCache::default(),
            store: None,
            kept: RefCell::default(),
            uploaded: Vec::new(),
            uploads: 0,
            fills: 0,
            grids: Default::default(),
            grid_frame: Default::default(),
            uploaded_bytes: 0,
            cut: None,
            moving: Arc::default(),
        }
    }

    pub fn uploaded_bytes(&self) -> u64 {
        self.uploaded_bytes
    }

    pub fn shift(
        &mut self,
        device: &deep_gpu::counted::Wgpu,
        queue: &wgpu::Queue,
        encoder: &mut wgpu::CommandEncoder,
        (view, size): (&wgpu::TextureView, [u32; 2]),
        by: [i32; 2],
    ) -> bool {
        let Some(margin) = self.cut else {
            return false;
        };
        let m = i64::from(margin);
        if by.iter().any(|b| i64::from(*b).abs() > m) {
            return false;
        }
        let shift = by.map(|b| b - margin as i32);
        let (rec, uploaded, grids) = (&self.rec, &self.uploaded, &self.grids);
        let sources = |s: Source| match s {
            Source::None => None,
            Source::Pixmap(i) => {
                let p = &rec.pixmaps[i as usize];
                uploaded
                    .iter()
                    .find(|u| Arc::ptr_eq(&u.0, p))
                    .map(|u| u.2.clone())
            }
            Source::External(id) => grids.bindings.get(&id).cloned(),
        };
        let fine = &mut self.fine;
        deep_gpu::alloc::outside(|| {
            fine.paint(device, queue, encoder, rec, &sources, (view, size, shift))
        });
        true
    }

    pub fn set_store(&mut self, store: Option<PathBuf>) {
        self.store = store;
    }

    pub fn set_moving(&mut self, moving: Arc<crate::formulas::Moving>) {
        self.moving = moving;
    }

    /// A frame is drawn: the images and pixmaps none of its drawings painted are let go.
    pub fn frame_ended(&mut self) {
        self.kept.get_mut().frame_ended();
        self.uploaded
            .retain_mut(|u| std::mem::replace(&mut u.3, false));
    }

    pub fn frames(&mut self) -> &mut std::collections::HashMap<String, u32> {
        &mut self.kept.get_mut().frames
    }

    /// The pixmaps the renderer has uploaded to Vello GPU's atlas so far.
    pub fn uploads(&self) -> u64 {
        self.uploads
    }

    /// #468: the fills and glyph runs its drawings have encoded so far (a glyph run counts once,
    /// however many glyphs it holds).
    pub fn fills(&self) -> u64 {
        self.fills
    }

    /// #269: what the last drawing to change a grid image did: the rows uploaded, and their times.
    pub fn grid_frame(&mut self) -> crate::grid_gpu::GridFrame {
        std::mem::take(&mut self.grid_frame)
    }

    /// #269: times each grid image's uploads and pass in the drawings from now on, or stops.
    pub fn time_grids(&mut self, device: &deep_gpu::counted::Wgpu, queue: &wgpu::Queue, on: bool) {
        self.grids.time(device, queue, on);
    }

    pub fn time_frames(&mut self, set: Option<wgpu::QuerySet>) {
        self.fine.stamps = set;
    }

    /// The format it draws into.
    pub fn format(&self) -> wgpu::TextureFormat {
        self.fine.format()
    }

    /// `marks` at zoom 1 over transparent black into `view`, `size` px, encoded on `encoder`.
    #[allow(clippy::too_many_arguments)]
    pub fn draw<'d>(
        &mut self,
        device: &deep_gpu::counted::Wgpu,
        queue: &wgpu::Queue,
        encoder: &mut wgpu::CommandEncoder,
        marks: impl IntoIterator<Item = &'d Drawn> + Clone,
        size: [u32; 2],
        view: &wgpu::TextureView,
        options: Options,
    ) -> Result<(), Value> {
        self.draw_knocking(device, queue, encoder, marks, None, size, view, options)
    }

    #[allow(clippy::too_many_arguments)]
    pub fn coverage<'d>(
        &mut self,
        device: &deep_gpu::counted::Wgpu,
        queue: &wgpu::Queue,
        encoder: &mut wgpu::CommandEncoder,
        marks: impl IntoIterator<Item = &'d Drawn> + Clone,
        knocks: &dyn Fn(&str) -> bool,
        size: [u32; 2],
        view: &wgpu::TextureView,
        options: Options,
    ) -> Result<(), Value> {
        let knocks = Some(knocks);
        self.draw_knocking(device, queue, encoder, marks, knocks, size, view, options)
    }

    #[allow(clippy::too_many_arguments)]
    fn draw_knocking<'d>(
        &mut self,
        device: &deep_gpu::counted::Wgpu,
        queue: &wgpu::Queue,
        encoder: &mut wgpu::CommandEncoder,
        marks: impl IntoIterator<Item = &'d Drawn> + Clone,
        knocks: Option<&dyn Fn(&str) -> bool>,
        size: [u32; 2],
        view: &wgpu::TextureView,
        options: Options,
    ) -> Result<(), Value> {
        if let Some(r) = refusal(marks.clone()) {
            return Err(r);
        }
        let paint = |p: &mut Painter<'_, Gpu<'_>>| match knocks {
            Some(knocks) => paint_knocking_out(p, marks, knocks, options.knocks_out_each_mark),
            None => p.marks(marks),
        };
        self.painted(device, queue, encoder, paint, size, view, options)
    }

    #[allow(clippy::too_many_arguments)]
    pub fn draw_parts(
        &mut self,
        device: &deep_gpu::counted::Wgpu,
        queue: &wgpu::Queue,
        encoder: &mut wgpu::CommandEncoder,
        parts: &[Part<'_>],
        size: [u32; 2],
        view: &wgpu::TextureView,
        options: Options,
    ) -> Result<(), Value> {
        if let Some(r) = refusal(parts.iter().flat_map(|p| p.marks)) {
            return Err(r);
        }
        if parts.is_empty() {
            return Ok(());
        }
        let paint = |p: &mut Painter<'_, Gpu<'_>>| {
            parts.iter().try_for_each(|part| {
                p.ctx.rec.part(part.holds, part.paints);
                p.marks(part.marks)
            })
        };
        let drawn = self.painted(device, queue, encoder, paint, size, view, options);
        self.cut = None;
        drawn
    }

    #[allow(clippy::too_many_arguments)]
    fn painted(
        &mut self,
        device: &deep_gpu::counted::Wgpu,
        queue: &wgpu::Queue,
        encoder: &mut wgpu::CommandEncoder,
        paint: impl FnOnce(&mut Painter<'_, Gpu<'_>>) -> Result<(), Value>,
        size: [u32; 2],
        view: &wgpu::TextureView,
        options: Options,
    ) -> Result<(), Value> {
        let margin = options.margin;
        let canvas = size.map(|n| n + 2 * margin);
        let (Ok(w), Ok(h)) = (u16::try_from(canvas[0]), u16::try_from(canvas[1])) else {
            return Err(refused("out_of_range", "size"));
        };
        self.cut = None;
        self.kept.get_mut().plant = options.plant;
        self.grids.picks_first = options.grid_picks_first;
        self.grids.keeps_previous = options.grid_keeps_previous;
        self.rec.reset(w, h);
        let gpu = Gpu {
            rec: &mut self.rec,
            device,
            encoder,
            uploaded: &mut self.uploaded,
            uploads: &mut self.uploads,
            fills: &mut self.fills,
            per_draw: options.plant == Plant::UploadsPerFrame,
            shifts_fill: options.shifts_fill,
            multiply_as_screen: options.multiply_as_screen,
            grids: &mut self.grids,
            prep: &mut self.prep,
        };
        let mut p = Painter::on(gpu);
        p.zoom = options.zoom;
        p.moving = self.moving.clone();
        p.store = self.store.as_deref();
        p.kept = Some(&self.kept);
        p.scopes
            .plant_masks(options.mask_skips_feather, options.mask_luminance_as_alpha);
        let m = f64::from(margin);
        let origin = (options.at[0] + m, options.at[1] + m);
        p.ctx
            .set_transform(Affine::translate(origin) * Affine::scale(options.zoom));
        let painted = paint(&mut p);
        let mut gpu = p.ctx;
        if gpu.per_draw {
            gpu.uploaded.clear();
        }
        gpu.upload(queue);
        let Gpu {
            rec,
            encoder,
            uploaded,
            grids,
            ..
        } = gpu;
        if painted.is_ok() {
            while rec.open_layers() > 0 {
                rec.pop_layer();
            }
            let sources = |s: Source| match s {
                Source::None => None,
                Source::Pixmap(i) => {
                    let p = &rec.pixmaps[i as usize];
                    uploaded
                        .iter()
                        .find(|u| Arc::ptr_eq(&u.0, p))
                        .map(|u| u.2.clone())
                }
                Source::External(id) => grids.bindings.get(&id).cloned(),
            };
            let fine = &mut self.fine;
            let shift = [-(margin as i32); 2];
            self.uploaded_bytes += deep_gpu::alloc::outside(|| {
                fine.render(device, queue, encoder, rec, &sources, (view, size, shift))
            });
            self.cut = Some(margin);
        }
        let did = deep_gpu::alloc::outside(|| grids.rendered());
        if did.any() {
            self.grid_frame = did;
        }
        if options.plant == Plant::UploadsPerFrame {
            self.uploaded.clear();
        }
        if options.allocates_each_frame {
            self.uploaded.reserve_exact(self.uploaded.capacity() + 1);
            self.uploaded.shrink_to_fit();
        }
        if self.store.is_none() {
            self.frame_ended();
        }
        painted
    }

    /// `marks` drawn by [`Vello2d::draw`] into a texture of its own, read back as straight RGBA.
    pub fn picture(
        &mut self,
        device: &deep_gpu::counted::Wgpu,
        queue: &wgpu::Queue,
        marks: &[&Drawn],
        size: [u32; 2],
        options: Options,
    ) -> Result<image::RgbaImage, Value> {
        let extent = wgpu::Extent3d {
            width: size[0],
            height: size[1],
            depth_or_array_layers: 1,
        };
        let texture = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("2d picture"),
            size: extent,
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: self.format(),
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
            view_formats: &[],
        });
        let view = texture.counted_view(&Default::default());
        let mut encoder = device.create_command_encoder(&Default::default());
        self.draw(
            device,
            queue,
            &mut encoder,
            marks.iter().copied(),
            size,
            &view,
            options,
        )?;
        read_back(device, queue, encoder, &texture, size, self.format())
    }
}

/// `texture` read back as straight RGBA after `encoder`'s work.
pub fn read_back(
    device: &deep_gpu::counted::Wgpu,
    queue: &wgpu::Queue,
    mut encoder: wgpu::CommandEncoder,
    texture: &wgpu::Texture,
    size: [u32; 2],
    format: wgpu::TextureFormat,
) -> Result<image::RgbaImage, Value> {
    let extent = wgpu::Extent3d {
        width: size[0],
        height: size[1],
        depth_or_array_layers: 1,
    };
    let row = (size[0] * 4).next_multiple_of(wgpu::COPY_BYTES_PER_ROW_ALIGNMENT);
    let buffer = device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("2d picture read back"),
        size: u64::from(row) * u64::from(size[1]),
        usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
        mapped_at_creation: false,
    });
    encoder.copy_texture_to_buffer(
        texture.as_image_copy(),
        wgpu::TexelCopyBufferInfo {
            buffer: &buffer,
            layout: wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(row),
                rows_per_image: None,
            },
        },
        extent,
    );
    queue.submit(
        [encoder.finish()]
            .into_iter()
            .chain(deep_gpu::readback::to_host(device)),
    );
    let (tx, rx) = std::sync::mpsc::channel();
    buffer.slice(..).map_async(wgpu::MapMode::Read, move |r| {
        let _ = tx.send(r);
    });
    let _ = deep_gpu::wait::poll(device, "gpu::read_back");
    if !matches!(rx.try_recv(), Ok(Ok(()))) {
        return Err(refused("no_read_back", "2d picture"));
    }
    let data = buffer
        .slice(..)
        .get_mapped_range()
        .map_err(|_| refused("no_read_back", "2d picture"))?;
    let bgra = format == wgpu::TextureFormat::Bgra8Unorm;
    let mut out = Vec::with_capacity((size[0] * size[1] * 4) as usize);
    for y in 0..size[1] as usize {
        let at = y * row as usize;
        for p in data[at..at + size[0] as usize * 4].as_chunks::<4>().0 {
            let (r, b) = if bgra { (p[2], p[0]) } else { (p[0], p[2]) };
            out.extend_from_slice(&straight([r, p[1], b, p[3]]));
        }
    }
    image::RgbaImage::from_raw(size[0], size[1], out)
        .ok_or_else(|| refused("not_written", "2d picture"))
}

/// A premultiplied pixel as straight alpha, as Vello CPU's pixmap gives it.
fn straight(p: [u8; 4]) -> [u8; 4] {
    let a = p[3];
    if a == 0 || a == 255 {
        return if a == 0 { [0; 4] } else { p };
    }
    let c = |v: u8| ((u16::from(v) * 255 + u16::from(a) / 2) / u16::from(a)).min(255) as u8;
    [c(p[0]), c(p[1]), c(p[2]), a]
}

#[cfg(test)]
mod tests {
    /// The version of `name` this crate resolves in Cargo.lock (#2497). The lock may hold several
    /// versions of one name.
    /// Then this crate's own entry lists the dependency with its version; with a single version it
    /// lists the bare name, and the entry of that name holds the version.
    fn resolved(name: &str) -> Option<String> {
        let lock = include_str!("../../../Cargo.lock");
        let entry = |of: &str| {
            lock.split("[[package]]")
                .find(|p| p.starts_with(&format!("\nname = \"{of}\"\n")))
        };
        let dependency = entry(env!("CARGO_PKG_NAME"))?
            .split_once("dependencies = [")?
            .1
            .split_once(']')?
            .0
            .lines()
            .map(|line| line.trim().trim_end_matches(',').trim_matches('"'))
            .find(|line| line.split(' ').next() == Some(name))?;
        let version = match dependency.split(' ').nth(1) {
            Some(version) => version,
            None => entry(name)?
                .split("version = \"")
                .nth(1)?
                .split('"')
                .next()?,
        };
        Some(version.to_string())
    }

    /// Each Vello renderer's version an answer names is the one this crate resolves.
    #[test]
    fn the_named_versions_are_the_locked_ones() {
        for (name, named) in [
            ("vello_common", super::VELLO_GPU),
            ("vello_cpu", crate::raster::VELLO_CPU),
        ] {
            let locked = resolved(name)
                .unwrap_or_else(|| panic!("Cargo.lock gives deep-marks-render no {name}"));
            assert_eq!(
                locked, named,
                "an answer names {name} {named}, but deep-marks-render resolves {name} {locked}"
            );
        }
    }

    #[test]
    fn a_grid_images_record_outlasts_a_later_drawing_that_holds_none() {
        use deep_canvas_marks::grid_image::{Drawn as Grid, Planted, Sample, MAX_ROLES};
        use deep_canvas_marks::scene::{Drawn, Fill, ImageFit, ImageSampling, Mark};
        use deep_gpu::counted::CountedView as _;
        use deep_gpu::device::{Backend, Gpu};

        let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
        let device = gpu.device();
        let (d, format) = (&device.device, wgpu::TextureFormat::Rgba8Unorm);
        let drawn = |mark| Drawn {
            mark,
            clip: None,
            scopes: Vec::new(),
        };
        let map = drawn(Mark::Image {
            item: "map".into(),
            asset: String::new(),
            bounds: [0.0, 0.0, 16.0, 16.0],
            fit: ImageFit::Fill,
            sampling: ImageSampling::Nearest,
            crop: None,
            opacity: 1.0,
            adjust: Default::default(),
            tile: None,
            turn: 0.0,
            grid: Some(std::sync::Arc::new(Grid {
                cols: 2,
                rows: 2,
                classes: vec![0; 4],
                sample: Sample::Cells,
                edge: 1.0,
                colors: [[0.0; 4]; MAX_ROLES + 1],
                planted: Planted::None,
                step: 0,
                heat: None,
            })),
        });
        let square = drawn(Mark::Rect {
            item: "square".into(),
            bounds: [20.0, 20.0, 8.0, 8.0],
            radius: 0.0,
            fill: Fill::Solid([27, 29, 34]),
        });
        let target = d.create_texture(&wgpu::TextureDescriptor {
            label: Some("target"),
            size: wgpu::Extent3d {
                width: 32,
                height: 32,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
            view_formats: &[],
        });
        let view = target.counted_view(&Default::default());
        let mut vello = super::Vello2d::new(d, format);
        for mark in [&map, &square] {
            let mut encoder = d.create_command_encoder(&Default::default());
            let options = super::Options::default();
            vello
                .draw(
                    d,
                    &device.queue,
                    &mut encoder,
                    [mark],
                    [32, 32],
                    &view,
                    options,
                )
                .expect("the mark draws");
            device.queue.submit([encoder.finish()]);
        }
        let rows = vello.grid_frame().rows;
        assert_eq!(rows.get("map"), Some(&vec![0, 1]), "{rows:?}");
        assert!(vello.grid_frame().rows.is_empty(), "a record is read once");
    }
}
