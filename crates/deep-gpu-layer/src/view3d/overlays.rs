use std::sync::Arc;

use deep_canvas_scene3d::scene::Scene;
use serde_json::Value;

use crate::insets::Pictures;
use crate::refusal::Refusal;
use crate::window::{OverlayPicture, RenderImage};

pub(super) fn overlay_pictures(
    pictures: &Pictures,
    composed: &Value,
    scene: &Scene,
) -> Result<Vec<OverlayPicture>, Refusal> {
    let mut shown = Vec::new();
    for (_, at, picture) in pictures.frames(composed, &scene.overlays)? {
        let (w, h) = picture.dimensions();
        let mut bgra = picture.as_raw().clone();
        crate::insets::straight(&mut bgra);
        for px in bgra.as_chunks_mut::<4>().0 {
            px.swap(0, 2);
        }
        let Some(frame) = image::RgbaImage::from_raw(w, h, bgra) else {
            continue;
        };
        shown.push(OverlayPicture {
            at,
            size: [
                w.min(u32::from(u16::MAX)) as u16,
                h.min(u32::from(u16::MAX)) as u16,
            ],
            image: Arc::new(RenderImage::new([crate::window::frame(frame)])),
        });
    }
    for l in scene.overlays.iter().filter_map(|o| o.leader.as_ref()) {
        shown.extend(
            deep_canvas_scene3d::overlay::leader_picture(l).and_then(|p| {
                let mut bgra = p.rgba;
                for px in bgra.as_chunks_mut::<4>().0 {
                    px.swap(0, 2);
                }
                let (w, h) = (u32::from(p.size[0]), u32::from(p.size[1]));
                let image = image::RgbaImage::from_raw(w, h, bgra)?;
                Some(OverlayPicture {
                    at: p.at,
                    size: p.size,
                    image: Arc::new(RenderImage::new([crate::window::frame(image)])),
                })
            }),
        );
    }
    Ok(shown)
}
