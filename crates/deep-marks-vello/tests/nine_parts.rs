use std::sync::Arc;

use deep_canvas_marks::atlas::{parts, AtlasCell, Cut, Slice, SliceFill};
use deep_canvas_marks::scene::ImageSampling;
use deep_marks_vello::{image_at, rasterizer, sampler, settings};
use vello_cpu::kurbo::Affine;
use vello_cpu::{PixelMetadata, Pixmap, RenderContext, Resources};

const PAGE: u16 = 160;
const SIDES: [f64; 4] = [3.0, 4.0, 5.0, 6.0];

fn opaque(w: f64, h: f64) -> Arc<Pixmap> {
    let (w, h) = (w as u16, h as u16);
    let pixels = [200u8, 90, 30, 255].repeat(usize::from(w) * usize::from(h));
    let meta = PixelMetadata::new(vello_cpu::peniko::ImageAlphaType::Alpha, false);
    Arc::new(Pixmap::from_parts(pixels, w, h, meta))
}

fn alphas(at: Affine, bounds: [f64; 4], fill: SliceFill, center: bool) -> Vec<u8> {
    let cell = AtlasCell {
        index: 0,
        cell: [16.0, 16.0],
        margin: [0.0; 2],
        separation: [0.0; 2],
        flip: 0,
        hit: None,
        cut: Some(Cut::Nine(Slice {
            sides: SIDES,
            fill: [fill; 2],
            center,
            scale: 1.0,
        })),
    };
    let mut ctx = RenderContext::new_with(PAGE, PAGE, settings());
    for part in parts(Some(&cell), bounds) {
        let Some(Cut::Part([_, _, w, h])) = part.cell.and_then(|c| c.cut) else {
            unreachable!("a part of the cell");
        };
        ctx.set_transform(at);
        let by = sampler(ImageSampling::Nearest);
        image_at(&mut ctx, opaque(w, h), by, [0.0, 0.0, w, h], part.to, &part);
    }
    let mut out = Pixmap::new(PAGE, PAGE);
    ctx.render_with(&mut out, &mut Resources::new(), rasterizer());
    (out.data().iter()).map(|p| p.a).collect()
}

fn read(alphas: &[u8], at: Affine, [x, y, w, h]: [f64; 4]) -> Vec<(usize, usize, u8)> {
    let back = at.inverse();
    let mut inside = Vec::new();
    for (k, alpha) in alphas.iter().enumerate() {
        let (px, py) = (k % usize::from(PAGE), k / usize::from(PAGE));
        let p = back * vello_cpu::kurbo::Point::new(px as f64 + 0.5, py as f64 + 0.5);
        if p.x > x + 1.0 && p.x < x + w - 1.0 && p.y > y + 1.0 && p.y < y + h - 1.0 {
            inside.push((px, py, *alpha));
        }
    }
    inside
}

fn turns() -> [(&'static str, Affine); 4] {
    let about = |degrees: f64| Affine::rotate_about(degrees.to_radians(), (80.0, 80.0));
    [
        ("upright", Affine::IDENTITY),
        ("a quarter", about(90.0)),
        ("30 degrees", about(30.0)),
        (
            "scaled",
            Affine::scale(1.37) * Affine::translate((-17.3, -11.6)),
        ),
    ]
}

#[test]
fn an_opaque_frame_shows_no_background_between_its_parts_at_any_size_or_turn() {
    for (turn, at) in turns() {
        for fill in [SliceFill::Stretch, SliceFill::Tile, SliceFill::TileFit] {
            for step in 0..8 {
                let off = f64::from(step) * 0.13;
                let bounds = [50.0 + off, 60.0 + off / 2.0, 41.3 + off, 33.7 - off];
                let drawn = alphas(at, bounds, fill, true);
                let faint: Vec<_> = read(&drawn, at, bounds)
                    .into_iter()
                    .filter(|(_, _, a)| *a != 255)
                    .collect();
                assert!(
                    faint.is_empty(),
                    "{turn}, {fill:?}, {bounds:?}: {:?}",
                    &faint[..faint.len().min(4)]
                );
            }
        }
    }
}

#[test]
fn a_hollow_frame_draws_nothing_in_its_hole() {
    for (turn, at) in turns() {
        let bounds = [50.4, 60.2, 41.3, 33.7];
        let drawn = alphas(at, bounds, SliceFill::Stretch, false);
        let [l, t, r, b] = SIDES;
        let [x, y, w, h] = bounds;
        let hole = [x + l, y + t, w - l - r, h - t - b];
        let lit = read(&drawn, at, hole).into_iter().find(|(_, _, a)| *a != 0);
        assert_eq!(lit, None, "{turn}");
    }
}
