// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use std::cell::RefCell;
use std::collections::HashMap;
use std::hash::{Hash, Hasher};
use std::sync::Arc;

use resvg::{tiny_skia, usvg};

use super::app::App;
use super::color::Hsla;
use super::element::{Element, ElementId, GlobalElementId, InspectorElementId, IntoElement};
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

impl IntoElement for Svg {
    type Element = Self;
    fn into_element(self) -> Self {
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
            window.paint_image(bounds, Corners::default(), image, false);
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
    let mut pixmap = tiny_skia::Pixmap::new(width, height)?;
    let drawn = tree.size();
    let transform = tiny_skia::Transform::from_scale(
        width as f32 / drawn.width(),
        height as f32 / drawn.height(),
    )
    .post_rotate_at(rotate.to_degrees(), width as f32 / 2., height as f32 / 2.);
    resvg::render(&tree, transform, &mut pixmap.as_mut());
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
