use std::sync::Arc;

use deep_text::{Shaped, PAGE, PHASES};

use crate::bands::Band;

use super::super::color::{transparent_black, Fill, Hsla};
use super::super::geometry::{px, size, Bounds, Corners, Edges, Pixels, Point};
use super::super::path::{Corner, Path};
use super::super::scene::{Paint, Primitive, RenderImage};
use super::{ContentMask, Window};

#[derive(Clone, Debug, Default, PartialEq)]
pub struct PaintQuad {
    pub bounds: Bounds<Pixels>,
    pub corner_radii: Corners<Pixels>,
    pub background: Fill,
    pub border_widths: Edges<Pixels>,
    pub border_color: Hsla,
}

impl PaintQuad {
    pub fn corner_radii(mut self, r: impl Into<Corners<Pixels>>) -> Self {
        self.corner_radii = r.into();
        self
    }

    pub fn border_widths(mut self, w: impl Into<Edges<Pixels>>) -> Self {
        self.border_widths = w.into();
        self
    }

    pub fn border_color(mut self, c: impl Into<Hsla>) -> Self {
        self.border_color = c.into();
        self
    }

    pub fn background(mut self, c: impl Into<Fill>) -> Self {
        self.background = c.into();
        self
    }
}

impl From<Pixels> for Corners<Pixels> {
    fn from(v: Pixels) -> Self {
        Corners::all(v)
    }
}

impl From<Pixels> for Edges<Pixels> {
    fn from(v: Pixels) -> Self {
        Edges::all(v)
    }
}

pub fn fill(bounds: Bounds<Pixels>, background: impl Into<Fill>) -> PaintQuad {
    PaintQuad {
        bounds,
        background: background.into(),
        ..PaintQuad::default()
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum BorderStyle {
    #[default]
    Solid,
}

pub fn quad(
    bounds: Bounds<Pixels>,
    corner_radii: impl Into<Corners<Pixels>>,
    background: impl Into<Fill>,
    border_widths: impl Into<Edges<Pixels>>,
    border_color: impl Into<Hsla>,
    _: BorderStyle,
) -> PaintQuad {
    PaintQuad {
        bounds,
        corner_radii: corner_radii.into(),
        background: background.into(),
        border_widths: border_widths.into(),
        border_color: border_color.into(),
    }
}

pub fn outline(bounds: Bounds<Pixels>, color: impl Into<Hsla>, style: BorderStyle) -> PaintQuad {
    quad(
        bounds,
        px(0.),
        transparent_black(),
        px(1.),
        color.into(),
        style,
    )
}

fn pen(at: f32) -> (i32, u8) {
    let steps = (at * f32::from(PHASES)).round() as i32;
    let whole = steps.div_euclid(i32::from(PHASES));
    (whole, (steps - whole * i32::from(PHASES)) as u8)
}

impl Window {
    fn faded(&self, color: Hsla) -> Hsla {
        color.opacity(self.opacities.last().copied().unwrap_or(1.))
    }

    fn push(&mut self, bounds: Bounds<Pixels>, paint: Paint) {
        let clip = self.content_mask().bounds;
        if !bounds.intersects(&clip) {
            return;
        }
        let band = self.bands.last().copied().unwrap_or(Band::Canvas);
        self.next.scene.push(Primitive {
            band,
            bounds,
            clip,
            paint,
            private: false,
        });
    }

    pub fn paint_private<R>(&mut self, paint: impl FnOnce(&mut Self) -> R) -> R {
        let from = self.next.scene.len();
        let out = paint(self);
        for primitive in &mut self.next.scene[from..] {
            primitive.private = true;
        }
        out
    }

    pub fn paint_quad(&mut self, quad: PaintQuad) {
        let (background, gradient) = match quad.background {
            Fill::Color(c) => (self.faded(c), None),
            Fill::LinearGradient { angle, stops } => (
                self.faded(stops[0].color),
                Some(super::super::scene::Gradient {
                    angle,
                    to: self.faded(stops[1].color),
                    from_percentage: stops[0].percentage,
                    to_percentage: stops[1].percentage,
                }),
            ),
        };
        let border_color = self.faded(quad.border_color);
        let unfilled = background.a == 0. && gradient.is_none_or(|g| g.to.a == 0.);
        if unfilled && (border_color.a == 0. || quad.border_widths == Edges::all(px(0.))) {
            return;
        }
        self.push(
            quad.bounds,
            Paint::Quad {
                background,
                gradient,
                border_color,
                border: quad.border_widths,
                radii: quad.corner_radii,
            },
        );
    }

    pub fn paint_shadows(
        &mut self,
        bounds: Bounds<Pixels>,
        radii: Corners<Pixels>,
        shadows: &[super::super::style::BoxShadow],
    ) {
        for s in shadows {
            let color = self.faded(s.color);
            let b = Bounds::new(bounds.origin + s.offset, bounds.size).dilate(s.spread_radius);
            self.push(
                b.dilate(s.blur_radius),
                Paint::Shadow {
                    color,
                    blur: s.blur_radius,
                    radii,
                },
            );
        }
    }

    pub fn paint_image(
        &mut self,
        bounds: Bounds<Pixels>,
        image_bounds: Bounds<Pixels>,
        corner_radii: Corners<Pixels>,
        data: Arc<RenderImage>,
        frame_index: usize,
        grayscale: bool,
    ) -> anyhow::Result<()> {
        anyhow::ensure!(
            frame_index < data.frame_count(),
            "the image has no frame {frame_index}"
        );
        let visible = bounds.intersect(&image_bounds);
        if visible.size.width <= px(0.) || visible.size.height <= px(0.) {
            return Ok(());
        }
        let mask = (visible != image_bounds).then_some(ContentMask { bounds: visible });
        self.with_content_mask(mask, |window| {
            window.push(
                image_bounds,
                Paint::Image {
                    image: data,
                    frame: frame_index,
                    radii: corner_radii,
                    grayscale,
                },
            )
        });
        Ok(())
    }

    pub fn paint_path(&mut self, path: Path<Pixels>, color: impl Into<Hsla>) {
        let triangles = path.triangles;
        if triangles.len() < 3 {
            return;
        }
        let color = self.faded(color.into());
        let (mut lo, mut hi) = (triangles[0].at, triangles[0].at);
        for Corner { at: p, .. } in &triangles {
            lo = Point {
                x: lo.x.min(p.x),
                y: lo.y.min(p.y),
            };
            hi = Point {
                x: hi.x.max(p.x),
                y: hi.y.max(p.y),
            };
        }
        self.push(
            Bounds::from_corners(lo, hi),
            Paint::Path {
                color,
                triangles: triangles.into(),
            },
        );
    }

    pub fn paint_surface(&mut self, bounds: Bounds<Pixels>, shown: &deep_gpu::surface::Shown) {
        self.push(
            bounds,
            Paint::Surface {
                id: shown.id(),
                view: shown.view().clone(),
            },
        );
    }

    pub fn paint_clear(&mut self, bounds: Bounds<Pixels>) {
        self.push(bounds, Paint::Clear);
    }

    pub fn paint_glyph(&mut self, bounds: Bounds<Pixels>, page: u32, uv: [f32; 4], color: Hsla) {
        let color = self.faded(color);
        if color.a > 0. {
            self.push(bounds, Paint::Glyph { color, page, uv });
        }
    }

    pub fn paint_text(&mut self, shaped: &Shaped, origin: Point<Pixels>, color: Hsla) {
        let color = self.faded(color);
        if color.a == 0. {
            return;
        }
        let scale = self.scale;
        let page = PAGE as f32;
        let mut glyphs = std::mem::take(&mut self.glyphs);
        for glyph in &shaped.glyphs {
            let (x, phase_x) = pen((origin.x.0 + glyph.x) * scale);
            let (y, phase_y) = pen((origin.y.0 + glyph.y) * scale);
            let placed = self.text.atlas.glyph_at(
                &glyph.font,
                glyph.id,
                &glyph.coords,
                glyph.size * scale,
                [phase_x, phase_y],
                glyph.skew,
            );
            match placed {
                Some(p) => glyphs.push((
                    Bounds::new(
                        Point {
                            x: px((x + p.left) as f32 / scale),
                            y: px((y + p.top) as f32 / scale),
                        },
                        size(px(p.w as f32 / scale), px(p.h as f32 / scale)),
                    ),
                    p.page,
                    [
                        p.x as f32 / page,
                        p.y as f32 / page,
                        p.w as f32 / page,
                        p.h as f32 / page,
                    ],
                )),
                None => self.text.glyphs_left_out += 1,
            }
        }
        for (bounds, page, uv) in glyphs.drain(..) {
            self.push(bounds, Paint::Glyph { color, page, uv });
        }
        self.glyphs = glyphs;
    }
}
