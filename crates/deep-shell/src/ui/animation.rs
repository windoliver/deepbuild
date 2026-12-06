// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use std::time::Duration;

use super::app::App;
use super::element::{
    AnyElement, Element, ElementId, GlobalElementId, InspectorElementId, IntoElement,
};
use super::geometry::{Bounds, Pixels};
use super::layout::LayoutId;
use super::window::Window;

#[derive(Clone)]
pub struct Animation {
    pub duration: Duration,
}

impl Animation {
    pub fn new(duration: Duration) -> Self {
        Animation { duration }
    }
}

pub trait AnimationExt {
    fn with_animation(
        self,
        id: impl Into<ElementId>,
        animation: Animation,
        animator: impl Fn(Self, f32) -> Self + 'static,
    ) -> AnimationElement<Self>
    where
        Self: Sized,
    {
        AnimationElement {
            id: id.into(),
            element: Some(self),
            animation,
            animator: Box::new(animator),
        }
    }
}

impl<E: IntoElement + 'static> AnimationExt for E {}

pub struct AnimationElement<E> {
    id: ElementId,
    element: Option<E>,
    animation: Animation,
    animator: Box<dyn Fn(E, f32) -> E + 'static>,
}

struct Started(Duration);

impl<E: IntoElement + 'static> Element for AnimationElement<E> {
    type RequestLayoutState = AnyElement;
    type PrepaintState = ();

    fn id(&self) -> Option<ElementId> {
        Some(self.id.clone())
    }

    fn request_layout(
        &mut self,
        global_id: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, AnyElement) {
        let now = cx.background_executor().now();
        let start = window.with_element_state(
            global_id.expect("an animation has an element id"),
            |started: Option<Started>, _| {
                let started = started.unwrap_or(Started(now));
                (started.0, started)
            },
        );
        let duration = self.animation.duration;
        let done = cx.reduce_motion() || now - start >= duration;
        let delta = if done {
            1.
        } else {
            (now - start).as_secs_f32() / duration.as_secs_f32()
        };
        let element = self.element.take().expect("an animation lays out once");
        let mut element = (self.animator)(element, delta).into_any_element();
        if !done {
            window.request_animation_frame();
        }
        (element.request_layout(window, cx), element)
    }

    fn prepaint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        _: Bounds<Pixels>,
        element: &mut AnyElement,
        window: &mut Window,
        cx: &mut App,
    ) {
        element.prepaint(window, cx);
    }

    fn paint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        _: Bounds<Pixels>,
        element: &mut AnyElement,
        _: &mut (),
        window: &mut Window,
        cx: &mut App,
    ) {
        element.paint(window, cx);
    }
}

impl<E: IntoElement + 'static> IntoElement for AnimationElement<E> {
    type Element = Self;
    fn into_element(self) -> Self {
        self
    }
}
