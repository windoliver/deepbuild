// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use std::cell::Cell;
use std::ops::Range;
use std::rc::Rc;

use super::app::App;
use super::element::{
    AnyElement, Element, ElementId, GlobalElementId, InspectorElementId, IntoElement,
};
use super::events::{DispatchPhase, ScrollWheelEvent};
use super::geometry::{px, size, Bounds, Pixels, Point};
use super::layout::{AvailableSpace, LayoutId};
use super::style::{Style, Styled};
use super::window::{ContentMask, HitboxBehavior, Window};

type RenderItems = Box<dyn Fn(Range<usize>, &mut Window, &mut App) -> Vec<AnyElement>>;

#[track_caller]
pub fn uniform_list<R: IntoElement>(
    id: impl Into<ElementId>,
    item_count: usize,
    f: impl 'static + Fn(Range<usize>, &mut Window, &mut App) -> Vec<R>,
) -> UniformList {
    UniformList {
        id: id.into(),
        item_count,
        render_items: Box::new(move |range, window, cx| {
            f(range, window, cx)
                .into_iter()
                .map(IntoElement::into_any_element)
                .collect()
        }),
        style: Style::default(),
    }
}

pub struct UniformList {
    id: ElementId,
    item_count: usize,
    render_items: RenderItems,
    style: Style,
}

impl Styled for UniformList {
    fn style(&mut self) -> &mut Style {
        &mut self.style
    }
}

pub struct Prepainted {
    items: Vec<AnyElement>,
    scrolled: Rc<Cell<Pixels>>,
    content_height: Pixels,
}

impl Element for UniformList {
    type RequestLayoutState = ();
    type PrepaintState = Prepainted;

    fn id(&self) -> Option<ElementId> {
        Some(self.id.clone())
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
        global_id: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        _: &mut (),
        window: &mut Window,
        cx: &mut App,
    ) -> Prepainted {
        let scrolled = window.with_element_state(
            global_id.expect("a uniform list has an id"),
            |kept: Option<Rc<Cell<Pixels>>>, _| {
                let kept = kept.unwrap_or_default();
                (kept.clone(), kept)
            },
        );
        let item_height = if self.item_count == 0 {
            px(0.)
        } else {
            let mut first = (self.render_items)(0..1, window, cx);
            first.first_mut().map_or(px(0.), |item| {
                item.layout_as_root(
                    size(
                        AvailableSpace::Definite(bounds.size.width),
                        AvailableSpace::MinContent,
                    ),
                    window,
                    cx,
                )
                .height
            })
        };
        let content_height = item_height * self.item_count as f32;
        let max = (content_height - bounds.size.height).max(px(0.));
        let kept = scrolled.get().clamp(-max, px(0.));
        scrolled.set(kept);
        let offset = kept.on_device_pixels(window.scale_factor());
        let mut items = Vec::new();
        if item_height > px(0.) {
            let first = ((-offset.0 / item_height.0).floor() as usize).min(self.item_count);
            let last = (((bounds.size.height - offset).0 / item_height.0).ceil() as usize)
                .min(self.item_count);
            items = (self.render_items)(first..last, window, cx);
            let mask = Some(ContentMask { bounds });
            window.with_content_mask(mask, |window| {
                for (n, item) in items.iter_mut().enumerate() {
                    let top = item_height * (first + n) as f32 + offset;
                    item.layout_as_root(
                        size(
                            AvailableSpace::Definite(bounds.size.width),
                            AvailableSpace::Definite(item_height),
                        ),
                        window,
                        cx,
                    );
                    let origin = bounds.origin + Point { x: px(0.), y: top };
                    window.with_absolute_element_offset(origin, |window| item.prepaint(window, cx));
                }
            });
        }
        Prepainted {
            items,
            scrolled,
            content_height,
        }
    }

    fn paint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        _: &mut (),
        prepainted: &mut Prepainted,
        window: &mut Window,
        cx: &mut App,
    ) {
        let hitbox = window.insert_hitbox(bounds, HitboxBehavior::Normal);
        let mask = Some(ContentMask { bounds });
        window.with_content_mask(mask, |window| {
            for item in &mut prepainted.items {
                item.paint(window, cx);
            }
        });
        let max = (prepainted.content_height - bounds.size.height).max(px(0.));
        let scrolled = prepainted.scrolled.clone();
        let view = window.current_view();
        window.on_mouse_event::<ScrollWheelEvent>(move |e, phase, window, cx| {
            if phase != DispatchPhase::Bubble || !hitbox.should_handle_scroll(window) {
                return;
            }
            let delta = e.delta.pixel_delta(window.line_height()).y;
            let next = (scrolled.get() + delta).clamp(-max, px(0.));
            if next != scrolled.get() {
                scrolled.set(next);
                cx.stop_propagation();
                match view {
                    Some(view) => cx.notify(view),
                    None => window.refresh(),
                }
            }
        });
    }
}
