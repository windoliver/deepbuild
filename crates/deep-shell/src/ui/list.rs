// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use std::cell::RefCell;
use std::rc::Rc;

use super::app::App;
use super::element::{AnyElement, Element, ElementId, GlobalElementId, InspectorElementId};
use super::events::{DispatchPhase, ScrollWheelEvent};
use super::geometry::{px, size, Bounds, Pixels, Point};
use super::layout::{AvailableSpace, LayoutId};
use super::style::{Style, Styled};
use super::window::{ContentMask, HitboxBehavior, Window};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ListAlignment {
    Top,
    Bottom,
}

#[derive(Clone)]
pub struct ListState(Rc<RefCell<StateInner>>);

struct StateInner {
    alignment: ListAlignment,
    overdraw: Pixels,
    measure_all: bool,
    heights: Vec<Option<Pixels>>,
    width: Option<Pixels>,
    scroll_top: Option<Pixels>,
}

impl ListState {
    pub fn new(item_count: usize, alignment: ListAlignment, overdraw: Pixels) -> Self {
        ListState(Rc::new(RefCell::new(StateInner {
            alignment,
            overdraw,
            measure_all: false,
            heights: vec![None; item_count],
            width: None,
            scroll_top: None,
        })))
    }

    pub fn measure_all(self) -> Self {
        self.0.borrow_mut().measure_all = true;
        self
    }

    pub fn item_count(&self) -> usize {
        self.0.borrow().heights.len()
    }

    pub fn reset(&self, element_count: usize) {
        let mut inner = self.0.borrow_mut();
        inner.heights = vec![None; element_count];
        inner.scroll_top = None;
    }
}

type RenderItem = Box<dyn FnMut(usize, &mut Window, &mut App) -> AnyElement>;

pub struct List {
    state: ListState,
    render_item: RenderItem,
    style: Style,
}

pub fn list(
    state: ListState,
    render_item: impl FnMut(usize, &mut Window, &mut App) -> AnyElement + 'static,
) -> List {
    List {
        state,
        render_item: Box::new(render_item),
        style: Style::default(),
    }
}

impl Styled for List {
    fn style(&mut self) -> &mut Style {
        &mut self.style
    }
}

pub struct Prepainted {
    items: Vec<AnyElement>,
    max: Pixels,
}

impl List {
    fn measured(
        &mut self,
        index: usize,
        width: Pixels,
        window: &mut Window,
        cx: &mut App,
    ) -> (AnyElement, Pixels) {
        let mut item = (self.render_item)(index, window, cx);
        let height = item
            .layout_as_root(
                size(AvailableSpace::Definite(width), AvailableSpace::MinContent),
                window,
                cx,
            )
            .height;
        self.state.0.borrow_mut().heights[index] = Some(height);
        (item, height)
    }
}

impl Element for List {
    type RequestLayoutState = ();
    type PrepaintState = Prepainted;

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
        bounds: Bounds<Pixels>,
        _: &mut (),
        window: &mut Window,
        cx: &mut App,
    ) -> Prepainted {
        let width = bounds.size.width;
        let (count, measure_all) = {
            let mut inner = self.state.0.borrow_mut();
            if inner.width != Some(width) {
                inner.width = Some(width);
                inner.heights.iter_mut().for_each(|h| *h = None);
            }
            (inner.heights.len(), inner.measure_all)
        };
        if measure_all {
            for index in 0..count {
                if self.state.0.borrow().heights[index].is_none() {
                    self.measured(index, width, window, cx);
                }
            }
        }
        let (estimate, total, alignment, overdraw, kept) = {
            let inner = self.state.0.borrow();
            let known: Vec<Pixels> = inner.heights.iter().flatten().copied().collect();
            let estimate = if known.is_empty() {
                inner.overdraw
            } else {
                known.iter().fold(px(0.), |a, h| a + *h) / known.len() as f32
            };
            let total = inner
                .heights
                .iter()
                .fold(px(0.), |a, h| a + h.unwrap_or(estimate));
            (
                estimate,
                total,
                inner.alignment,
                inner.overdraw,
                inner.scroll_top,
            )
        };
        let max = (total - bounds.size.height).max(px(0.));
        let scroll_top = kept
            .unwrap_or(match alignment {
                ListAlignment::Top => px(0.),
                ListAlignment::Bottom => max,
            })
            .clamp(px(0.), max);
        self.state.0.borrow_mut().scroll_top = kept.map(|_| scroll_top);
        let scroll_top = scroll_top.on_device_pixels(window.scale_factor());
        let end = scroll_top + bounds.size.height + overdraw;
        let mut items = Vec::new();
        let mut top = px(0.);
        let mut index = 0;
        window.with_content_mask(Some(ContentMask { bounds }), |window| {
            while index < count && top < end {
                let known = self.state.0.borrow().heights[index];
                let height = known.unwrap_or(estimate);
                if top + height > scroll_top - overdraw {
                    let (mut item, height) = self.measured(index, width, window, cx);
                    let origin = bounds.origin
                        + Point {
                            x: px(0.),
                            y: top - scroll_top,
                        };
                    window.with_absolute_element_offset(origin, |window| item.prepaint(window, cx));
                    items.push(item);
                    top += height;
                } else {
                    top += height;
                }
                index += 1;
            }
        });
        Prepainted { items, max }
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
        window.with_content_mask(Some(ContentMask { bounds }), |window| {
            for item in &mut prepainted.items {
                item.paint(window, cx);
            }
        });
        let max = prepainted.max;
        let state = self.state.clone();
        let view = window.current_view();
        window.on_mouse_event::<ScrollWheelEvent>(move |e, phase, window, cx| {
            if phase != DispatchPhase::Bubble || !hitbox.should_handle_scroll(window) {
                return;
            }
            let delta = e.delta.pixel_delta(window.line_height()).y;
            let mut inner = state.0.borrow_mut();
            let now = inner.scroll_top.unwrap_or(match inner.alignment {
                ListAlignment::Top => px(0.),
                ListAlignment::Bottom => max,
            });
            let next = (now - delta).clamp(px(0.), max);
            if next != now {
                inner.scroll_top = Some(next);
                drop(inner);
                cx.stop_propagation();
                match view {
                    Some(view) => cx.notify(view),
                    None => window.refresh(),
                }
            }
        });
    }
}
