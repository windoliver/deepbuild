// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use super::app::App;
use super::element::{Element, ElementId, GlobalElementId, InspectorElementId, IntoElement};
use super::geometry::{Bounds, Pixels};
use super::layout::LayoutId;
use super::style::{Style, Styled};
use super::window::Window;

type Prepaint<T> = Box<dyn FnOnce(Bounds<Pixels>, &mut Window, &mut App) -> T>;
type Paint<T> = Box<dyn FnOnce(Bounds<Pixels>, T, &mut Window, &mut App)>;

pub fn canvas<T: 'static>(
    prepaint: impl FnOnce(Bounds<Pixels>, &mut Window, &mut App) -> T + 'static,
    paint: impl FnOnce(Bounds<Pixels>, T, &mut Window, &mut App) + 'static,
) -> Canvas<T> {
    Canvas {
        prepaint: Some(Box::new(prepaint)),
        paint: Some(Box::new(paint)),
        style: Style::default(),
    }
}

pub struct Canvas<T> {
    prepaint: Option<Prepaint<T>>,
    paint: Option<Paint<T>>,
    style: Style,
}

impl<T: 'static> IntoElement for Canvas<T> {
    type Element = Self;
    fn into_element(self) -> Self {
        self
    }
}

impl<T: 'static> Styled for Canvas<T> {
    fn style(&mut self) -> &mut Style {
        &mut self.style
    }
}

impl<T: 'static> Element for Canvas<T> {
    type RequestLayoutState = Style;
    type PrepaintState = Option<T>;

    fn id(&self) -> Option<ElementId> {
        None
    }

    fn request_layout(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, Style) {
        let style = self.style.clone();
        (window.request_layout(style.clone(), None, cx), style)
    }

    fn prepaint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        _: &mut Style,
        window: &mut Window,
        cx: &mut App,
    ) -> Option<T> {
        Some((self.prepaint.take().expect("a canvas prepaints once"))(
            bounds, window, cx,
        ))
    }

    fn paint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        style: &mut Style,
        prepainted: &mut Option<T>,
        window: &mut Window,
        cx: &mut App,
    ) {
        let state = prepainted.take().expect("a canvas paints once");
        let paint = self.paint.take().expect("a canvas paints once");
        window.with_opacity(style.opacity, |window| paint(bounds, state, window, cx));
    }
}
