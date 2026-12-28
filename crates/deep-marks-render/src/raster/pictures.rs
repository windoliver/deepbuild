use deep_canvas_marks::scene;
use deep_marks_vello::{rasterizer, settings};
use serde_json::Value;
use vello_cpu::kurbo::Affine;
use vello_cpu::peniko::ImageAlphaType;
use vello_cpu::{Pixmap, RenderContext};

use super::{composite, Painter};
use crate::refused;

pub(crate) fn picture(
    marks: &[&scene::Drawn],
    size: [u32; 2],
    store: Option<&std::path::Path>,
) -> Result<image::RgbaImage, Value> {
    let (Ok(w), Ok(h)) = (u16::try_from(size[0]), u16::try_from(size[1])) else {
        return Err(refused("out_of_range", "size"));
    };
    let mut p = Painter::on(RenderContext::new_with(w, h, settings()));
    p.store = store;
    let new_ctx = || RenderContext::new_with(w, h, settings());
    composite(&mut p, marks, &new_ctx, rasterizer())?;
    let mut pixmap = Pixmap::new(w, h);
    p.ctx
        .render_with(&mut pixmap, &mut p.resources, rasterizer());
    image::RgbaImage::from_raw(size[0], size[1], pixmap.take_rgba8(ImageAlphaType::Alpha))
        .ok_or_else(|| refused("not_written", "picture"))
}

pub(crate) fn premultiplied(
    marks: &[&scene::Drawn],
    size: [u32; 2],
    shift: [f64; 2],
    store: Option<&std::path::Path>,
) -> Result<image::RgbaImage, Value> {
    let (Ok(w), Ok(h)) = (u16::try_from(size[0]), u16::try_from(size[1])) else {
        return Err(refused("out_of_range", "size"));
    };
    let mut p = Painter::on(RenderContext::new_with(w, h, settings()));
    p.store = store;
    p.ctx.set_transform(Affine::translate((shift[0], shift[1])));
    let new_ctx = || RenderContext::new_with(w, h, settings());
    composite(&mut p, marks, &new_ctx, rasterizer())?;
    let mut pixmap = Pixmap::new(w, h);
    p.ctx
        .render_with(&mut pixmap, &mut p.resources, rasterizer());
    image::RgbaImage::from_raw(
        size[0],
        size[1],
        pixmap.take_rgba8(ImageAlphaType::AlphaPremultiplied),
    )
    .ok_or_else(|| refused("not_written", "picture"))
}
