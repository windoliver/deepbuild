// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use std::fmt;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use super::app::{App, Entity};
use super::element::{
    Element, ElementId, GlobalElementId, InspectorElementId, IntoElement, SharedString,
};
use super::geometry::{px, Bounds, Corners, Pixels};
use super::layout::LayoutId;
use super::scene::RenderImage;
use super::style::{Style, Styled};
use super::window::Window;

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Resource {
    Path(Arc<Path>),
    Embedded(SharedString),
}

#[derive(Clone, Debug)]
pub enum ImageCacheError {
    Asset(SharedString),
}

impl fmt::Display for ImageCacheError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ImageCacheError::Asset(why) => write!(f, "asset error: {why}"),
        }
    }
}

impl std::error::Error for ImageCacheError {}

pub trait ImageCache: 'static {
    fn load(
        &mut self,
        resource: &Resource,
        window: &mut Window,
        cx: &mut App,
    ) -> Option<Result<Arc<RenderImage>, ImageCacheError>>;
}

#[derive(Clone)]
pub enum ImageSource {
    Resource(Resource),
    Render(Arc<RenderImage>),
}

impl From<Arc<RenderImage>> for ImageSource {
    fn from(image: Arc<RenderImage>) -> Self {
        ImageSource::Render(image)
    }
}

impl From<Arc<Path>> for ImageSource {
    fn from(path: Arc<Path>) -> Self {
        ImageSource::Resource(Resource::Path(path))
    }
}

impl From<PathBuf> for ImageSource {
    fn from(path: PathBuf) -> Self {
        ImageSource::Resource(Resource::Path(path.into()))
    }
}

type Loader = Box<
    dyn FnMut(
        &Resource,
        &mut Window,
        &mut App,
    ) -> Option<Result<Arc<RenderImage>, ImageCacheError>>,
>;

pub struct Img {
    style: Style,
    source: ImageSource,
    cache: Option<Loader>,
}

pub fn img(source: impl Into<ImageSource>) -> Img {
    Img {
        style: Style::default(),
        source: source.into(),
        cache: None,
    }
}

impl Img {
    pub fn image_cache<I: ImageCache>(mut self, image_cache: &Entity<I>) -> Self {
        let image_cache = image_cache.clone();
        self.cache = Some(Box::new(move |resource, window, cx| {
            image_cache.update(cx, |cache, cx| cache.load(resource, window, cx))
        }));
        self
    }
}

impl Window {
    pub fn drop_image(&mut self, image: Arc<RenderImage>) -> Result<(), ImageCacheError> {
        drop(image);
        Ok(())
    }
}

impl IntoElement for Img {
    type Element = Self;
    fn into_element(self) -> Self {
        self
    }
}

impl Styled for Img {
    fn style(&mut self) -> &mut Style {
        &mut self.style
    }
}

impl Element for Img {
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
        cx: &mut App,
    ) {
        let image = match &self.source {
            ImageSource::Render(image) => Some(image.clone()),
            ImageSource::Resource(resource) => self
                .cache
                .as_mut()
                .and_then(|load| load(resource, window, cx))
                .and_then(Result::ok),
        };
        let Some(image) = image else {
            return;
        };
        let rem = window.rem_size();
        let radius =
            |r: Option<super::geometry::AbsoluteLength>| r.map_or(px(0.), |r| r.to_pixels(rem));
        let corners = self.style.corner_radii;
        let radii = Corners {
            top_left: radius(corners.top_left),
            top_right: radius(corners.top_right),
            bottom_right: radius(corners.bottom_right),
            bottom_left: radius(corners.bottom_left),
        };
        window.paint_image(bounds, radii, image, false);
    }
}
