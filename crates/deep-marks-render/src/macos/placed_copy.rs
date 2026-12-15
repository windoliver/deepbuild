use std::sync::Arc;

use deep_canvas_marks::scene::ImageSampling;
use deep_shell::ui::*;
use serde_json::Value;

use super::{intersect, picture_bytes, refused, room, Pictured, Session, PLACED};

pub(super) fn placed_copy(
    session: &mut Session,
    p: &Pictured,
    opacity: f64,
    bounds: [f64; 4],
    zoom: f64,
) -> Result<(Arc<RenderImage>, [f64; 4]), Value> {
    let key = (
        (p.sha256, opacity.to_bits()),
        p.to.map(f64::to_bits),
        bounds.map(f64::to_bits),
    );
    let frame = session.frame_no;
    if let Some((image, hull, seen)) = session.placed.get_mut(&key) {
        *seen = frame;
        return Ok((image.clone(), *hull));
    }
    if !room(session.placed.len(), &PLACED) {
        return Err(refused("over_budget", ""));
    }
    let c = intersect(bounds, p.to).map(|v| v * zoom);
    let (x0, y0) = (c[0].floor(), c[1].floor());
    let (x1, y1) = (
        (c[0] + c[2]).ceil().max(x0 + 1.0),
        (c[1] + c[3]).ceil().max(y0 + 1.0),
    );
    let to = p.to.map(|v| v * zoom);
    let narrow = |v: f64| u16::try_from(v as i64).ok();
    let (Some(ow), Some(oh), Ok(sw), Ok(sh)) = (
        narrow(x1 - x0),
        narrow(y1 - y0),
        u16::try_from(p.size[0]),
        u16::try_from(p.size[1]),
    ) else {
        return Err(refused("asset_undecodable", ""));
    };
    let mut rgba = p.image.as_bytes(0).unwrap_or_default().to_vec();
    rgba.as_chunks_mut::<4>()
        .0
        .iter_mut()
        .for_each(|px| px.swap(0, 2));
    let shift = |r: [f64; 4]| [r[0] - x0, r[1] - y0, r[2], r[3]];
    let mut out = deep_marks_vello::placed(
        rgba,
        [sw, sh],
        ImageSampling::Linear,
        (shift(to), shift(c)),
        [ow, oh],
    );
    out.as_chunks_mut::<4>()
        .0
        .iter_mut()
        .for_each(|px| px.swap(0, 2));
    let frame_image = image::RgbaImage::from_raw(u32::from(ow), u32::from(oh), out)
        .ok_or_else(|| refused("asset_undecodable", ""))?;
    let image = Arc::new(RenderImage::new([image::shell::frame(frame_image)]));
    let hull = [x0 / zoom, y0 / zoom, (x1 - x0) / zoom, (y1 - y0) / zoom];
    PLACED.add(1, picture_bytes(&image));
    session.placed.insert(key, (image.clone(), hull, frame));
    Ok((image, hull))
}
