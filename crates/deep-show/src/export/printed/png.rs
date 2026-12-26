use std::sync::Arc;

use deep_canvas_export::printed::{MITER_LIMIT, MM_PER_INCH};
use deep_canvas_marks::path::Verb;
use deep_marks_vello::{image as pixmap_of, rasterizer, settings};
use vello_cpu::color::{AlphaColor, Srgb};
use vello_cpu::kurbo::{Affine, BezPath, Cap, Join, Rect, Stroke};
use vello_cpu::peniko::{Fill as Rule, ImageAlphaType, ImageQuality, ImageSampler};
use vello_cpu::{Image, ImageSource, Pixmap, RenderContext, Resources};

use super::{Laid, Page};

fn bez(verbs: &[Verb]) -> BezPath {
    let mut p = BezPath::new();
    for v in verbs {
        match *v {
            Verb::Move(a) => p.move_to((a[0], a[1])),
            Verb::Line(a) => p.line_to((a[0], a[1])),
            Verb::Quad(c, a) => p.quad_to((c[0], c[1]), (a[0], a[1])),
            Verb::Cubic(b, c, a) => p.curve_to((b[0], b[1]), (c[0], c[1]), (a[0], a[1])),
            Verb::Close => p.close_path(),
        }
    }
    p
}

fn color(c: [u8; 3], a: f64) -> AlphaColor<Srgb> {
    AlphaColor::from_rgba8(c[0], c[1], c[2], (a.clamp(0.0, 1.0) * 255.0).round() as u8)
}

pub(super) fn raster(page: &Page, pixels: [u32; 2]) -> Vec<u8> {
    let (w, h) = (pixels[0] as u16, pixels[1] as u16);
    let mut ctx = RenderContext::new_with(w, h, settings());
    ctx.set_paint(color([255; 3], 1.0));
    ctx.fill_rect(&Rect::new(0.0, 0.0, f64::from(w), f64::from(h)));
    let scale = [f64::from(w) / page.size[0], f64::from(h) / page.size[1]];
    let at = Affine::scale_non_uniform(scale[0], scale[1]);
    for laid in &page.laid {
        let clip = match laid {
            Laid::Fill { clip, .. } | Laid::Stroke { clip, .. } | Laid::Image { clip, .. } => *clip,
        };
        ctx.set_transform(at);
        if let Some([x, y, cw, ch]) = clip {
            ctx.push_clip_rect(&Rect::new(x, y, x + cw, y + ch));
        }
        match laid {
            Laid::Fill {
                verbs,
                color: c,
                alpha,
                even_odd,
                touches,
                ..
            } => {
                ctx.set_fill_rule(if *even_odd {
                    Rule::EvenOdd
                } else {
                    Rule::NonZero
                });
                ctx.set_paint(color(*c, *alpha));
                ctx.fill_path(&bez(verbs));
                ctx.set_fill_rule(Rule::NonZero);
                if *touches {
                    ctx.set_stroke(Stroke::new(1.0 / scale[0]).with_join(Join::Round));
                    ctx.stroke_path(&bez(verbs));
                }
            }
            Laid::Stroke {
                verbs,
                width,
                color: c,
                alpha,
                round,
                dash,
                ..
            } => {
                let (cap, join) = if *round {
                    (Cap::Round, Join::Round)
                } else {
                    (Cap::Butt, Join::Miter)
                };
                let mut stroke = Stroke::new(*width)
                    .with_caps(cap)
                    .with_join(join)
                    .with_miter_limit(MITER_LIMIT);
                if let Some(d) = dash {
                    stroke = stroke.with_dashes(0.0, [*d, *d]);
                }
                ctx.set_stroke(stroke);
                ctx.set_paint(color(*c, *alpha));
                ctx.stroke_path(&bez(verbs));
            }
            Laid::Image {
                rgba,
                pixels: size,
                rect,
                ..
            } => {
                let pm = pixmap_of(
                    rgba.clone(),
                    [size[0] as u16, size[1] as u16],
                    1.0,
                    &Default::default(),
                );
                let [x, y, iw, ih] = *rect;
                ctx.set_paint(Image {
                    image: ImageSource::Pixmap(Arc::new(pm)),
                    sampler: ImageSampler {
                        quality: ImageQuality::Medium,
                        ..Default::default()
                    },
                });
                ctx.set_paint_transform(
                    Affine::translate((x, y))
                        * Affine::scale_non_uniform(
                            iw / f64::from(size[0]),
                            ih / f64::from(size[1]),
                        ),
                );
                ctx.fill_rect(&Rect::new(x, y, x + iw, y + ih));
                ctx.reset_paint_transform();
            }
        }
        if clip.is_some() {
            ctx.pop_clip();
        }
    }
    ctx.flush();
    let mut pixmap = Pixmap::new(w, h);
    ctx.render_with(&mut pixmap, &mut Resources::new(), rasterizer());
    pixmap.take_rgba8(ImageAlphaType::Alpha)
}

pub(super) fn encode(rgba: &[u8], pixels: [u32; 2], dpi: u16) -> Result<Vec<u8>, String> {
    let rgb: Vec<u8> = rgba
        .as_chunks::<4>()
        .0
        .iter()
        .flat_map(|p| [p[0], p[1], p[2]])
        .collect();
    let mut png = Vec::new();
    image::ImageEncoder::write_image(
        image::codecs::png::PngEncoder::new(&mut png),
        &rgb,
        pixels[0],
        pixels[1],
        image::ExtendedColorType::Rgb8,
    )
    .map_err(|e| e.to_string())?;
    let per_m = (f64::from(dpi) * 1000.0 / MM_PER_INCH).round() as u32;
    let mut body = b"pHYs".to_vec();
    body.extend_from_slice(&per_m.to_be_bytes());
    body.extend_from_slice(&per_m.to_be_bytes());
    body.push(1);
    let mut chunk = 9u32.to_be_bytes().to_vec();
    chunk.extend_from_slice(&body);
    chunk.extend_from_slice(&crc32fast::hash(&body).to_be_bytes());
    if super::plants("png_without_phys") {
        return Ok(png);
    }
    let ihdr_end = 8 + 12 + 13;
    let mut out = png[..ihdr_end].to_vec();
    out.extend_from_slice(&chunk);
    out.extend_from_slice(&png[ihdr_end..]);
    Ok(out)
}

pub(super) fn transparent(rgba: &[u8], pixels: [u32; 2]) -> Result<Vec<u8>, String> {
    let mut png = Vec::new();
    image::ImageEncoder::write_image(
        image::codecs::png::PngEncoder::new(&mut png),
        rgba,
        pixels[0],
        pixels[1],
        image::ExtendedColorType::Rgba8,
    )
    .map_err(|e| e.to_string())?;
    Ok(png)
}
