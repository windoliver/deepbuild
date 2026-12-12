use deep_canvas_marks::scene::{self, Rgb, StatusMark};
use deep_shell::ui::*;
use serde_json::Value;

use super::{fill_quad, hsla, rect, Draw, Placed};
use crate::status::{self, Prim};

pub(super) fn status_draws(
    status: &[StatusMark],
    occupied: &[[f64; 4]],
    palette: &scene::Palette,
    size: [f64; 2],
    zoom: f64,
    list: &mut Vec<Placed>,
) -> Value {
    let (prims, snapshot) = status::layout(status, occupied, palette, size, zoom);
    for prim in prims {
        list.push((
            match prim {
                Prim::Fill {
                    rect: b,
                    radius,
                    color,
                } => Draw::Quad(fill_quad(rect(b), hsla(color)).corner_radii(px(radius as f32))),
                Prim::Ring {
                    rect: b,
                    radius,
                    width,
                    color,
                } => Draw::Quad(ring_quad(b, radius, width, color)),
                Prim::Text {
                    label,
                    origin,
                    color,
                } => Draw::Text {
                    label,
                    origin: point(px(origin[0] as f32), px(origin[1] as f32)),
                    color: hsla(color),
                    runs: Vec::new(),
                    snap: false,
                },
            },
            None,
        ));
    }
    snapshot
}

fn ring_quad(b: [f64; 4], r: f64, width: f64, color: Rgb) -> PaintQuad {
    quad(
        rect(b),
        px(r as f32),
        transparent_black(),
        px(width as f32),
        hsla(color),
        BorderStyle::Solid,
    )
}
