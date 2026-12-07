// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use std::cell::RefCell;
use std::collections::HashMap;
use std::hash::{Hash, Hasher};
use std::sync::Arc;

use tiny_skia::{FillRule, Mask, Paint, Pixmap, Transform};
use usvg::{Group, Node};

use super::app::App;
use super::color::Hsla;
use super::element::{Element, ElementId, GlobalElementId, InspectorElementId};
use super::geometry::{Bounds, Corners, Pixels};
use super::layout::LayoutId;
use super::scene::{ImageFrame, RenderImage};
use super::style::{Style, Styled};
use super::window::Window;

#[derive(Clone, Copy, Debug, Default, PartialEq, PartialOrd)]
pub struct Radians(pub f32);

pub fn radians(value: f32) -> Radians {
    Radians(value)
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Transformation {
    rotate: Radians,
}

impl Transformation {
    pub fn rotate(rotate: impl Into<Radians>) -> Self {
        Transformation {
            rotate: rotate.into(),
        }
    }
}

pub struct Svg {
    style: Style,
    data: Option<(u64, Arc<[u8]>)>,
    transformation: Transformation,
}

pub fn svg() -> Svg {
    Svg {
        style: Style::default(),
        data: None,
        transformation: Transformation::default(),
    }
}

impl Svg {
    pub fn data(mut self, data: &[u8]) -> Self {
        let mut hasher = std::collections::hash_map::DefaultHasher::new();
        data.hash(&mut hasher);
        self.data = Some((hasher.finish(), Arc::from(data)));
        self
    }

    pub fn with_transformation(mut self, transformation: Transformation) -> Self {
        self.transformation = transformation;
        self
    }
}

impl Styled for Svg {
    fn style(&mut self) -> &mut Style {
        &mut self.style
    }
}

impl Element for Svg {
    type RequestLayoutState = ();
    type PrepaintState = ();

    fn id(&self) -> Option<ElementId> {
        None
    }

    fn request_layout(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, ()) {
        (window.request_layout(self.style.clone(), None, cx), ())
    }

    fn prepaint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        _: Bounds<Pixels>,
        _: &mut (),
        _: &mut Window,
        _: &mut App,
    ) {
    }

    fn paint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        _: &mut (),
        _: &mut (),
        window: &mut Window,
        _: &mut App,
    ) {
        let (Some((hash, data)), Some(color)) = (&self.data, self.style.text.color) else {
            return;
        };
        let scale = window.scale_factor();
        let key = RasterKey {
            data: *hash,
            size: [bounds.size.width.0, bounds.size.height.0]
                .map(|side| (side * scale).round().max(0.) as u32),
            color: [color.h, color.s, color.l, color.a].map(f32::to_bits),
            rotate: self.transformation.rotate.0.to_bits(),
        };
        let raster = RASTERS.with(|rasters| rasters.borrow_mut().get(key, data, color));
        if let Some(image) = raster {
            super::glyph_tiles::note_svg(image.id, *hash, key.size);
            let _ = window.paint_image(bounds, bounds, Corners::default(), image, 0, false);
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Hash)]
struct RasterKey {
    data: u64,
    size: [u32; 2],
    color: [u32; 4],
    rotate: u32,
}

const KEPT_RASTERS: usize = 256;

#[derive(Default)]
struct Rasters {
    current: HashMap<RasterKey, Arc<RenderImage>>,
    previous: HashMap<RasterKey, Arc<RenderImage>>,
}

thread_local! {
    static RASTERS: RefCell<Rasters> = RefCell::default();
}

impl Rasters {
    fn get(&mut self, key: RasterKey, data: &[u8], color: Hsla) -> Option<Arc<RenderImage>> {
        if let Some(image) = self.current.get(&key) {
            return Some(image.clone());
        }
        let image = match self.previous.remove(&key) {
            Some(image) => image,
            None => Arc::new(rasterize(
                data,
                key.size,
                color,
                f32::from_bits(key.rotate),
            )?),
        };
        if self.current.len() >= KEPT_RASTERS {
            self.previous = std::mem::take(&mut self.current);
        }
        self.current.insert(key, image.clone());
        Some(image)
    }
}

fn rasterize(
    data: &[u8],
    [width, height]: [u32; 2],
    color: Hsla,
    rotate: f32,
) -> Option<RenderImage> {
    let tree = usvg::Tree::from_data(data, &usvg::Options::default()).ok()?;
    let mut pixmap = Pixmap::new(width, height)?;
    let drawn = tree.size();
    let transform =
        Transform::from_scale(width as f32 / drawn.width(), height as f32 / drawn.height())
            .post_rotate_at(rotate.to_degrees(), width as f32 / 2., height as f32 / 2.);
    draw_group(tree.root(), transform, 1., false, &mut pixmap);
    let tint = color.to_rgb();
    let [b, g, r] = [tint.b, tint.g, tint.r].map(|c| (c.clamp(0., 1.) * 255.).round() as u8);
    let bgra = pixmap
        .data()
        .as_chunks::<4>()
        .0
        .iter()
        .flat_map(|px| {
            [
                b,
                g,
                r,
                (f32::from(px[3]) * tint.a.clamp(0., 1.)).round() as u8,
            ]
        })
        .collect();
    Some(RenderImage::new([ImageFrame::new(width, height, bgra)]))
}

fn draw_group(
    group: &Group,
    transform: Transform,
    opacity: f32,
    colored: bool,
    pixmap: &mut Pixmap,
) {
    let opacity = opacity * group.opacity().get();
    if let Some(mask) = group.mask() {
        let (Some(mut layer), Some(mut content)) = (
            Pixmap::new(pixmap.width(), pixmap.height()),
            Pixmap::new(pixmap.width(), pixmap.height()),
        ) else {
            return;
        };
        draw_children(group, transform, opacity, colored, &mut layer);
        draw_group(mask.root(), transform, 1., true, &mut content);
        let kind = match mask.kind() {
            usvg::MaskType::Luminance => tiny_skia::MaskType::Luminance,
            usvg::MaskType::Alpha => tiny_skia::MaskType::Alpha,
        };
        layer.apply_mask(&Mask::from_pixmap(content.as_ref(), kind));
        pixmap.draw_pixmap(
            0,
            0,
            layer.as_ref(),
            &tiny_skia::PixmapPaint::default(),
            Transform::identity(),
            None,
        );
        return;
    }
    draw_children(group, transform, opacity, colored, pixmap);
}

fn draw_children(
    group: &Group,
    transform: Transform,
    opacity: f32,
    colored: bool,
    pixmap: &mut Pixmap,
) {
    let ink = |paint: &usvg::Paint| match paint {
        usvg::Paint::Color(c) if colored => [c.red, c.green, c.blue],
        _ => [0; 3],
    };
    for node in group.children() {
        match node {
            Node::Group(group) => draw_group(group, transform, opacity, colored, pixmap),
            Node::Path(path) if path.is_visible() => {
                let at = transform.pre_concat(path.abs_transform());
                let mut paint = Paint::default();
                if let Some(fill) = path.fill() {
                    let [r, g, b] = ink(fill.paint());
                    paint.set_color_rgba8(r, g, b, alpha(opacity * fill.opacity().get()));
                    let rule = match fill.rule() {
                        usvg::FillRule::NonZero => FillRule::Winding,
                        usvg::FillRule::EvenOdd => FillRule::EvenOdd,
                    };
                    pixmap.fill_path(path.data(), &paint, rule, at, None::<&Mask>);
                }
                if let Some(stroke) = path.stroke() {
                    let [r, g, b] = ink(stroke.paint());
                    paint.set_color_rgba8(r, g, b, alpha(opacity * stroke.opacity().get()));
                    pixmap.stroke_path(path.data(), &paint, &stroke.to_tiny_skia(), at, None);
                }
            }
            Node::Text(text) => draw_group(text.flattened(), transform, opacity, colored, pixmap),
            Node::Path(_) | Node::Image(_) => {}
        }
    }
}

fn alpha(opacity: f32) -> u8 {
    (opacity.clamp(0., 1.) * 255.).round() as u8
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_svg_draws_its_shapes_and_none_of_its_text() {
        let svg = br#"<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="20" height="40"/><text x="30" y="34" font-family="sans-serif" font-size="36">WW</text></svg>"#;
        let image = rasterize(svg, [80, 40], super::super::color::black(), 0.).unwrap();
        let (width, height) = (image.size(0).width.0, image.size(0).height.0);
        let bgra = image.as_bytes(0).unwrap();
        let inked = |from: i32, to: i32| {
            (0..height).any(|y| (from..to).any(|x| bgra[((y * width + x) * 4 + 3) as usize] > 0))
        };
        assert!(inked(0, width / 4), "the rect draws");
        assert!(!inked(width * 3 / 8, width), "the text draws nothing");
    }
}
