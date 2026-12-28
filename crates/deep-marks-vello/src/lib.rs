//! The 2D marks module's draw list in Vello CPU terms, with its f32 pipeline at the scalar SIMD
//! level, the configuration goldens and snapshots render with (technical design: Decided, The 2D
//! renderer). Both CPU renderers draw R2's marks through here: deep-canvas-render's `raster` and
//! deep-show's render-back snapshots.
//!
//! Gradients reach Vello as the OKLab ramp's sRGB-encoded stops, so Vello mixes them, premultiplied,
//! in encoded space as 2D composites. A rect mask and a frame's overflow are scissors; an alpha or
//! luminance mask renders its own paint, takes its coverage (luminance in linear light) and draws
//! its items through one mask layer; a group below opacity 1 draws through one opacity layer.
//!
//! Issue #385: everything here draws on a [`Canvas`], Vello CPU's context or Vello GPU's scene,
//! which share Vello's paint and path types. A group in a blend mode draws through one layer in
//! that mode; fills that share an edge draw through one coverage target, their union as a clip
//! with no antialiasing of their own inside it, so no seam shows what lies under the edge.
//!
//! A dash count splits each flattened sub-path into equal dashes and gaps from its start. A stroke
//! whose stops run along its length is painted from an image of its ramp: each pixel takes the
//! color at the arc length of the nearest point on the path, so the stroke has no seams where its
//! segments meet.

use deep_fonts as _;
mod fetched;
pub mod tables;

use std::sync::Arc;

use deep_canvas::color::srgb_decode;
use deep_canvas_marks::atlas::Part;
use deep_canvas_marks::grid_image::{Drawn, Planted as GridPlanted, Sample};
use deep_canvas_marks::paint::{self, Adjust, Extend, Geometry, Ramp};
use deep_canvas_marks::path::Verb;
use deep_canvas_marks::places::heat::{Cells, Heat};
use deep_canvas_marks::scene::{Blend, Fill, ImageSampling, Line, Mark, Rgb, Scope};
use vello_cpu::color::{AlphaColor, DynamicColor, Srgb};
use vello_cpu::kurbo::{Affine, BezPath, Cap, Join, PathEl, Point, Rect, Stroke};
use vello_cpu::peniko::{
    self, BlendMode, ColorStop, ColorStops, Compose, Gradient, ImageAlphaType, ImageQuality,
    ImageSampler, InterpolationAlphaSpace, Mix,
};
use vello_cpu::{
    Image, ImageSource, Level, Mask, PaintType, PixelMetadata, Pixmap, RasterizerSettings,
    RenderContext, RenderMode, RenderSettings, Resources,
};

/// What the paints, outlines and scopes here draw on: Vello CPU's context, or Vello GPU's scene.
pub trait Canvas {
    fn width(&self) -> u16;
    fn height(&self) -> u16;
    fn transform(&self) -> Affine;
    fn set_transform(&mut self, transform: Affine);
    fn set_paint(&mut self, paint: PaintType);
    fn set_paint_transform(&mut self, transform: Affine);
    fn reset_paint_transform(&mut self);
    fn set_fill_rule(&mut self, rule: peniko::Fill);
    fn set_stroke(&mut self, stroke: Stroke);
    fn fill_path(&mut self, path: &BezPath);
    fn stroke_path(&mut self, path: &BezPath);
    fn fill_rect(&mut self, rect: &Rect);
    fn push_clip_rect(&mut self, rect: &Rect);
    fn pop_clip(&mut self);
    fn push_layer(
        &mut self,
        clip: Option<&BezPath>,
        blend: Option<BlendMode>,
        opacity: Option<f32>,
        mask: Option<Mask>,
    );
    fn pop_layer(&mut self);
    fn set_aliasing_threshold(&mut self, threshold: Option<u8>);
    /// #269: the image of grid image `item`'s grid at `size` px, where the canvas rebuilds it
    /// itself (Vello GPU's, on the GPU); `None` takes the CPU's rebuild.
    fn grid_source(&mut self, _item: &str, _grid: &Drawn, _size: [u16; 2]) -> Option<ImageSource> {
        None
    }
    fn heat_source(&mut self, _item: &str, _heat: &Heat, _cells: &Cells) -> Option<ImageSource> {
        None
    }
}

fn heat(ctx: &mut impl Canvas, item: &str, heat: &Heat, bounds: [f64; 4], zoom: f64) {
    let onto = ctx.transform();
    if onto.determinant() == 0.0 {
        return;
    }
    let canvas = Rect::new(0.0, 0.0, f64::from(ctx.width()), f64::from(ctx.height()));
    let seen = onto.inverse().transform_rect_bbox(canvas);
    let shown = seen.intersect(rect(bounds));
    if shown.width() <= 0.0 || shown.height() <= 0.0 {
        return;
    }
    let corner = [shown.x0, shown.y0, shown.width(), shown.height()];
    let cells = Cells::aligned(corner, heat.cell_px / zoom);
    let [Ok(w), Ok(h)] = cells.size.map(u16::try_from) else {
        return;
    };
    let image = ctx.heat_source(item, heat, &cells).unwrap_or_else(|| {
        let meta = PixelMetadata {
            may_have_transparency: true,
            alpha_type: ImageAlphaType::AlphaPremultiplied,
        };
        ImageSource::Pixmap(Arc::new(Pixmap::from_parts(
            heat.pixels(&cells),
            w,
            h,
            meta,
        )))
    });
    let sampler = sampler(ImageSampling::Linear);
    ctx.set_paint(Image { image, sampler }.into());
    ctx.set_paint_transform(
        Affine::translate((cells.from[0], cells.from[1]))
            * Affine::scale_non_uniform(cells.side[0], cells.side[1]),
    );
    ctx.fill_rect(&shown);
    ctx.reset_paint_transform();
}

/// #269: grid image `item`'s grid drawn over `bounds` (u), one image px a device px at `zoom`:
/// rebuilt by the canvas where it rebuilds grids, else by the CPU.
pub fn grid(ctx: &mut impl Canvas, item: &str, grid: &Drawn, bounds: [f64; 4], zoom: f64) {
    if let Some((held, _)) = grid.heat.as_deref() {
        return heat(ctx, item, held, bounds, zoom);
    }
    let px = |u: f64| (u * zoom).round().clamp(1.0, f64::from(u16::MAX)) as u16;
    let cells = |n: usize| n.clamp(1, usize::from(u16::MAX)) as u16;
    let size = match grid.sample {
        Sample::Cells => [cells(grid.cols), cells(grid.rows)],
        _ => [px(bounds[2]), px(bounds[3])],
    };
    let image = match ctx.grid_source(item, grid, size) {
        Some(source) => source,
        None => {
            let pixels = grid.pixels([u32::from(size[0]), u32::from(size[1])]);
            let meta = PixelMetadata {
                may_have_transparency: true,
                alpha_type: ImageAlphaType::AlphaPremultiplied,
            };
            ImageSource::Pixmap(Arc::new(Pixmap::from_parts(pixels, size[0], size[1], meta)))
        }
    };
    let sampler = sampler(match (grid.sample, grid.planted) {
        (Sample::Cells, GridPlanted::Bilinear) => ImageSampling::Linear,
        _ => ImageSampling::Nearest,
    });
    ctx.set_paint(Image { image, sampler }.into());
    let k = [
        bounds[2] / f64::from(size[0]),
        bounds[3] / f64::from(size[1]),
    ];
    ctx.set_paint_transform(
        Affine::translate((bounds[0], bounds[1])) * Affine::scale_non_uniform(k[0], k[1]),
    );
    ctx.fill_rect(&rect(bounds));
    ctx.reset_paint_transform();
}

impl Canvas for RenderContext {
    fn width(&self) -> u16 {
        self.width()
    }
    fn height(&self) -> u16 {
        self.height()
    }
    fn transform(&self) -> Affine {
        *self.transform()
    }
    fn set_transform(&mut self, transform: Affine) {
        self.set_transform(transform);
    }
    fn set_paint(&mut self, paint: PaintType) {
        self.set_paint(paint);
    }
    fn set_paint_transform(&mut self, transform: Affine) {
        self.set_paint_transform(transform);
    }
    fn reset_paint_transform(&mut self) {
        self.reset_paint_transform();
    }
    fn set_fill_rule(&mut self, rule: peniko::Fill) {
        self.set_fill_rule(rule);
    }
    fn set_stroke(&mut self, stroke: Stroke) {
        self.set_stroke(stroke);
    }
    fn fill_path(&mut self, path: &BezPath) {
        self.fill_path(path);
    }
    fn stroke_path(&mut self, path: &BezPath) {
        self.stroke_path(path);
    }
    fn fill_rect(&mut self, rect: &Rect) {
        self.fill_rect(rect);
    }
    fn push_clip_rect(&mut self, rect: &Rect) {
        self.push_clip_rect(rect);
    }
    fn pop_clip(&mut self) {
        self.pop_clip();
    }
    fn push_layer(
        &mut self,
        clip: Option<&BezPath>,
        blend: Option<BlendMode>,
        opacity: Option<f32>,
        mask: Option<Mask>,
    ) {
        self.push_layer(clip, blend, opacity, mask, None);
    }
    fn pop_layer(&mut self) {
        self.pop_layer();
    }
    fn set_aliasing_threshold(&mut self, threshold: Option<u8>) {
        self.set_aliasing_threshold(threshold);
    }
}

/// A group's blend as Vello's: a W3C mode composited source-over, or add as Porter and Duff's
/// plus. The eleven modes only the GPU layer draws read as normal here: 2D goldens stay on Vello
/// CPU, so they're display only (Draw path: GPUI or the GPU layer).
pub fn blend_mode(blend: Blend) -> BlendMode {
    let mix = match blend {
        Blend::Normal
        | Blend::Add
        | Blend::Subtract
        | Blend::Divide
        | Blend::LinearBurn
        | Blend::LinearDodge
        | Blend::LinearLight
        | Blend::VividLight
        | Blend::PinLight
        | Blend::HardMix
        | Blend::DarkerColor
        | Blend::LighterColor
        | Blend::Dissolve => Mix::Normal,
        Blend::Multiply => Mix::Multiply,
        Blend::Screen => Mix::Screen,
        Blend::Overlay => Mix::Overlay,
        Blend::Darken => Mix::Darken,
        Blend::Lighten => Mix::Lighten,
        Blend::ColorDodge => Mix::ColorDodge,
        Blend::ColorBurn => Mix::ColorBurn,
        Blend::HardLight => Mix::HardLight,
        Blend::SoftLight => Mix::SoftLight,
        Blend::Difference => Mix::Difference,
        Blend::Exclusion => Mix::Exclusion,
        Blend::Hue => Mix::Hue,
        Blend::Saturation => Mix::Saturation,
        Blend::Color => Mix::Color,
        Blend::Luminosity => Mix::Luminosity,
    };
    let compose = if blend == Blend::Add {
        Compose::Plus
    } else {
        Compose::SrcOver
    };
    BlendMode::new(mix, compose)
}

/// Vello CPU at the scalar SIMD level on one thread, so every platform draws the same bytes.
pub fn settings() -> RenderSettings {
    RenderSettings {
        level: Level::fallback(),
        num_threads: 0,
    }
}

/// Rasterizing with the f32 pipeline.
pub fn rasterizer() -> RasterizerSettings {
    RasterizerSettings {
        render_mode: RenderMode::OptimizeQuality,
        ..RasterizerSettings::default()
    }
}

/// A level by its name: `scalar`, `neon`, or the x86 level detected (#385, #1897), on every
/// architecture.
pub fn level_name(level: Level) -> String {
    if level.is_fallback() {
        "scalar".into()
    } else {
        format!("{level:?}")
            .split('(')
            .next()
            .unwrap_or("detected")
            .to_lowercase()
    }
}

fn rgba(c: [f64; 3], alpha: f64) -> AlphaColor<Srgb> {
    AlphaColor::new([c[0] as f32, c[1] as f32, c[2] as f32, alpha as f32])
}

pub fn solid(c: Rgb) -> PaintType {
    AlphaColor::from_rgba8(c[0], c[1], c[2], 255).into()
}

/// #1966: `c` at `opacity`, as a dimmed code line's glyphs draw.
pub fn solid_at(c: Rgb, opacity: f64) -> PaintType {
    AlphaColor::from_rgba8(c[0], c[1], c[2], 255)
        .with_alpha(opacity.clamp(0.0, 1.0) as f32)
        .into()
}

/// A ramp as Vello's gradient at `opacity`, its stops already the OKLab ramp in encoded sRGB.
fn gradient(ramp: &Ramp, opacity: f64) -> PaintType {
    let p = |q: [f64; 2]| (q[0], q[1]);
    let mut g = match ramp.geometry {
        Geometry::Linear { from, to } => Gradient::new_linear(p(from), p(to)),
        Geometry::Radial {
            center,
            radius,
            focal,
        } => Gradient::new_two_point_radial(p(focal), 0.0, p(center), radius as f32),
        Geometry::Sweep { center, start, end } => Gradient::new_sweep(
            p(center),
            start.to_radians() as f32,
            end.to_radians() as f32,
        ),
        // Drawn from its image by `along`; a fill never takes it.
        Geometry::Along => {
            let (_, c, a) = ramp.stops[0];
            return rgba(c, a * opacity).into();
        }
    };
    g.extend = match ramp.extend {
        Extend::Pad => peniko::Extend::Pad,
        Extend::Repeat => peniko::Extend::Repeat,
        Extend::Reflect => peniko::Extend::Reflect,
    };
    g.interpolation_alpha_space = InterpolationAlphaSpace::Premultiplied;
    let stops: Vec<ColorStop> = finest_table(&ramp.stops)
        .iter()
        .map(|(t, c, a)| ColorStop {
            offset: *t as f32,
            color: DynamicColor::from_alpha_color(rgba(*c, a * opacity)),
        })
        .collect();
    g.stops = ColorStops::from(stops.as_slice());
    g.into()
}

/// The premultiplied mix `f` of the way from stop `a` to stop `b`, as Vello mixes between stops.
fn premixed(a: ([f64; 3], f64), b: ([f64; 3], f64), f: f64) -> ([f64; 3], f64) {
    let alpha = a.1 + (b.1 - a.1) * f;
    if alpha <= 0.0 {
        return ([0, 1, 2].map(|i| a.0[i] + (b.0[i] - a.0[i]) * f), 0.0);
    }
    let c = [0, 1, 2].map(|i| (a.0[i] * a.1 + (b.0[i] * b.1 - a.0[i] * a.1) * f) / alpha);
    (c, alpha)
}

/// Vello reads a gradient from a lookup table it sizes from the narrowest stop interval, 1,024
/// entries for these ramps and 4,096 once an interval is under 1/2,048, at ⌊t × (size − 1)⌋; at
/// 1,024 a steep ramp's step reaches 0.4 code values. One stop 1/4,096 past the first, mixed in
/// encoded sRGB as Vello mixes between stops, changes no color and gets the 4,096-entry table.
fn finest_table(stops: &[(f64, [f64; 3], f64)]) -> Vec<(f64, [f64; 3], f64)> {
    const STEP: f64 = 1.0 / 4096.0;
    let mut out = stops.to_vec();
    let narrow = stops.windows(2).any(|w| w[1].0 - w[0].0 < 2.0 * STEP);
    let Some(k) = stops.windows(2).position(|w| w[1].0 - w[0].0 >= 2.0 * STEP) else {
        return out;
    };
    if !narrow {
        let ((t0, a, x), (t1, b, y)) = (stops[k], stops[k + 1]);
        let (c, alpha) = premixed((a, x), (b, y), STEP / (t1 - t0));
        out.insert(k + 1, (t0 + STEP, c, alpha));
    }
    out
}

/// A fill's paint over `bounds`; R1's two-stop gradient runs west to east of them, in OKLab.
pub fn brush(fill: &Fill, bounds: [f64; 4]) -> PaintType {
    brush_at(fill, bounds, 1.0)
}

/// [`brush`] at `opacity`.
fn brush_at(fill: &Fill, bounds: [f64; 4], opacity: f64) -> PaintType {
    match fill {
        Fill::Solid(c) if opacity == 1.0 => solid(*c),
        Fill::Solid(c) => rgba(paint::unit(*c), opacity).into(),
        Fill::Linear { from, to, at } => {
            let [x, y, w, h] = bounds;
            gradient(
                &Ramp {
                    geometry: Geometry::Linear {
                        from: [x, y + h / 2.0],
                        to: [x + w, y + h / 2.0],
                    },
                    extend: Extend::Pad,
                    stops: paint::dense(&[(at[0], *from, 1.0), (at[1], *to, 1.0)]),
                    transform: paint::IDENTITY,
                },
                opacity,
            )
        }
        Fill::Ramp(r) => gradient(r, opacity),
    }
}

/// Sets `fill`'s paint at `opacity` over `bounds`, and the transform its gradient draws through.
fn set_brush(ctx: &mut impl Canvas, fill: &Fill, bounds: [f64; 4], opacity: f64) {
    ctx.set_paint(brush_at(fill, bounds, opacity));
    match fill {
        Fill::Ramp(r) if r.transform != paint::IDENTITY => {
            ctx.set_paint_transform(Affine::new(r.transform))
        }
        _ => ctx.reset_paint_transform(),
    }
}

/// Vello flattens curves within 0.25 px, which shaves an arc's area (about 26 u² off a quarter
/// circle of r 100); curves reach it flattened within this, in u at zoom 1.
const FLATTEN: f64 = 0.01;

/// `verbs` moved by `by`, flattened for `zoom`.
pub fn bez(verbs: &[Verb], by: [f64; 2], zoom: f64) -> BezPath {
    let m = |p: [f64; 2]| (p[0] + by[0], p[1] + by[1]);
    let mut path = BezPath::new();
    for v in verbs {
        match *v {
            Verb::Move(p) => path.move_to(m(p)),
            Verb::Line(p) => path.line_to(m(p)),
            Verb::Quad(a, b) => path.quad_to(m(a), m(b)),
            Verb::Cubic(a, b, c) => path.curve_to(m(a), m(b), m(c)),
            Verb::Close => path.close_path(),
        }
    }
    // A line that goes nowhere, as flattening leaves where one curve meets the next or a
    // rounding apart at a curve's end, has no direction a stroke's join can read: dropped, so a
    // miter can't spike from it (#160).
    let mut flat = BezPath::new();
    let mut at: Option<Point> = None;
    vello_cpu::kurbo::flatten(&path, FLATTEN / zoom, |e| {
        if let (PathEl::LineTo(p), Some(q)) = (e, at) {
            if p.distance(q) <= 1e-9 {
                return;
            }
        }
        at = match e {
            PathEl::ClosePath => None,
            _ => e.end_point(),
        };
        flat.push(e);
    });
    flat
}

pub fn rect(b: [f64; 4]) -> Rect {
    Rect::new(b[0], b[1], b[0] + b[2], b[1] + b[3])
}

pub fn pixel_text(ctx: &mut impl Canvas, mark: &Mark) {
    let Mark::Text {
        spec,
        origin,
        color,
        ..
    } = mark
    else {
        return;
    };
    let Some((font, scale)) = spec.pixel() else {
        return;
    };
    let at = ctx.transform();
    ctx.set_transform(Affine::IDENTITY);
    ctx.set_paint(solid(*color));
    for [c, r] in font.cells(&spec.text) {
        let corner = |k: u32| {
            let [x, y] = [c, r].map(|v| f64::from(v + k) * scale);
            let p = at * Point::new(origin[0] + x, origin[1] + y);
            Point::new(p.x.round(), p.y.round())
        };
        ctx.fill_rect(&Rect::from_points(corner(0), corner(1)));
    }
    ctx.set_transform(at);
}

/// Strokes as SVG draws them by default: butt caps and miter joins with a limit of 4.
pub fn stroke(width: f64) -> Stroke {
    Stroke::new(width)
        .with_caps(Cap::Butt)
        .with_join(Join::Miter)
        .with_miter_limit(4.0)
}

/// An outline (`Mark::Shape`): its fill, then its stroke, each a paint over the outline's box at
/// its opacity; a stroke dashed by its count, and painted along its length when its stops are.
pub fn shape(
    ctx: &mut impl Canvas,
    verbs: &[Verb],
    fill: Option<&(Fill, f64)>,
    line: Option<&Line>,
    zoom: f64,
) {
    use vello_cpu::kurbo::Shape;
    let path = bez(verbs, [0.0, 0.0], zoom);
    let b = path.bounding_box();
    let bounds = [b.x0, b.y0, b.width(), b.height()];
    if let Some((f, opacity)) = fill {
        set_brush(ctx, f, bounds, *opacity);
        ctx.fill_path(&path);
    }
    if let Some(l) = line {
        match &l.paint {
            Fill::Ramp(r) if r.geometry == Geometry::Along => {
                along(ctx, &path, r, l.opacity, l.width)
            }
            f => set_brush(ctx, f, bounds, l.opacity),
        }
        if let Some(profile) = &l.profile {
            profiled(ctx, &path, l, profile, zoom);
            ctx.reset_paint_transform();
            return;
        }
        ctx.set_stroke(stroke(l.width));
        match l.dashes {
            Some(n) => ctx.stroke_path(&dash(&path, n)),
            None => ctx.stroke_path(&path),
        }
    }
    ctx.reset_paint_transform();
}

/// Issue #160: a stroke whose width follows its profile along its length (Paint: taper and
/// wave; a hand-drawn stroke's per-point widths). The flattened path's points each take the
/// width at their arc length, and the stroke draws as the filled outline those widths sweep,
/// its joins mitred within the stroke's limit; a run whose width falls under 1 device px draws
/// at 1 px with its alpha scaled by its width, as a hairline stroke does.
fn profiled(
    ctx: &mut impl Canvas,
    path: &BezPath,
    line: &Line,
    profile: &paint::Profile,
    zoom: f64,
) {
    let subs = subpaths(path);
    let total: f64 = subs
        .iter()
        .flat_map(|(points, _)| points.windows(2).map(|w| w[0].distance(w[1])))
        .sum();
    if total <= 0.0 {
        return;
    }
    let thin = 1.0 / zoom;
    // The width is sampled every device pixel along each straight run, so a long segment follows
    // its profile rather than its ends alone.
    let step = thin;
    let subs: Vec<(Vec<Point>, bool)> = subs
        .into_iter()
        .map(|(points, closed)| {
            let mut fine = Vec::with_capacity(points.len());
            for (i, p) in points.iter().enumerate() {
                if i > 0 {
                    let a = points[i - 1];
                    let pieces = ((a.distance(*p) / step).ceil() as usize).max(1);
                    for k in 1..pieces {
                        fine.push(a.lerp(*p, k as f64 / pieces as f64));
                    }
                }
                fine.push(*p);
            }
            (fine, closed)
        })
        .collect();
    let mut at = 0.0;
    for (points, closed) in &subs {
        let n = points.len();
        if n < 2 {
            continue;
        }
        // Each point's arc length and width.
        let mut s = Vec::with_capacity(n);
        let mut w = Vec::with_capacity(n);
        for (i, p) in points.iter().enumerate() {
            if i > 0 {
                at += points[i - 1].distance(*p);
            }
            s.push(at);
            w.push(profile.width(line.width, at, total, i + 1 == n));
        }
        // Runs of segments wide enough to outline, and thin ones stroked as hairlines.
        let mut i = 0;
        while i + 1 < n {
            let wide = |k: usize| (w[k] + w[k + 1]) / 2.0 >= thin;
            let start = i;
            let is_wide = wide(i);
            while i + 1 < n && wide(i) == is_wide {
                i += 1;
            }
            let run = &points[start..=i];
            let widths = &w[start..=i];
            if is_wide {
                let outline = sweep(run, widths, *closed && start == 0 && i + 1 == n);
                ctx.fill_path(&outline);
            } else {
                for k in 0..run.len() - 1 {
                    let mut seg = BezPath::new();
                    seg.move_to(run[k]);
                    seg.line_to(run[k + 1]);
                    ctx.set_stroke(stroke(((widths[k] + widths[k + 1]) / 2.0).max(1e-6)));
                    ctx.stroke_path(&seg);
                }
            }
        }
    }
}

/// The outline a polyline sweeps with a width at each point: the left edge forward, the right
/// edge back, each vertex offset along the mitred normal (bevelled past a limit of 4, as the
/// stroke's joins are).
fn sweep(points: &[Point], widths: &[f64], closed: bool) -> BezPath {
    let n = points.len();
    let dir = |i: usize| -> Option<vello_cpu::kurbo::Vec2> {
        let d = points[(i + 1) % n] - points[i];
        (d.hypot() > 0.0).then(|| d / d.hypot())
    };
    let mut left = Vec::with_capacity(n);
    let mut right = Vec::with_capacity(n);
    let count = if closed { n - 1 } else { n };
    for i in 0..count {
        let before = if i > 0 {
            dir(i - 1)
        } else if closed {
            dir(n - 2)
        } else {
            None
        };
        let after = if i + 1 < n { dir(i) } else { None };
        let d = match (before, after) {
            (Some(a), Some(b)) => {
                let m = a + b;
                if m.hypot() > 1e-9 {
                    m / m.hypot()
                } else {
                    a
                }
            }
            (Some(a), None) | (None, Some(a)) => a,
            (None, None) => continue,
        };
        let normal = vello_cpu::kurbo::Vec2::new(d.y, -d.x);
        // The miter reach: half the width over the cosine of the half turn, within the limit.
        let reach = match (before, after) {
            (Some(a), Some(b)) => {
                let cos_half = ((a.dot(b) + 1.0) / 2.0).max(0.0).sqrt();
                (1.0 / cos_half.max(1e-9)).min(4.0)
            }
            _ => 1.0,
        };
        let h = widths[i] / 2.0 * reach;
        left.push(points[i] + normal * h);
        right.push(points[i] - normal * h);
    }
    let mut out = BezPath::new();
    if left.is_empty() {
        return out;
    }
    out.move_to(left[0]);
    for p in &left[1..] {
        out.line_to(*p);
    }
    if closed {
        out.close_path();
        out.move_to(right[0]);
        for p in &right[1..] {
            out.line_to(*p);
        }
        out.close_path();
    } else {
        for p in right.iter().rev() {
            out.line_to(*p);
        }
        out.close_path();
    }
    out
}

/// A flattened path's sub-paths as their points and whether each closes; a closed one ends on its
/// first point again.
fn subpaths(path: &BezPath) -> Vec<(Vec<Point>, bool)> {
    let mut out: Vec<(Vec<Point>, bool)> = Vec::new();
    for el in path.elements() {
        match *el {
            PathEl::MoveTo(p) => out.push((vec![p], false)),
            PathEl::LineTo(p) | PathEl::QuadTo(_, p) | PathEl::CurveTo(_, _, p) => {
                if let Some((points, _)) = out.last_mut() {
                    points.push(p);
                }
            }
            PathEl::ClosePath => {
                if let Some((points, closed)) = out.last_mut() {
                    if points.first() != points.last() {
                        points.push(points[0]);
                    }
                    *closed = true;
                }
            }
        }
    }
    out
}

/// Each sub-path of the flattened `path` as `n` equal dashes with equal gaps between them, from its
/// start (Paint: dash `count`): a closed sub-path holds as many gaps as dashes, an open one one
/// fewer.
fn dash(path: &BezPath, n: u16) -> BezPath {
    let mut out = BezPath::new();
    for (points, closed) in subpaths(path) {
        // The arc length at each point.
        let mut at = vec![0.0];
        for w in points.windows(2) {
            at.push(at[at.len() - 1] + w[0].distance(w[1]));
        }
        let total = at[at.len() - 1];
        if total <= 0.0 {
            continue;
        }
        let k = f64::from(n);
        let (dash, period) = match (closed, n) {
            (true, _) => (total / (2.0 * k), total / k),
            (false, 1) => (total, total),
            (false, _) => (total / (2.0 * k - 1.0), 2.0 * total / (2.0 * k - 1.0)),
        };
        let point = |s: f64| {
            let i = at.partition_point(|a| *a <= s).clamp(1, points.len() - 1);
            let (a, b) = (points[i - 1], points[i]);
            let span = at[i] - at[i - 1];
            let f = if span > 0.0 {
                (s - at[i - 1]) / span
            } else {
                0.0
            };
            a.lerp(b, f.clamp(0.0, 1.0))
        };
        for d in 0..n {
            let s0 = f64::from(d) * period;
            let s1 = (s0 + dash).min(total);
            out.move_to(point(s0));
            // `at` never decreases, so the points inside the dash are one run of it.
            let first = at.partition_point(|s| *s <= s0);
            for (p, _) in points[first..]
                .iter()
                .zip(&at[first..])
                .take_while(|(_, s)| **s < s1)
            {
                out.line_to(*p);
            }
            out.line_to(point(s1));
        }
    }
    out
}

/// Paints the stroke of the flattened `path`, `width` u wide, from an image of `ramp` along its
/// length at `opacity`: each device pixel near the path takes the ramp at the arc length (from the
/// path's start, across its sub-paths) of the nearest point on it.
fn along(ctx: &mut impl Canvas, path: &BezPath, ramp: &Ramp, opacity: f64, width: f64) {
    let device = ctx.transform();
    // The segments in device pixels, with the arc length each starts at.
    let mut segments: Vec<(Point, Point, f64)> = Vec::new();
    let mut total = 0.0;
    for (points, _) in subpaths(path) {
        for w in points.windows(2) {
            let (a, b) = (device * w[0], device * w[1]);
            segments.push((a, b, total));
            total += a.distance(b);
        }
    }
    // A miter join reaches at most 4 half-widths out, and antialiasing a pixel more.
    let reach = width * device.determinant().abs().sqrt() * 2.0 + 2.0;
    let (cw, ch) = (f64::from(ctx.width()), f64::from(ctx.height()));
    let clamp = |v: f64, hi: f64| v.clamp(0.0, hi) as usize;
    let around = |a: Point, b: Point| {
        (
            clamp((a.x.min(b.x) - reach).floor(), cw),
            clamp((a.y.min(b.y) - reach).floor(), ch),
            clamp((a.x.max(b.x) + reach).ceil(), cw),
            clamp((a.y.max(b.y) + reach).ceil(), ch),
        )
    };
    let (mut x0, mut y0, mut x1, mut y1) = (usize::MAX, usize::MAX, 0, 0);
    for (a, b, _) in &segments {
        let (ax, ay, bx, by) = around(*a, *b);
        (x0, y0, x1, y1) = (x0.min(ax), y0.min(ay), x1.max(bx), y1.max(by));
    }
    if x1 <= x0 || y1 <= y0 || total <= 0.0 {
        ctx.set_paint(AlphaColor::<Srgb>::TRANSPARENT.into());
        return;
    }
    let (w, h) = (x1 - x0, y1 - y0);
    // Each pixel's squared distance to the path and the arc length of its nearest point.
    let mut nearest = vec![(f64::INFINITY, 0.0); w * h];
    for (a, b, s0) in &segments {
        let d = *b - *a;
        let (len2, len) = (d.hypot2(), d.hypot());
        let (ax, ay, bx, by) = around(*a, *b);
        for py in ay..by {
            for px in ax..bx {
                let c = Point::new(px as f64 + 0.5, py as f64 + 0.5);
                let u = if len2 > 0.0 {
                    ((c - *a).dot(d) / len2).clamp(0.0, 1.0)
                } else {
                    0.0
                };
                let dist = (c - (*a + d * u)).hypot2();
                let slot = &mut nearest[(py - y0) * w + (px - x0)];
                if dist < slot.0 {
                    *slot = (dist, s0 + u * len);
                }
            }
        }
    }
    // The ramp in 4,096 steps, mixed between its stops as a gradient's are.
    const STEPS: usize = 4096;
    let stops = &ramp.stops;
    let table: Vec<[u8; 4]> = (0..STEPS)
        .map(|i| {
            let t = i as f64 / (STEPS - 1) as f64;
            let k = stops
                .partition_point(|s| s.0 <= t)
                .clamp(1, stops.len() - 1);
            let ((t0, a, x), (t1, b, y)) = (stops[k - 1], stops[k]);
            let f = if t1 > t0 {
                ((t - t0) / (t1 - t0)).clamp(0.0, 1.0)
            } else {
                1.0
            };
            let (c, alpha) = premixed((a, x), (b, y), f);
            let alpha = alpha * opacity;
            let byte = |v: f64| (v * 255.0).round().clamp(0.0, 255.0) as u8;
            [
                byte(c[0] * alpha),
                byte(c[1] * alpha),
                byte(c[2] * alpha),
                byte(alpha),
            ]
        })
        .collect();
    let mut bytes = Vec::with_capacity(w * h * 4);
    for (dist, s) in nearest {
        if !dist.is_finite() {
            bytes.extend_from_slice(&[0, 0, 0, 0]);
            continue;
        }
        let t = s / total;
        let t = match ramp.extend {
            Extend::Pad => t.clamp(0.0, 1.0),
            Extend::Repeat => t.rem_euclid(1.0),
            Extend::Reflect => 1.0 - (t.rem_euclid(2.0) - 1.0).abs(),
        };
        bytes.extend_from_slice(&table[(t * (STEPS - 1) as f64).round() as usize]);
    }
    let image = Pixmap::from_parts(
        bytes,
        w as u16,
        h as u16,
        PixelMetadata {
            may_have_transparency: true,
            alpha_type: ImageAlphaType::AlphaPremultiplied,
        },
    );
    ctx.set_paint(
        Image {
            image: ImageSource::Pixmap(Arc::new(image)),
            sampler: ImageSampler {
                quality: ImageQuality::Low,
                ..ImageSampler::default()
            },
        }
        .into(),
    );
    ctx.set_paint_transform(device.inverse() * Affine::translate((x0 as f64, y0 as f64)));
}

/// The sampler an image's `sampling` names: nearest, bilinear or bicubic.
pub fn sampler(sampling: ImageSampling) -> ImageSampler {
    ImageSampler {
        quality: match sampling {
            ImageSampling::Nearest => ImageQuality::Low,
            ImageSampling::Linear => ImageQuality::Medium,
            ImageSampling::Cubic => ImageQuality::High,
        },
        ..ImageSampler::default()
    }
}

const LAP: f64 = 0.75;

fn edges_met(at: Affine, met: [bool; 4], mut edges: [f64; 4]) -> [f64; 4] {
    let [a, b, c, d, e, f] = at.as_coeffs();
    let none = |of: f64, beside: f64| of.abs() <= beside.abs() * 1e-6;
    let upright = none(b, a) && none(c, d);
    let quarter = none(a, b) && none(d, c);
    for (k, edge) in edges.iter_mut().enumerate().filter(|(k, _)| met[*k]) {
        let axis = k % 2;
        if upright || quarter {
            let (scale, from) = match upright {
                true => [(a, e), (d, f)][axis],
                false => [(b, f), (c, e)][axis],
            };
            if scale.is_normal() {
                *edge = ((scale * *edge + from + 0.5001).floor() - from) / scale;
            }
        } else {
            let lap = LAP / [a.hypot(b), c.hypot(d)][axis].max(1e-9);
            *edge += if k < 2 { -lap } else { lap };
        }
    }
    edges
}

/// The pixels `[x, y, w, h]` of `pixmap` drawn at `to`, inside the part's rect: once, cut at its
/// edges as a cover image is, or, along each axis the part repeats, again and again across it,
/// the last copy cut at its end (#2039: a nine-part frame's tiled edges and centre).
pub fn image_at(
    ctx: &mut impl Canvas,
    pixmap: Arc<Pixmap>,
    sampler: ImageSampler,
    [cx, cy, cw, ch]: [f64; 4],
    [x, y, w, h]: [f64; 4],
    part: &Part,
) {
    let (repeat, [bx, by, bw, bh]) = (part.repeat, part.over);
    let extend = |again| match again {
        true => peniko::Extend::Repeat,
        false => peniko::Extend::Pad,
    };
    ctx.set_paint(
        Image {
            image: ImageSource::Pixmap(pixmap),
            sampler: ImageSampler {
                x_extend: extend(repeat[0]),
                y_extend: extend(repeat[1]),
                ..sampler
            },
        }
        .into(),
    );
    ctx.set_paint_transform(
        Affine::translate((x, y))
            * Affine::scale_non_uniform(w / cw.max(1e-9), h / ch.max(1e-9))
            * Affine::translate((-cx, -cy)),
    );
    let along = |again, at: f64, len: f64, from: f64, span: f64| match again {
        true => (from, from + span),
        false => (at.max(from), (at + len).min(from + span)),
    };
    let ((x0, x1), (y0, y1)) = (
        along(repeat[0], x, w, bx, bw),
        along(repeat[1], y, h, by, bh),
    );
    let [x0, y0, x1, y1] = edges_met(ctx.transform(), part.met, [x0, y0, x1, y1]);
    if x1 > x0 && y1 > y0 {
        ctx.fill_rect(&Rect::new(x0, y0, x1, y1));
    }
    ctx.reset_paint_transform();
}

/// An image's straight RGBA pixels resampled to `to` pixels by `sampling` as Vello CPU draws it
/// at that size, for a path whose own sampler can't be set per draw.
pub fn resample(rgba: Vec<u8>, size: [u16; 2], sampling: ImageSampling, to: [u16; 2]) -> Vec<u8> {
    let source = image(rgba, size, 1.0, &Adjust::default());
    let mut ctx = RenderContext::new_with(to[0], to[1], settings());
    ctx.set_paint(Image {
        image: ImageSource::Pixmap(Arc::new(source)),
        sampler: sampler(sampling),
    });
    ctx.set_paint_transform(Affine::scale_non_uniform(
        f64::from(to[0]) / f64::from(size[0]),
        f64::from(to[1]) / f64::from(size[1]),
    ));
    ctx.fill_rect(&Rect::new(0.0, 0.0, f64::from(to[0]), f64::from(to[1])));
    let mut out = Pixmap::new(to[0], to[1]);
    ctx.render_with(&mut out, &mut Resources::new(), rasterizer());
    out.take_rgba8(ImageAlphaType::Alpha)
}

/// An image's straight RGBA pixels of `size` px drawn as a canonical render draws them: fitted to
/// `to` and cut at `clip` (device px from the picture's corner), with partial coverage at a
/// fractional edge, into an `out` px picture of straight RGBA. A path that draws only on whole
/// pixels draws this 1:1 and gets the canonical pixels (#1486).
pub fn placed(
    rgba: Vec<u8>,
    size: [u16; 2],
    sampling: ImageSampling,
    (to, clip): ([f64; 4], [f64; 4]),
    out: [u16; 2],
) -> Vec<u8> {
    let source = image(rgba, size, 1.0, &Adjust::default());
    let mut ctx = RenderContext::new_with(out[0], out[1], settings());
    ctx.set_paint(Image {
        image: ImageSource::Pixmap(Arc::new(source)),
        sampler: sampler(sampling),
    });
    ctx.set_paint_transform(
        Affine::translate((to[0], to[1]))
            * Affine::scale_non_uniform(to[2] / f64::from(size[0]), to[3] / f64::from(size[1])),
    );
    ctx.fill_rect(&Rect::new(
        clip[0],
        clip[1],
        clip[0] + clip[2],
        clip[1] + clip[3],
    ));
    let mut pixmap = Pixmap::new(out[0], out[1]);
    ctx.render_with(&mut pixmap, &mut Resources::new(), rasterizer());
    pixmap.take_rgba8(ImageAlphaType::Alpha)
}

/// An image's straight RGBA pixels, adjusted and at `opacity`, as Vello's premultiplied pixmap.
pub fn image(rgba: Vec<u8>, size: [u16; 2], opacity: f64, adjust: &Adjust) -> Pixmap {
    let mut bytes = rgba;
    for px in bytes.as_chunks_mut::<4>().0 {
        let c = adjust.color(paint::unit([px[0], px[1], px[2]]));
        let a = f64::from(px[3]) / 255.0 * opacity;
        for k in 0..3 {
            px[k] = (c[k] * a * 255.0).round().clamp(0.0, 255.0) as u8;
        }
        px[3] = (a * 255.0).round() as u8;
    }
    Pixmap::from_parts(
        bytes,
        size[0],
        size[1],
        PixelMetadata {
            may_have_transparency: true,
            alpha_type: ImageAlphaType::AlphaPremultiplied,
        },
    )
}

/// How an open scope closes.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Close {
    Clip,
    Layer,
    /// A coverage target, whose fills drew with no antialiasing of their own.
    Cover,
}

/// The scopes open while a frame draws, so each run of marks inside one scope draws through it
/// once.
#[derive(Default)]
pub struct Scopes {
    /// Open now, outermost first: (item, how it closes).
    open: Vec<(String, Close)>,
    /// The offscreen passes the frame drew through: two per soft mask (its own paint's and the
    /// layer its items draw through), one per opacity or blend layer and coverage target, none
    /// for a scissor.
    pub offscreen: u32,
    /// #373 AC6's wrong program: a luminance mask that reads encoded luma.
    encoded_luma: bool,
    skips_feather: bool,
    luminance_as_alpha: bool,
}

impl Scopes {
    /// No scope open; `encoded_luma` plants #373 AC6's wrong program.
    pub fn new(encoded_luma: bool) -> Self {
        Scopes {
            encoded_luma,
            ..Scopes::default()
        }
    }

    pub fn plant_masks(&mut self, skips_feather: bool, luminance_as_alpha: bool) {
        self.skips_feather = skips_feather;
        self.luminance_as_alpha = luminance_as_alpha;
    }

    /// Closes the scopes the next mark isn't in and opens those it is, at the context's current
    /// transform; `&[]` closes them all.
    pub fn enter(&mut self, ctx: &mut impl Canvas, resources: &mut Resources, scopes: &[Scope]) {
        let keep = self
            .open
            .iter()
            .zip(scopes)
            .take_while(|((id, _), s)| id == s.item())
            .count();
        while self.open.len() > keep {
            match self.open.pop() {
                Some((_, Close::Layer)) => ctx.pop_layer(),
                Some((_, Close::Cover)) => {
                    ctx.set_aliasing_threshold(None);
                    ctx.pop_layer();
                }
                _ => ctx.pop_clip(),
            }
        }
        for s in &scopes[keep..] {
            let close = match s {
                Scope::Clip {
                    rect: r, radius, ..
                } if *radius > 0.0 => {
                    use vello_cpu::kurbo::Shape;
                    let shape = vello_cpu::kurbo::RoundedRect::from_rect(rect(*r), *radius);
                    ctx.push_layer(Some(&shape.to_path(FLATTEN)), None, None, None);
                    self.offscreen += 1;
                    Close::Layer
                }
                Scope::Clip { rect: r, .. } => {
                    ctx.push_clip_rect(&rect(*r));
                    Close::Clip
                }
                Scope::Mask {
                    rect: r,
                    luminance,
                    fill,
                    feather,
                    ..
                } => {
                    let mask = self.mask(&*ctx, resources, *r, *luminance, fill, *feather);
                    ctx.push_layer(None, None, None, Some(mask));
                    self.offscreen += 2;
                    Close::Layer
                }
                Scope::Opacity { alpha, blend, .. } => {
                    let mode = blend.filter(|b| *b != Blend::Normal).map(blend_mode);
                    ctx.push_layer(None, mode, Some(*alpha as f32), None);
                    self.offscreen += 1;
                    Close::Layer
                }
                // A matte reads another item's pixels, which only the GPU layer's compositor takes.
                Scope::Matte { .. } => {
                    ctx.push_layer(None, None, None, None);
                    self.offscreen += 1;
                    Close::Layer
                }
                Scope::Shape { verbs, .. } => {
                    ctx.push_layer(Some(&bez(verbs, [0.0, 0.0], 1.0)), None, None, None);
                    self.offscreen += 1;
                    Close::Layer
                }
                Scope::Cover { verbs, .. } => {
                    ctx.push_layer(Some(&bez(verbs, [0.0, 0.0], 1.0)), None, None, None);
                    // Any pixel a fill covers at all takes its paint whole, so the fills that
                    // meet at a point fill it and the clip's edge antialiases the union alone.
                    ctx.set_aliasing_threshold(Some(0));
                    self.offscreen += 1;
                    Close::Cover
                }
            };
            self.open.push((s.item().to_string(), close));
        }
    }

    /// A soft mask's coverage over the frame: its paint over its rect, as alpha or as linear-light
    /// luminance (Rec. 709 weights), and nothing outside the rect; a feathered one's coverage
    /// ramps from 0 to 1 over `feather` u centred on the rect's edges.
    fn mask(
        &self,
        on: &impl Canvas,
        resources: &mut Resources,
        rect_u: [f64; 4],
        luminance: bool,
        fill: &Fill,
        feather: f64,
    ) -> Mask {
        let feather = if self.skips_feather { 0.0 } else { feather };
        let luminance = luminance && !self.luminance_as_alpha;
        let (w, h) = (on.width(), on.height());
        let mut ctx = RenderContext::new_with(w, h, settings());
        ctx.set_transform(on.transform());
        ctx.set_paint(brush(fill, rect_u));
        if feather > 0.0 {
            // The rect grown by half the feather, its coverage ramped below.
            let h = feather / 2.0;
            let [x, y, w, hh] = rect_u;
            ctx.fill_rect(&rect([x - h, y - h, w + feather, hh + feather]));
        } else {
            ctx.fill_rect(&rect(rect_u));
        }
        let mut pixmap = Pixmap::new(w, h);
        ctx.render_with(&mut pixmap, resources, rasterizer());
        // Device px per u, and the rect in device px, for the feather's ramp.
        let t = on.transform();
        let scale = t.determinant().abs().sqrt();
        let r = t.transform_rect_bbox(rect(rect_u));
        let ramp = |v: f64, lo: f64, hi: f64| {
            let f = feather * scale;
            (((v - lo) / f + 0.5).min((hi - v) / f + 0.5)).clamp(0.0, 1.0)
        };
        let data = pixmap
            .data()
            .iter()
            .enumerate()
            .map(|(i, p)| {
                if feather > 0.0 {
                    let (px, py) = ((i % w as usize) as f64 + 0.5, (i / w as usize) as f64 + 0.5);
                    let cover = ramp(px, r.x0, r.x1) * ramp(py, r.y0, r.y1);
                    return (f64::from(p.a) * cover).round() as u8;
                }
                let a = f64::from(p.a) / 255.0;
                if !luminance || a == 0.0 {
                    return p.a;
                }
                let c = [p.r, p.g, p.b].map(|v| f64::from(v) / 255.0 / a);
                let lin = |v: f64| if self.encoded_luma { v } else { srgb_decode(v) };
                let y = 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
                (y * a * 255.0).round().clamp(0.0, 255.0) as u8
            })
            .collect();
        Mask::from_parts(data, w, h)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Each dash of `path` as its start and end point.
    fn dashes(path: &BezPath) -> Vec<(Point, Point)> {
        subpaths(path)
            .iter()
            .map(|(p, _)| (p[0], p[p.len() - 1]))
            .collect()
    }

    #[test]
    fn an_open_sub_path_holds_its_dash_count_with_one_gap_fewer() {
        // An open L, 100 u then 50 u: 3 dashes and 2 gaps, each 30 u along it.
        let mut path = BezPath::new();
        path.move_to((0.0, 0.0));
        path.line_to((100.0, 0.0));
        path.line_to((100.0, 50.0));
        let got = dashes(&dash(&path, 3));
        let want = [
            ((0.0, 0.0), (30.0, 0.0)),
            ((60.0, 0.0), (90.0, 0.0)),
            ((100.0, 20.0), (100.0, 50.0)),
        ];
        assert_eq!(got.len(), 3);
        for ((a, b), (x, y)) in got.iter().zip(want) {
            assert!(a.distance(Point::from(x)) < 1e-9 && b.distance(Point::from(y)) < 1e-9);
        }
        // A dash across the bend keeps the corner.
        let one = dash(&path, 1);
        assert_eq!(subpaths(&one)[0].0.len(), 3, "M, the corner, the end");
    }
    #[test]
    fn a_flattened_path_holds_no_zero_length_line() {
        // #160: the loader's trim at 0.83 s, as the path frame reports it. Flattening its last
        // curve ended on a line 3e-14 u long, whose direction is noise; stroked with miter joins it
        // drew a wedge past the butt end. No line of the flattened path may be that short.
        let verbs = vec![
            Verb::Move([50.70563658393808, 160.00529103660958]),
            Verb::Cubic(
                [43.89693938174226, 148.23716069652875],
                [40.0, 134.57366983056266],
                [40.0, 120.0],
            ),
            Verb::Cubic([40.0, 75.81722], [75.81722, 40.0], [120.0, 40.0]),
            Verb::Cubic([164.18278, 40.0], [200.0, 75.81722], [200.0, 120.0]),
            Verb::Cubic(
                [200.0, 136.07247109425282],
                [195.26029726471032, 151.03792529511662],
                [187.10236224457452, 163.57489215214784],
            ),
        ];
        let flat = bez(&verbs, [0.0, 0.0], 2.0);
        let mut last = None;
        for e in flat.elements() {
            if let (Some(p), Some(q)) = (last, e.end_point()) {
                if matches!(e, PathEl::LineTo(_)) {
                    assert!(Point::distance(p, q) > 1e-9, "a line from {p:?} to {q:?}");
                }
            }
            last = e.end_point();
        }
    }
}
