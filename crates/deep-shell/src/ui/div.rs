// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use std::any::{Any, TypeId};
use std::cell::RefCell;
use std::rc::Rc;
use std::time::Duration;

use accesskit::Role;

use super::app::App;
use super::element::{
    AnyElement, AnyView, Element, ElementId, GlobalElementId, InspectorElementId, ParentElement,
    SharedString,
};
use super::events::ClickEvent;
use super::events::{
    DispatchPhase, KeyDownEvent, KeyUpEvent, ModifiersChangedEvent, MouseButton, MouseDownEvent,
    MouseMoveEvent, MouseUpEvent, ScrollWheelEvent,
};
use super::executor::Task;
use super::geometry::{px, Bounds, Corners, Edges, Pixels, Point, Size};
use super::keys::{Action, KeyContext};
use super::layout::LayoutId;
use super::style::{Style, Styled};
use super::window::{
    AccessNode, ClickProbe, ContentMask, FocusHandle, Hitbox, HitboxBehavior, PaintQuad,
    TooltipRequest, Window,
};

const DEFAULT_TOOLTIP_SHOW_DELAY: Duration = Duration::from_millis(500);

type TooltipBuilder = Rc<dyn Fn(&mut Window, &mut App) -> AnyView>;

enum ActiveTooltip {
    WaitingForShow { _task: Task<()> },
    Visible(TooltipRequest),
}

type TooltipSlot = Rc<RefCell<Option<ActiveTooltip>>>;

pub type StyleRefinement = Style;

impl Styled for Style {
    fn style(&mut self) -> &mut Style {
        self
    }
}

type Listener<E> = Rc<dyn Fn(&E, &mut Window, &mut App)>;
type ActionHandler = Rc<dyn Fn(&dyn Any, &mut Window, &mut App)>;

#[derive(Default, Clone)]
pub struct ScrollHandle(Rc<RefCell<ScrollState>>);

#[derive(Default)]
struct ScrollState {
    offset: Point<Pixels>,
    bounds: Bounds<Pixels>,
    content: Size<Pixels>,
    children: Vec<Bounds<Pixels>>,
    to_bottom: bool,
    to_item: Option<usize>,
}

impl ScrollHandle {
    pub fn new() -> ScrollHandle {
        ScrollHandle::default()
    }

    pub fn offset(&self) -> Point<Pixels> {
        self.0.borrow().offset
    }

    pub fn set_offset(&self, offset: Point<Pixels>) {
        let max = self.max_offset();
        self.0.borrow_mut().offset = clamp_offset(offset, max);
    }

    pub fn max_offset(&self) -> Point<Pixels> {
        let s = self.0.borrow();
        Point {
            x: (s.content.width - s.bounds.size.width).max(px(0.)),
            y: (s.content.height - s.bounds.size.height).max(px(0.)),
        }
    }

    pub fn bounds(&self) -> Bounds<Pixels> {
        self.0.borrow().bounds
    }

    pub fn bounds_for_item(&self, index: usize) -> Option<Bounds<Pixels>> {
        self.0.borrow().children.get(index).copied()
    }

    pub fn children_count(&self) -> usize {
        self.0.borrow().children.len()
    }

    pub fn scroll_to_bottom(&self) {
        self.0.borrow_mut().to_bottom = true;
    }

    pub fn scroll_to_item(&self, index: usize) {
        self.0.borrow_mut().to_item = Some(index);
    }

    pub fn scroll_by(&self, delta: Point<Pixels>) {
        let offset = self.offset();
        self.set_offset(Point {
            x: offset.x + delta.x,
            y: offset.y + delta.y,
        });
    }
}

fn clamp_offset(offset: Point<Pixels>, max: Point<Pixels>) -> Point<Pixels> {
    Point {
        x: offset.x.clamp(-max.x, px(0.)),
        y: offset.y.clamp(-max.y, px(0.)),
    }
}

#[derive(Default)]
pub struct Interactivity {
    pub(crate) element_id: Option<ElementId>,
    pub(crate) key_context: Option<KeyContext>,
    pub(crate) focus_handle: Option<FocusHandle>,
    pub(crate) focusable: bool,
    pub base_style: Box<Style>,
    hover_style: Option<Box<Style>>,
    active_style: Option<Box<Style>>,
    focus_style: Option<Box<Style>>,
    group: Option<SharedString>,
    group_hover: Option<(SharedString, Box<Style>)>,
    mouse_down: Vec<(Option<MouseButton>, DispatchPhase, Listener<MouseDownEvent>)>,
    mouse_up: Vec<(Option<MouseButton>, DispatchPhase, Listener<MouseUpEvent>)>,
    mouse_down_out: Vec<Listener<MouseDownEvent>>,
    mouse_up_out: Vec<Listener<MouseUpEvent>>,
    mouse_move: Vec<Listener<MouseMoveEvent>>,
    scroll_wheel: Vec<Listener<ScrollWheelEvent>>,
    click: Vec<Listener<ClickEvent>>,
    hover: Option<Listener<bool>>,
    key_down: Vec<(DispatchPhase, Listener<KeyDownEvent>)>,
    key_up: Vec<(DispatchPhase, Listener<KeyUpEvent>)>,
    modifiers_changed: Vec<Listener<ModifiersChangedEvent>>,
    actions: Vec<(TypeId, DispatchPhase, ActionHandler)>,
    occlude: Option<HitboxBehavior>,
    scroll: Option<ScrollHandle>,
    debug_selector: Option<String>,
    pub(crate) access: Option<Box<AccessNode>>,
    access_role: Option<Role>,
    synthetic_children: Option<SyntheticChildren>,
    tooltip_builder: Option<TooltipBuilder>,
    tooltip_show_delay: Option<Duration>,
}

type SyntheticChildren = Box<dyn FnOnce(&mut super::a11y::A11ySubtreeBuilder)>;

struct GroupHovers {
    hitboxes: Vec<(SharedString, Hitbox)>,
}

thread_local! {
    static GROUPS: RefCell<GroupHovers> = const { RefCell::new(GroupHovers { hitboxes: Vec::new() }) };
}

pub struct InteractiveState {
    hovered: bool,
    pressed: bool,
    click_down: bool,
    tooltip: TooltipSlot,
    scroll: ScrollHandle,
}

pub struct Prepainted {
    hitbox: Option<Hitbox>,
    style: Style,
}

impl Interactivity {
    fn needs_hitbox(&self) -> bool {
        self.element_id.is_some()
            || self.focus_handle.is_some()
            || self.hover_style.is_some()
            || self.active_style.is_some()
            || self.group.is_some()
            || !self.mouse_down.is_empty()
            || !self.mouse_up.is_empty()
            || !self.mouse_down_out.is_empty()
            || !self.mouse_up_out.is_empty()
            || !self.mouse_move.is_empty()
            || !self.scroll_wheel.is_empty()
            || !self.click.is_empty()
            || self.hover.is_some()
            || self.occlude.is_some()
            || self.base_style.cursor.is_some()
            || self.base_style.scrolls_x()
            || self.base_style.scrolls_y()
    }

    fn resolved_style(&self, hovered: bool, pressed: bool, focused: bool) -> Style {
        let mut style = Style::default();
        style.refine(&self.base_style);
        if focused {
            if let Some(s) = &self.focus_style {
                style.refine(s);
            }
        }
        if let Some((group, s)) = &self.group_hover {
            let on = GROUPS.with(|g| g.borrow().hitboxes.iter().any(|(name, _)| name == group));
            if on {
                style.refine(s);
            }
        }
        if hovered {
            if let Some(s) = &self.hover_style {
                style.refine(s);
            }
        }
        if pressed {
            if let Some(s) = &self.active_style {
                style.refine(s);
            }
        }
        style
    }
}

pub fn div() -> Div {
    Div {
        interactivity: Interactivity::default(),
        children: Vec::new(),
    }
}

pub struct Div {
    interactivity: Interactivity,
    children: Vec<AnyElement>,
}

pub struct DivLayout {
    children: Vec<LayoutId>,
    style: Style,
}

impl Styled for Div {
    fn style(&mut self) -> &mut Style {
        &mut self.interactivity.base_style
    }
}

impl ParentElement for Div {
    fn extend(&mut self, elements: impl IntoIterator<Item = AnyElement>) {
        self.children.extend(elements);
    }
}

impl InteractiveElement for Div {
    fn interactivity(&mut self) -> &mut Interactivity {
        &mut self.interactivity
    }
}

impl Div {
    fn state(
        &self,
        id: Option<&GlobalElementId>,
        window: &mut Window,
    ) -> (bool, bool, Option<ScrollHandle>) {
        let Some(id) = id else {
            return (false, false, self.interactivity.scroll.clone());
        };
        let tracked = self.interactivity.scroll.clone();
        window.with_element_state::<InteractiveState, _>(id, |state, _| {
            let mut state = state.unwrap_or_else(|| InteractiveState {
                hovered: false,
                pressed: false,
                click_down: false,
                tooltip: TooltipSlot::default(),
                scroll: tracked.clone().unwrap_or_default(),
            });
            if let Some(tracked) = tracked {
                state.scroll = tracked;
            }
            (
                (state.hovered, state.pressed, Some(state.scroll.clone())),
                state,
            )
        })
    }

    fn set_state(id: &GlobalElementId, window: &mut Window, f: impl FnOnce(&mut InteractiveState)) {
        window.with_element_state::<InteractiveState, _>(id, |state, _| {
            let mut state = state.unwrap_or_else(|| InteractiveState {
                hovered: false,
                pressed: false,
                click_down: false,
                tooltip: TooltipSlot::default(),
                scroll: ScrollHandle::default(),
            });
            f(&mut state);
            ((), state)
        })
    }
}

impl Element for Div {
    type RequestLayoutState = DivLayout;
    type PrepaintState = Prepainted;

    fn id(&self) -> Option<ElementId> {
        self.interactivity.element_id.clone()
    }

    fn request_layout(
        &mut self,
        id: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, DivLayout) {
        let (hovered, pressed, _) = self.state(id, window);
        let focused = self
            .interactivity
            .focus_handle
            .as_ref()
            .is_some_and(|f| f.is_focused(window));
        let style = self.interactivity.resolved_style(hovered, pressed, focused);
        let text = Some(style.text.clone());
        let children = window.with_text_style(text, |window| {
            self.children
                .iter_mut()
                .map(|c| c.request_layout(window, cx))
                .collect::<Vec<_>>()
        });
        let layout = window.request_layout(style.clone(), children.iter().copied(), cx);
        (layout, DivLayout { children, style })
    }

    fn prepaint(
        &mut self,
        id: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        layout: &mut DivLayout,
        window: &mut Window,
        cx: &mut App,
    ) -> Prepainted {
        let style = layout.style.clone();
        let hitbox = self
            .interactivity
            .needs_hitbox()
            .then(|| window.insert_hitbox(bounds, self.interactivity.occlude.unwrap_or_default()));
        if let (Some(group), Some(hitbox)) = (&self.interactivity.group, &hitbox) {
            if hitbox.is_hovered(window) {
                GROUPS.with(|g| {
                    g.borrow_mut()
                        .hitboxes
                        .push((group.clone(), hitbox.clone()))
                });
            }
        }
        let (_, _, scroll) = self.state(id, window);
        let scrolls = style.scrolls_x() || style.scrolls_y();
        let mut offset = Point::default();
        if scrolls {
            let content = layout
                .children
                .iter()
                .map(|c| window.layout_bounds(*c))
                .fold(None::<Bounds<Pixels>>, |acc, b| {
                    Some(acc.map_or(b, |a| a.union(&b)))
                });
            let scroll = scroll.unwrap_or_default();
            let mut s = scroll.0.borrow_mut();
            s.bounds = bounds;
            s.content = content
                .map(|c| Size {
                    width: c.right() - bounds.left(),
                    height: c.bottom() - bounds.top(),
                })
                .unwrap_or_default();
            s.children = layout
                .children
                .iter()
                .map(|c| window.layout_bounds(*c))
                .collect();
            let max = Point {
                x: (s.content.width - bounds.size.width).max(px(0.)),
                y: (s.content.height - bounds.size.height).max(px(0.)),
            };
            if std::mem::take(&mut s.to_bottom) {
                s.offset.y = -max.y;
            }
            if let Some(index) = s.to_item.take() {
                if let Some(child) = s.children.get(index).copied() {
                    let top = child.top() - bounds.top();
                    let bottom = child.bottom() - bounds.top();
                    if top + s.offset.y < px(0.) {
                        s.offset.y = -top;
                    } else if bottom + s.offset.y > bounds.size.height {
                        s.offset.y = bounds.size.height - bottom;
                    }
                }
            }
            s.offset = clamp_offset(s.offset, max);
            let scale = window.scale_factor();
            offset = Point {
                x: s.offset.x.on_device_pixels(scale),
                y: s.offset.y.on_device_pixels(scale),
            };
        }
        let mask = style.clips().then_some(ContentMask { bounds });
        window.with_text_style(Some(style.text.clone()), |window| {
            window.with_content_mask(mask, |window| {
                window.with_element_offset(offset, |window| {
                    for child in &mut self.children {
                        child.prepaint(window, cx);
                    }
                })
            })
        });
        Prepainted { hitbox, style }
    }

    fn paint(
        &mut self,
        id: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        _: &mut DivLayout,
        prepainted: &mut Prepainted,
        window: &mut Window,
        cx: &mut App,
    ) {
        let style = prepainted.style.clone();
        if style.is_hidden() {
            return;
        }
        let hitbox = prepainted.hitbox.clone();
        if let Some(group) = &self.interactivity.group {
            GROUPS.with(|g| g.borrow_mut().hitboxes.retain(|(n, _)| n != group));
        }
        let mut access = self.access_node(id, bounds, &style, window);
        if let (Some(node), Some(write)) = (
            access.as_mut(),
            self.interactivity.synthetic_children.take(),
        ) {
            let parent = super::access::node_id(node.id.as_deref().unwrap_or_default());
            let mut builder = super::a11y::A11ySubtreeBuilder::new(parent);
            write(&mut builder);
            node.synthetic = Some(Rc::new(builder.finish()));
        }
        let paint_body = |window: &mut Window, cx: &mut App, me: &mut Div| {
            window.with_opacity(style.opacity, |window| {
                super::painted::note(id, bounds, window.element_opacity());
                me.paint_background(&style, bounds, window);
                if let Some(hitbox) = &hitbox {
                    if let Some(cursor) = style.cursor {
                        window.set_cursor_style(cursor, hitbox);
                    }
                    me.register_mouse(id, hitbox, window);
                }
                let mask = style.clips().then_some(ContentMask { bounds });
                window.with_text_style(Some(style.text.clone()), |window| {
                    window.with_content_mask(mask, |window| {
                        for child in &mut me.children {
                            child.paint(window, cx);
                        }
                    })
                });
                me.paint_border(&style, bounds, window);
            });
        };
        let has_dispatch = self.interactivity.key_context.is_some()
            || self.interactivity.focus_handle.is_some()
            || !self.interactivity.key_down.is_empty()
            || !self.interactivity.key_up.is_empty()
            || !self.interactivity.modifiers_changed.is_empty()
            || !self.interactivity.actions.is_empty();
        let mut body = |window: &mut Window, cx: &mut App| {
            if has_dispatch {
                let context = self.interactivity.key_context.clone();
                let focus = self.interactivity.focus_handle.as_ref().map(|f| f.id);
                let tab = (self.interactivity.focus_handle.as_ref())
                    .filter(|f| f.tab_stop)
                    .map(|f| f.tab_index);
                window.with_dispatch_node(context, focus, |window| {
                    if let Some(index) = tab {
                        window.set_tab_stop(index);
                    }
                    self.register_keys(window);
                    paint_body(window, cx, self)
                })
            } else {
                paint_body(window, cx, self)
            }
        };
        match access {
            Some(node) => window.with_access_node(node, |window| body(window, cx)),
            None => body(window, cx),
        }
        if let Some(selector) = &self.interactivity.debug_selector {
            let label = (self.interactivity.access.as_ref()).and_then(|node| node.label.clone());
            window.note_debug_bounds(selector.clone(), bounds, label);
        }
    }
}

impl Div {
    fn access_node(
        &self,
        id: Option<&GlobalElementId>,
        bounds: Bounds<Pixels>,
        style: &Style,
        window: &Window,
    ) -> Option<AccessNode> {
        let role = self.interactivity.access_role?;
        id?;
        let mut node = self
            .interactivity
            .access
            .as_deref()
            .cloned()
            .unwrap_or_default();
        node.role = Some(role);
        node.bounds = bounds;
        let shown = bounds
            .intersect(&window.content_mask().bounds)
            .intersect(&Bounds::new(Point::default(), window.viewport_size()));
        node.visible = style.opacity.unwrap_or(1.) > 0.
            && shown.size.width > px(0.)
            && shown.size.height > px(0.);
        node.path = id.cloned();
        if let Some(f) = &self.interactivity.focus_handle {
            node.focusable = true;
            node.focused = f.is_focused(window);
            node.focus = Some(f.id);
        }
        if node.id.is_none() {
            node.id = id.map(|g| window.access_id(g));
        }
        Some(node)
    }

    fn paint_background(&self, style: &Style, bounds: Bounds<Pixels>, window: &mut Window) {
        let rem = window.rem_size();
        let radii = radii(style, rem);
        if let Some(shadows) = &style.box_shadow {
            window.paint_shadows(bounds, radii, shadows);
        }
        if let Some(bg) = style.background {
            window.paint_quad(PaintQuad {
                bounds,
                corner_radii: radii,
                background: bg,
                ..PaintQuad::default()
            });
        }
    }

    fn paint_border(&self, style: &Style, bounds: Bounds<Pixels>, window: &mut Window) {
        let rem = window.rem_size();
        let w = |l: Option<super::geometry::AbsoluteLength>| {
            l.map(|l| l.to_pixels(rem)).unwrap_or(px(0.))
        };
        let widths = Edges {
            top: w(style.border_widths.top),
            right: w(style.border_widths.right),
            bottom: w(style.border_widths.bottom),
            left: w(style.border_widths.left),
        };
        if widths == Edges::all(px(0.)) {
            return;
        }
        let Some(color) = style.border_color else {
            return;
        };
        window.paint_quad(PaintQuad {
            bounds,
            corner_radii: radii(style, rem),
            background: super::color::transparent_black().into(),
            border_widths: widths,
            border_color: color,
        });
    }

    fn register_keys(&self, window: &mut Window) {
        for (phase, l) in &self.interactivity.key_down {
            let (phase, l) = (*phase, l.clone());
            window.on_key_event::<KeyDownEvent>(move |e, p, window, cx| {
                if p == phase {
                    l(e, window, cx)
                }
            });
        }
        for (phase, l) in &self.interactivity.key_up {
            let (phase, l) = (*phase, l.clone());
            window.on_key_event::<KeyUpEvent>(move |e, p, window, cx| {
                if p == phase {
                    l(e, window, cx)
                }
            });
        }
        for l in &self.interactivity.modifiers_changed {
            let l = l.clone();
            window.on_key_event::<ModifiersChangedEvent>(move |e, p, window, cx| {
                if p == DispatchPhase::Bubble {
                    l(e, window, cx)
                }
            });
        }
        for (kind, phase, l) in &self.interactivity.actions {
            let (phase, l) = (*phase, l.clone());
            window.on_action(*kind, move |a, p, window, cx| {
                if p == phase {
                    if phase == DispatchPhase::Bubble {
                        cx.stop_propagation();
                    }
                    l(a, window, cx)
                }
            });
        }
    }

    fn register_mouse(&self, id: Option<&GlobalElementId>, hitbox: &Hitbox, window: &mut Window) {
        let i = &self.interactivity;
        for (button, phase, l) in &i.mouse_down {
            let (button, phase, l, hb) = (*button, *phase, l.clone(), hitbox.clone());
            window.on_mouse_event::<MouseDownEvent>(move |e, p, window, cx| {
                if p == phase && button.is_none_or(|b| b == e.button) && hb.is_hovered(window) {
                    l(e, window, cx)
                }
            });
        }
        for (button, phase, l) in &i.mouse_up {
            let (button, phase, l, hb) = (*button, *phase, l.clone(), hitbox.clone());
            window.on_mouse_event::<MouseUpEvent>(move |e, p, window, cx| {
                if p == phase && button.is_none_or(|b| b == e.button) && hb.is_hovered(window) {
                    l(e, window, cx)
                }
            });
        }
        for l in &i.mouse_down_out {
            let (l, hb) = (l.clone(), hitbox.clone());
            window.on_mouse_event::<MouseDownEvent>(move |e, p, window, cx| {
                if p == DispatchPhase::Capture && !hb.bounds.contains(&e.position) {
                    l(e, window, cx)
                }
            });
        }
        for l in &i.mouse_up_out {
            let (l, hb) = (l.clone(), hitbox.clone());
            window.on_mouse_event::<MouseUpEvent>(move |e, p, window, cx| {
                if p == DispatchPhase::Capture && !hb.bounds.contains(&e.position) {
                    l(e, window, cx)
                }
            });
        }
        for l in &i.mouse_move {
            let (l, hb) = (l.clone(), hitbox.clone());
            window.on_mouse_event::<MouseMoveEvent>(move |e, p, window, cx| {
                if p == DispatchPhase::Bubble && hb.is_hovered(window) {
                    l(e, window, cx)
                }
            });
        }
        for l in &i.scroll_wheel {
            let (l, hb) = (l.clone(), hitbox.clone());
            window.on_mouse_event::<ScrollWheelEvent>(move |e, p, window, cx| {
                if p == DispatchPhase::Bubble && hb.should_handle_scroll(window) {
                    l(e, window, cx)
                }
            });
        }
        let Some(id) = id.cloned() else {
            return;
        };
        let restyles = i.hover_style.is_some() || i.hover.is_some() || i.group.is_some();
        if restyles {
            let (hb, on_hover) = (hitbox.clone(), i.hover.clone());
            let view = window.current_view();
            let id = id.clone();
            window.on_mouse_event::<MouseMoveEvent>(move |_, p, window, cx| {
                if p != DispatchPhase::Capture {
                    return;
                }
                let now = hb.is_hovered(window);
                let mut changed = false;
                Div::set_state(&id, window, |s| {
                    changed = s.hovered != now;
                    s.hovered = now;
                });
                if changed {
                    if let Some(on_hover) = &on_hover {
                        on_hover(&now, window, cx);
                    }
                    match view {
                        Some(_) if super::planted("hover-invalidates-root") => window.refresh(),
                        Some(view) => cx.notify(view),
                        None => window.refresh(),
                    }
                }
            });
        }
        if let Some(build) = i.tooltip_builder.clone() {
            let delay = i.tooltip_show_delay.unwrap_or(DEFAULT_TOOLTIP_SHOW_DELAY);
            register_tooltip(&id, hitbox, build, delay, window);
        }
        if i.active_style.is_some() || !i.click.is_empty() {
            let hb = hitbox.clone();
            let view = window.current_view();
            let restyle = i.active_style.is_some();
            let pressed_id = id.clone();
            window.on_mouse_event::<MouseDownEvent>(move |e, p, window, cx| {
                if p == DispatchPhase::Bubble
                    && e.button == MouseButton::Left
                    && hb.is_hovered(window)
                {
                    Div::set_state(&pressed_id, window, |s| s.pressed = true);
                    if restyle {
                        match view {
                            Some(view) => cx.notify(view),
                            None => window.refresh(),
                        }
                    }
                }
            });
            let released_id = id.clone();
            window.on_mouse_event::<MouseUpEvent>(move |_, p, window, cx| {
                if p != DispatchPhase::Capture {
                    return;
                }
                let mut was = false;
                Div::set_state(&released_id, window, |s| {
                    was = s.pressed;
                    s.pressed = false;
                });
                if was && restyle {
                    match view {
                        Some(view) => cx.notify(view),
                        None => window.refresh(),
                    }
                }
            });
        }
        if !i.click.is_empty() {
            let hb = hitbox.clone();
            let down_id = id.clone();
            window.on_mouse_event::<MouseDownEvent>(move |e, p, window, _| {
                if p == DispatchPhase::Capture {
                    let down = e.button == MouseButton::Left && hb.is_hovered(window);
                    Div::set_state(&down_id, window, |s| s.click_down = down);
                }
            });
            let (hb, listeners) = (hitbox.clone(), i.click.clone());
            let click_id = id.clone();
            window.on_mouse_event::<ClickProbe>(move |_, p, window, cx| {
                if p != DispatchPhase::Bubble {
                    return;
                }
                let mut down = false;
                Div::set_state(&click_id, window, |s| {
                    down = std::mem::take(&mut s.click_down)
                });
                if !down || !hb.is_hovered(window) {
                    return;
                }
                let Some(click) = window.pending_click().cloned() else {
                    return;
                };
                for l in &listeners {
                    l(&click, window, cx);
                }
            });
        }
        let scrolls =
            self.interactivity.base_style.scrolls_x() || self.interactivity.base_style.scrolls_y();
        if scrolls {
            let hb = hitbox.clone();
            let view = window.current_view();
            let (sx, sy) = (
                self.interactivity.base_style.scrolls_x(),
                self.interactivity.base_style.scrolls_y(),
            );
            let id = id.clone();
            window.on_mouse_event::<ScrollWheelEvent>(move |e, p, window, cx| {
                if p != DispatchPhase::Bubble || !hb.should_handle_scroll(window) {
                    return;
                }
                let delta = e.delta.pixel_delta(window.line_height());
                let delta = Point {
                    x: if sx { delta.x } else { px(0.) },
                    y: if sy { delta.y } else { px(0.) },
                };
                let mut moved = false;
                Div::set_state(&id, window, |s| {
                    let before = s.scroll.offset();
                    s.scroll.scroll_by(delta);
                    moved = s.scroll.offset() != before;
                });
                if moved {
                    cx.stop_propagation();
                    match view {
                        Some(view) => cx.notify(view),
                        None => window.refresh(),
                    }
                }
            });
        }
    }
}

fn radii(style: &Style, rem: Pixels) -> Corners<Pixels> {
    let r =
        |l: Option<super::geometry::AbsoluteLength>| l.map(|l| l.to_pixels(rem)).unwrap_or(px(0.));
    Corners {
        top_left: r(style.corner_radii.top_left),
        top_right: r(style.corner_radii.top_right),
        bottom_right: r(style.corner_radii.bottom_right),
        bottom_left: r(style.corner_radii.bottom_left),
    }
}

pub trait InteractiveElement: Sized {
    fn interactivity(&mut self) -> &mut Interactivity;

    fn id(mut self, id: impl Into<ElementId>) -> Stateful<Self> {
        self.interactivity().element_id = Some(id.into());
        Stateful { element: self }
    }

    fn track_focus(mut self, handle: &FocusHandle) -> Self {
        self.interactivity().focus_handle = Some(handle.clone());
        self
    }

    fn key_context(mut self, context: impl Into<KeyContext>) -> Self {
        self.interactivity().key_context = Some(context.into());
        self
    }

    fn hover(mut self, f: impl FnOnce(Style) -> Style) -> Self {
        self.interactivity().hover_style = Some(Box::new(f(Style::default())));
        self
    }

    fn focus(mut self, f: impl FnOnce(Style) -> Style) -> Self {
        self.interactivity().focus_style = Some(Box::new(f(Style::default())));
        self
    }

    fn group(mut self, name: impl Into<SharedString>) -> Self {
        self.interactivity().group = Some(name.into());
        self
    }

    fn group_hover(
        mut self,
        name: impl Into<SharedString>,
        f: impl FnOnce(Style) -> Style,
    ) -> Self {
        self.interactivity().group_hover = Some((name.into(), Box::new(f(Style::default()))));
        self
    }

    fn on_mouse_down(
        mut self,
        button: MouseButton,
        listener: impl Fn(&MouseDownEvent, &mut Window, &mut App) + 'static,
    ) -> Self {
        self.interactivity().mouse_down.push((
            Some(button),
            DispatchPhase::Bubble,
            Rc::new(listener),
        ));
        self
    }

    fn on_any_mouse_down(
        mut self,
        listener: impl Fn(&MouseDownEvent, &mut Window, &mut App) + 'static,
    ) -> Self {
        self.interactivity()
            .mouse_down
            .push((None, DispatchPhase::Bubble, Rc::new(listener)));
        self
    }

    fn capture_any_mouse_down(
        mut self,
        listener: impl Fn(&MouseDownEvent, &mut Window, &mut App) + 'static,
    ) -> Self {
        self.interactivity()
            .mouse_down
            .push((None, DispatchPhase::Capture, Rc::new(listener)));
        self
    }

    fn on_mouse_up(
        mut self,
        button: MouseButton,
        listener: impl Fn(&MouseUpEvent, &mut Window, &mut App) + 'static,
    ) -> Self {
        self.interactivity().mouse_up.push((
            Some(button),
            DispatchPhase::Bubble,
            Rc::new(listener),
        ));
        self
    }

    fn on_mouse_down_out(
        mut self,
        listener: impl Fn(&MouseDownEvent, &mut Window, &mut App) + 'static,
    ) -> Self {
        self.interactivity().mouse_down_out.push(Rc::new(listener));
        self
    }

    fn on_mouse_up_out(
        mut self,
        _button: MouseButton,
        listener: impl Fn(&MouseUpEvent, &mut Window, &mut App) + 'static,
    ) -> Self {
        self.interactivity().mouse_up_out.push(Rc::new(listener));
        self
    }

    fn on_mouse_move(
        mut self,
        listener: impl Fn(&MouseMoveEvent, &mut Window, &mut App) + 'static,
    ) -> Self {
        self.interactivity().mouse_move.push(Rc::new(listener));
        self
    }

    fn on_scroll(
        mut self,
        listener: impl Fn(&ScrollWheelEvent, &mut Window, &mut App) + 'static,
    ) -> Self {
        self.interactivity().scroll_wheel.push(Rc::new(listener));
        self
    }

    fn on_key_down(
        mut self,
        listener: impl Fn(&KeyDownEvent, &mut Window, &mut App) + 'static,
    ) -> Self {
        self.interactivity()
            .key_down
            .push((DispatchPhase::Bubble, Rc::new(listener)));
        self
    }

    fn capture_key_down(
        mut self,
        listener: impl Fn(&KeyDownEvent, &mut Window, &mut App) + 'static,
    ) -> Self {
        self.interactivity()
            .key_down
            .push((DispatchPhase::Capture, Rc::new(listener)));
        self
    }

    fn on_key_up(
        mut self,
        listener: impl Fn(&KeyUpEvent, &mut Window, &mut App) + 'static,
    ) -> Self {
        self.interactivity()
            .key_up
            .push((DispatchPhase::Bubble, Rc::new(listener)));
        self
    }

    fn on_modifiers_changed(
        mut self,
        listener: impl Fn(&ModifiersChangedEvent, &mut Window, &mut App) + 'static,
    ) -> Self {
        self.interactivity()
            .modifiers_changed
            .push(Rc::new(listener));
        self
    }

    fn on_action<A: Action>(
        mut self,
        listener: impl Fn(&A, &mut Window, &mut App) + 'static,
    ) -> Self {
        self.interactivity().actions.push((
            TypeId::of::<A>(),
            DispatchPhase::Bubble,
            Rc::new(move |a, window, cx| {
                if let Some(a) = a.downcast_ref::<A>() {
                    listener(a, window, cx)
                }
            }),
        ));
        self
    }

    fn capture_action<A: Action>(
        mut self,
        listener: impl Fn(&A, &mut Window, &mut App) + 'static,
    ) -> Self {
        self.interactivity().actions.push((
            TypeId::of::<A>(),
            DispatchPhase::Capture,
            Rc::new(move |a, window, cx| {
                if let Some(a) = a.downcast_ref::<A>() {
                    listener(a, window, cx)
                }
            }),
        ));
        self
    }

    fn occlude(mut self) -> Self {
        self.interactivity().occlude = Some(HitboxBehavior::BlockMouse);
        self
    }

    fn block_mouse_except_scroll(mut self) -> Self {
        self.interactivity().occlude = Some(HitboxBehavior::BlockMouseExceptScroll);
        self
    }

    fn debug_selector(mut self, f: impl FnOnce() -> String) -> Self {
        self.interactivity().debug_selector = Some(f());
        self
    }
}

pub trait StatefulInteractiveElement: InteractiveElement {
    fn focusable(mut self) -> Self {
        self.interactivity().focusable = true;
        self
    }

    fn tooltip(
        mut self,
        build_tooltip: impl Fn(&mut Window, &mut App) -> AnyView + 'static,
    ) -> Self {
        self.interactivity().tooltip_builder = Some(Rc::new(build_tooltip));
        self
    }

    fn tooltip_show_delay(mut self, delay: Duration) -> Self {
        self.interactivity().tooltip_show_delay = Some(delay);
        self
    }

    fn overflow_scroll(mut self) -> Self {
        let s = &mut self.interactivity().base_style;
        s.overflow.x = Some(super::style::Overflow::Scroll);
        s.overflow.y = Some(super::style::Overflow::Scroll);
        self
    }

    fn overflow_x_scroll(mut self) -> Self {
        self.interactivity().base_style.overflow.x = Some(super::style::Overflow::Scroll);
        self
    }

    fn overflow_y_scroll(mut self) -> Self {
        self.interactivity().base_style.overflow.y = Some(super::style::Overflow::Scroll);
        self
    }

    fn track_scroll(mut self, handle: &ScrollHandle) -> Self {
        self.interactivity().scroll = Some(handle.clone());
        self
    }

    fn active(mut self, f: impl FnOnce(Style) -> Style) -> Self {
        self.interactivity().active_style = Some(Box::new(f(Style::default())));
        self
    }

    fn on_click(mut self, listener: impl Fn(&ClickEvent, &mut Window, &mut App) + 'static) -> Self {
        self.interactivity().click.push(Rc::new(listener));
        self
    }

    fn on_hover(mut self, listener: impl Fn(&bool, &mut Window, &mut App) + 'static) -> Self {
        self.interactivity().hover = Some(Rc::new(listener));
        self
    }

    fn role(mut self, role: Role) -> Self {
        self.interactivity().access_role = Some(role);
        self
    }

    fn a11y_synthetic_children(
        mut self,
        f: impl FnOnce(&mut super::a11y::A11ySubtreeBuilder) + 'static,
    ) -> Self {
        self.interactivity().synthetic_children = Some(Box::new(f));
        self
    }

    fn accessibility_id(self, id: impl Into<SharedString>) -> Self {
        self.access(|n| n.id = Some(id.into().to_string()))
    }

    fn accessibility_label(self, label: impl Into<SharedString>) -> Self {
        self.aria_label(label)
    }

    fn aria_label(self, label: impl Into<SharedString>) -> Self {
        self.access(|n| n.label = Some(label.into().to_string()))
    }

    fn aria_value(self, value: impl Into<SharedString>) -> Self {
        self.access(|n| n.value = Some(value.into().to_string()))
    }

    fn aria_placeholder(self, placeholder: impl Into<SharedString>) -> Self {
        self.access(|n| n.placeholder = Some(placeholder.into().to_string()))
    }

    fn aria_selected(self, selected: bool) -> Self {
        self.access(|n| n.selected = Some(selected))
    }

    fn aria_expanded(self, expanded: bool) -> Self {
        self.access(|n| n.expanded = Some(expanded))
    }

    fn aria_disabled(self, disabled: bool) -> Self {
        self.access(|n| n.disabled = disabled)
    }

    fn aria_active_descendant(self) -> Self {
        self.access(|n| n.active_descendant = Some(String::new()))
    }

    fn aria_position_in_set(self, position: usize) -> Self {
        self.access(|n| n.position_in_set = Some(position))
    }

    fn aria_size_of_set(self, size: usize) -> Self {
        self.access(|n| n.size_of_set = Some(size))
    }

    fn aria_row_index(self, index: usize) -> Self {
        self.access(|n| n.row_index = Some(index))
    }

    fn aria_live(self, politeness: impl Into<SharedString>) -> Self {
        self.access(|n| n.live = Some(politeness.into().to_string()))
    }

    fn access(mut self, f: impl FnOnce(&mut AccessNode)) -> Self {
        let node = self
            .interactivity()
            .access
            .get_or_insert_with(Default::default);
        f(node);
        self
    }
}

pub struct Stateful<E> {
    pub(crate) element: E,
}

impl<E: InteractiveElement> InteractiveElement for Stateful<E> {
    fn interactivity(&mut self) -> &mut Interactivity {
        self.element.interactivity()
    }
}

impl<E: InteractiveElement> StatefulInteractiveElement for Stateful<E> {}

impl<E: Styled> Styled for Stateful<E> {
    fn style(&mut self) -> &mut Style {
        self.element.style()
    }
}

impl<E: ParentElement> ParentElement for Stateful<E> {
    fn extend(&mut self, elements: impl IntoIterator<Item = AnyElement>) {
        self.element.extend(elements)
    }
}

impl<E: Element> Element for Stateful<E> {
    type RequestLayoutState = E::RequestLayoutState;
    type PrepaintState = E::PrepaintState;

    fn id(&self) -> Option<ElementId> {
        self.element.id()
    }

    fn request_layout(
        &mut self,
        id: Option<&GlobalElementId>,
        inspector: Option<&InspectorElementId>,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, Self::RequestLayoutState) {
        self.element.request_layout(id, inspector, window, cx)
    }

    fn prepaint(
        &mut self,
        id: Option<&GlobalElementId>,
        inspector: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        layout: &mut Self::RequestLayoutState,
        window: &mut Window,
        cx: &mut App,
    ) -> Self::PrepaintState {
        self.element
            .prepaint(id, inspector, bounds, layout, window, cx)
    }

    fn paint(
        &mut self,
        id: Option<&GlobalElementId>,
        inspector: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        layout: &mut Self::RequestLayoutState,
        prepaint: &mut Self::PrepaintState,
        window: &mut Window,
        cx: &mut App,
    ) {
        self.element
            .paint(id, inspector, bounds, layout, prepaint, window, cx)
    }
}

fn register_tooltip(
    id: &GlobalElementId,
    hitbox: &Hitbox,
    build: TooltipBuilder,
    delay: Duration,
    window: &mut Window,
) {
    let mut slot = TooltipSlot::default();
    Div::set_state(id, window, |s| slot = s.tooltip.clone());
    if let Some(ActiveTooltip::Visible(request)) = slot.borrow().as_ref() {
        window.request_tooltip(request.clone());
    }
    let (hb, moved) = (hitbox.clone(), slot.clone());
    window.on_mouse_event::<MouseMoveEvent>(move |_, phase, window, cx| {
        let hovered = hb.is_hovered(window);
        let waiting = match moved.borrow().as_ref() {
            None => None,
            Some(ActiveTooltip::WaitingForShow { .. }) => Some(false),
            Some(ActiveTooltip::Visible(_)) => Some(true),
        };
        match waiting {
            None if hovered && phase == DispatchPhase::Bubble => {
                let weak = Rc::downgrade(&moved);
                let handle = window.window_handle();
                let build = build.clone();
                let task = cx.spawn(async move |cx| {
                    cx.background_executor().timer(delay).await;
                    let Some(slot) = weak.upgrade() else {
                        return;
                    };
                    let _ = cx.update_window(handle, |_, window, cx| {
                        let view = build(window, cx);
                        let mouse_position = window.mouse_position();
                        *slot.borrow_mut() = Some(ActiveTooltip::Visible(TooltipRequest {
                            view,
                            mouse_position,
                        }));
                        window.refresh();
                    });
                });
                *moved.borrow_mut() = Some(ActiveTooltip::WaitingForShow { _task: task });
            }
            Some(false) if !hovered => {
                moved.borrow_mut().take();
            }
            Some(true) if !hovered && phase == DispatchPhase::Capture => {
                moved.borrow_mut().take();
                window.refresh();
            }
            _ => {}
        }
    });
    let pressed = slot;
    window.on_mouse_event::<MouseDownEvent>(move |_, phase, window, _| {
        if phase == DispatchPhase::Capture
            && matches!(pressed.borrow_mut().take(), Some(ActiveTooltip::Visible(_)))
        {
            window.refresh();
        }
    });
}
