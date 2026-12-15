use std::any::{Any, TypeId};
use std::cell::{Cell, RefCell};
use std::collections::{HashMap, HashSet};
use std::ops::Range;
use std::rc::Rc;
use std::sync::Arc;
use std::time::Duration;

use crate::bands::Band;

use super::app::{App, Entity, EntityId};
use super::element::{AnyElement, AnyView, ElementId, GlobalElementId, IntoElement};
use super::events::{Capslock, ClickEvent, DispatchPhase, MouseButton, MouseDownEvent};
use super::geometry::{px, size, Bounds, Pixels, Point, Size};
use super::keys::{KeyContext, Keystroke, Modifiers};
use super::layout::{AvailableSpace, LayoutEngine, LayoutId, Measure};
use super::scene::{damage, DamageKeys, Primitive};
use super::style::{CursorStyle, Style, TextStyle};
use super::text_system::{TextSystem, WindowTextSystem};

mod chrome;
mod dispatch;
mod focus;
mod handle;
mod in_place;
mod options;
mod paint;
mod reuse;

pub(crate) use dispatch::ClickProbe;
pub(crate) use focus::FocusCounts;
pub use focus::{FocusHandle, FocusId, Focusable};
pub use handle::{open_window, AnyWindowHandle, WindowError, WindowHandle, WindowId};
pub use options::{DisplayId, TitlebarOptions, WindowBounds, WindowKind, WindowOptions};
pub use paint::{fill, outline, quad, BorderStyle, PaintQuad};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct HitboxId(u64);

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum HitboxBehavior {
    #[default]
    Normal,
    BlockMouse,
    BlockMouseExceptScroll,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Hitbox {
    pub id: HitboxId,
    pub bounds: Bounds<Pixels>,
    pub content_mask: ContentMask,
    pub behavior: HitboxBehavior,
    pub element: Option<GlobalElementId>,
    pub band: Band,
}

impl Hitbox {
    pub fn is_hovered(&self, window: &Window) -> bool {
        window.hit_test.hovered.contains(&self.id)
    }

    pub fn should_handle_scroll(&self, window: &Window) -> bool {
        window.hit_test.scrollable.contains(&self.id)
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ContentMask {
    pub bounds: Bounds<Pixels>,
}

#[derive(Default)]
struct AccessIds {
    now: HashMap<GlobalElementId, String>,
    last: HashMap<GlobalElementId, String>,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct AccessNode {
    pub id: Option<String>,
    pub role: Option<accesskit::Role>,
    pub label: Option<String>,
    pub value: Option<String>,
    pub placeholder: Option<String>,
    pub selected: Option<bool>,
    pub expanded: Option<bool>,
    pub disabled: bool,
    pub live: Option<String>,
    pub position_in_set: Option<usize>,
    pub size_of_set: Option<usize>,
    pub row_index: Option<usize>,
    pub active_descendant: Option<String>,
    pub focusable: bool,
    pub focused: bool,
    pub focus: Option<FocusId>,
    pub bounds: Bounds<Pixels>,
    pub visible: bool,
    pub parent: Option<usize>,
    pub synthetic: Option<Rc<super::a11y::Synthetic>>,
    pub path: Option<GlobalElementId>,
    pub band: Band,
}

type MouseListener = dyn Fn(&dyn Any, DispatchPhase, &mut Window, &mut App);
type KeyListener = dyn Fn(&dyn Any, DispatchPhase, &mut Window, &mut App);
type ActionListener = dyn Fn(&dyn Any, DispatchPhase, &mut Window, &mut App);
pub type FrameCallback = Box<dyn FnOnce(&mut Window, &mut App)>;

#[derive(Clone, Default)]
struct DispatchNode {
    parent: Option<usize>,
    context: Option<KeyContext>,
    focus: Option<FocusId>,
    tab: Option<isize>,
    key_listeners: Vec<Rc<KeyListener>>,
    action_listeners: Vec<(TypeId, Rc<ActionListener>)>,
}

#[derive(Clone, Default)]
struct Ranges {
    scene: Range<usize>,
    hitboxes: Range<usize>,
    mouse: Range<usize>,
    dispatch: Range<usize>,
    cursors: Range<usize>,
    access: Range<usize>,
}

struct OpenView {
    bounds: Bounds<Pixels>,
    hitboxes: Range<usize>,
    paint: Option<Ranges>,
    placed: Option<Placed>,
}

#[derive(Clone, Default)]
struct Stacks {
    offsets: Vec<Point<Pixels>>,
    masks: Vec<ContentMask>,
    opacities: Vec<f32>,
    bands: Vec<Band>,
    text_styles: Vec<TextStyle>,
    id_stack: Vec<ElementId>,
}

struct Placed {
    view: AnyView,
    view_stack: Vec<EntityId>,
    prepaint: Stacks,
    paint: Stacks,
    dispatch_parent: Cell<Option<usize>>,
    access_parent: Cell<Option<usize>>,
}

#[derive(Clone)]
struct ViewEntry {
    bounds: Bounds<Pixels>,
    placed: Option<Rc<Placed>>,
    ranges: Ranges,
    parent: Option<EntityId>,
    accessed: HashSet<EntityId>,
    states: Vec<StateKey>,
}

type StateKey = (GlobalElementId, TypeId);
type DebugEntry = (Bounds<Pixels>, Option<EntityId>, Option<String>);

#[derive(Default)]
struct Frame {
    scene: Vec<Primitive>,
    hitboxes: Vec<Hitbox>,
    mouse: Vec<Rc<MouseListener>>,
    dispatch: Vec<DispatchNode>,
    cursors: Vec<(HitboxId, CursorStyle)>,
    access: Vec<AccessNode>,
    states: HashMap<StateKey, Box<dyn Any>>,
    views: HashMap<EntityId, ViewEntry>,
    debug: HashMap<String, DebugEntry>,
    tooltip: Option<TooltipRequest>,
}

impl Frame {
    fn clear(&mut self) {
        self.scene.clear();
        self.hitboxes.clear();
        self.mouse.clear();
        self.dispatch.clear();
        self.cursors.clear();
        self.access.clear();
        self.states.clear();
        self.views.clear();
        self.debug.clear();
        self.tooltip = None;
    }
}

#[derive(Clone)]
pub(crate) struct TooltipRequest {
    pub(crate) view: AnyView,
    pub(crate) mouse_position: Point<Pixels>,
}

#[derive(Default)]
struct HitTest {
    hovered: Vec<HitboxId>,
    scrollable: Vec<HitboxId>,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct FrameCounts {
    pub frames: u64,
    pub views_rendered: u64,
    pub views_painted: Vec<EntityId>,
    pub damage: Vec<Bounds<Pixels>>,
}

pub struct DrawnFrame {
    pub damage: Vec<Bounds<Pixels>>,
    pub views_rendered: Vec<EntityId>,
}

pub struct Window {
    id: WindowId,
    pub(crate) options: WindowOptions,
    pub(crate) prompt: Option<AnyView>,
    pub(crate) appearance: super::observe::WindowAppearance,
    pub(crate) appearance_observers: super::observe::WindowObservers,
    pub(crate) bounds_observers: super::observe::WindowObservers,
    pub(crate) activation_observers: super::observe::WindowObservers,
    pub(crate) visibility_observers: super::observe::WindowObservers,
    pub(crate) display_observers: super::observe::WindowObservers,
    pub(crate) display: Option<DisplayId>,
    pub(crate) native_handle: Option<winit::raw_window_handle::RawWindowHandle>,
    origin: Point<Pixels>,
    pub(crate) root: Option<AnyView>,
    title: String,
    viewport: Size<Pixels>,
    scale: f32,
    rem_size: Pixels,
    layout: LayoutEngine,
    spare_layout: Option<LayoutEngine>,
    offsets: Vec<Point<Pixels>>,
    deferred_draws: Vec<(usize, Point<Pixels>, AnyElement)>,
    id_stack: Vec<ElementId>,
    global_ids: HashSet<Arc<[ElementId]>>,
    last_global_ids: HashSet<Arc<[ElementId]>>,
    access_ids: RefCell<AccessIds>,
    masks: Vec<ContentMask>,
    opacities: Vec<f32>,
    bands: Vec<Band>,
    text_styles: Vec<TextStyle>,
    view_stack: Vec<EntityId>,
    dispatch_stack: Vec<usize>,
    access_stack: Vec<usize>,
    open_views: HashMap<EntityId, OpenView>,
    reused: HashMap<EntityId, Ranges>,
    view_states: HashMap<EntityId, Vec<StateKey>>,
    rendered: Frame,
    next: Frame,
    reusable: HashSet<EntityId>,
    dirty_views: HashSet<EntityId>,
    touched: HashSet<EntityId>,
    pub(crate) requests: std::cell::RefCell<Vec<super::requests::WindowRequest>>,
    pub(crate) removed: bool,
    pub(crate) should_close: Option<super::requests::ShouldClose>,
    dirty: bool,
    drawing: bool,
    refreshing: bool,
    next_hitbox: u64,
    hit_test: HitTest,
    mouse_position: Point<Pixels>,
    modifiers: Modifiers,
    capslock: Capslock,
    pressed: Option<MouseButton>,
    mouse_down: Option<MouseDownEvent>,
    pub(crate) focus: Option<FocusId>,
    focus_counts: Arc<FocusCounts>,
    pending_keys: Vec<Keystroke>,
    pub(super) next_frame: Vec<FrameCallback>,
    animating: bool,
    active: bool,
    drawn_with_active: std::cell::Cell<bool>,
    visible: bool,
    counts: FrameCounts,
    rendered_this_frame: Vec<EntityId>,
    pub text: WindowTextSystem,
    default_prevented: bool,
    pub(crate) pending_access: HashMap<EntityId, HashSet<EntityId>>,
    pending_click: Option<ClickEvent>,
    access_press: Option<Option<GlobalElementId>>,
    pointer_inside: bool,
    pub(crate) unseen: super::unseen::Unseen,
    glyphs: Vec<(Bounds<Pixels>, u32, [f32; 4])>,
    spare: Frame,
    damage_keys: DamageKeys,
    input_rate: super::pacing::InputRate,
}

impl Window {
    pub(crate) fn new(
        id: WindowId,
        options: &WindowOptions,
        focus_counts: &Arc<FocusCounts>,
        text_system: Arc<TextSystem>,
    ) -> Window {
        let viewport = options
            .window_bounds
            .map(|b| b.get_bounds().size)
            .filter(|s| s.width.0 > 0. && s.height.0 > 0.)
            .unwrap_or(size(px(1280.), px(800.)));
        Window {
            id,
            root: None,
            title: options
                .titlebar
                .as_ref()
                .and_then(|t| t.title.as_ref())
                .map(|t| t.to_string())
                .unwrap_or_default(),
            options: options.clone(),
            prompt: None,
            appearance: Default::default(),
            appearance_observers: Default::default(),
            bounds_observers: Default::default(),
            activation_observers: Default::default(),
            visibility_observers: Default::default(),
            display_observers: Default::default(),
            display: options.display_id,
            native_handle: None,
            origin: options
                .window_bounds
                .map(|b| b.get_bounds().origin)
                .unwrap_or_default(),
            viewport,
            scale: 1.,
            rem_size: px(16.),
            layout: LayoutEngine::default(),
            spare_layout: None,
            offsets: Vec::new(),
            deferred_draws: Vec::new(),
            id_stack: Vec::new(),
            global_ids: HashSet::new(),
            last_global_ids: HashSet::new(),
            access_ids: RefCell::default(),
            masks: Vec::new(),
            opacities: Vec::new(),
            bands: Vec::new(),
            text_styles: Vec::new(),
            view_stack: Vec::new(),
            dispatch_stack: Vec::new(),
            access_stack: Vec::new(),
            open_views: HashMap::new(),
            reused: HashMap::new(),
            view_states: HashMap::new(),
            rendered: Frame::default(),
            next: Frame::default(),
            reusable: HashSet::new(),
            dirty_views: HashSet::new(),
            touched: HashSet::new(),
            requests: Default::default(),
            removed: false,
            should_close: None,
            dirty: true,
            drawing: false,
            refreshing: false,
            next_hitbox: 1,
            hit_test: HitTest::default(),
            mouse_position: Point::default(),
            modifiers: Modifiers::default(),
            capslock: Capslock::default(),
            pressed: None,
            mouse_down: None,
            focus: None,
            focus_counts: focus_counts.clone(),
            pending_keys: Vec::new(),
            next_frame: Vec::new(),
            animating: false,
            active: options.focus,
            drawn_with_active: std::cell::Cell::new(false),
            visible: options.show,
            counts: FrameCounts::default(),
            rendered_this_frame: Vec::new(),
            text: WindowTextSystem::new(text_system),
            default_prevented: false,
            pending_access: HashMap::new(),
            pending_click: None,
            access_press: None,
            pointer_inside: false,
            unseen: Default::default(),
            glyphs: Vec::new(),
            spare: Frame::default(),
            damage_keys: DamageKeys::default(),
            input_rate: Default::default(),
        }
    }

    pub fn window_handle(&self) -> AnyWindowHandle {
        AnyWindowHandle { id: self.id }
    }

    pub fn window_id(&self) -> WindowId {
        self.id
    }

    pub fn root<V: 'static>(&self) -> Option<Option<Entity<V>>> {
        let root = self.root.clone()?;
        Some(root.downcast::<V>().ok())
    }

    pub fn root_entity_id(&self) -> Option<EntityId> {
        self.root.as_ref().map(AnyView::entity_id)
    }

    pub(crate) fn set_root(&mut self, root: AnyView) {
        self.root = Some(root);
        self.dirty = true;
    }

    pub fn title(&self) -> &str {
        &self.title
    }

    pub fn set_window_title(&mut self, title: &str) {
        self.title = title.to_string();
    }

    pub fn scale_factor(&self) -> f32 {
        self.scale
    }

    pub fn set_scale_factor(&mut self, scale: f32) {
        self.scale = scale;
        self.refresh();
    }

    pub fn viewport_size(&self) -> Size<Pixels> {
        self.viewport
    }

    pub fn bounds(&self) -> Bounds<Pixels> {
        Bounds::new(Point::default(), self.viewport)
    }

    pub fn window_bounds(&self) -> WindowBounds {
        WindowBounds::Windowed(Bounds::new(self.origin, self.viewport))
    }

    pub fn set_origin(&mut self, origin: Point<Pixels>) {
        self.origin = origin;
    }

    pub fn resize(&mut self, viewport: Size<Pixels>) {
        if viewport != self.viewport {
            self.viewport = viewport;
            self.refresh();
        }
    }

    pub fn text_system(&self) -> &WindowTextSystem {
        &self.text
    }

    pub fn rem_size(&self) -> Pixels {
        self.rem_size
    }

    pub fn set_rem_size(&mut self, rem: impl Into<Pixels>) {
        self.rem_size = rem.into();
    }

    pub fn line_height(&self) -> Pixels {
        let style = self.text_style();
        style
            .line_height_in(self.rem_size)
            .unwrap_or_else(|| (style.size(self.rem_size) * 1.3).round())
    }

    pub fn mouse_position(&self) -> Point<Pixels> {
        self.mouse_position
    }

    pub fn modifiers(&self) -> Modifiers {
        self.modifiers
    }

    pub fn capslock(&self) -> Capslock {
        self.capslock
    }

    pub fn is_window_active(&self) -> bool {
        if self.drawing {
            self.drawn_with_active.set(true);
        }
        self.active
    }

    pub fn set_active(&mut self, active: bool, cx: &mut App) {
        if self.active == active {
            return;
        }
        self.active = active;
        let observers = self.activation_observers.clone();
        observers.notify(self, cx);
        if self.drawn_with_active.get() {
            self.refresh();
        }
    }

    pub fn is_visible(&self) -> bool {
        self.visible
    }

    pub fn set_visible(&mut self, visible: bool, cx: &mut App) {
        if self.visible != visible {
            self.visible = visible;
            self.draw_seen();
            let observers = self.visibility_observers.clone();
            observers.notify(self, cx);
        }
    }

    pub fn display_id(&self) -> Option<DisplayId> {
        self.display
    }

    pub(crate) fn set_display(&mut self, display: Option<DisplayId>, cx: &mut App) {
        if self.display != display {
            self.display = display;
            let observers = self.display_observers.clone();
            observers.notify(self, cx);
        }
    }

    pub(crate) fn mark_dirty(&mut self) {
        if !self.drawing {
            self.dirty = true;
        }
    }

    pub fn refresh(&mut self) {
        if !self.drawing {
            self.dirty = true;
            self.refreshing = true;
        }
    }

    pub(crate) fn has_changes(&self) -> bool {
        self.dirty || !self.dirty_views.is_empty()
    }

    pub fn is_dirty(&self) -> bool {
        self.dirty || !self.dirty_views.is_empty() || !self.next_frame.is_empty()
    }

    pub fn on_next_frame(&mut self, f: impl FnOnce(&mut Window, &mut App) + 'static) {
        self.next_frame.push(Box::new(f));
    }

    fn run_next_frame(&mut self, cx: &mut App) {
        for callback in std::mem::take(&mut self.next_frame) {
            callback(self, cx);
        }
    }

    pub fn request_animation_frame(&mut self) {
        let view = self.view_stack.last().copied();
        self.animating = true;
        self.on_next_frame(move |window, _| match view {
            Some(view) => {
                super::test::frame_counts::note_notified(view);
                window.mark_view_dirty(view);
            }
            None => window.refresh(),
        });
    }

    pub fn subscribe<Emitter, Evt>(
        &mut self,
        entity: &Entity<Emitter>,
        cx: &mut App,
        mut on_event: impl FnMut(Entity<Emitter>, &Evt, &mut Window, &mut App) + 'static,
    ) -> super::app::Subscription
    where
        Emitter: super::app::EventEmitter<Evt>,
        Evt: 'static,
    {
        let id = self.id;
        cx.subscribe(entity, move |emitter, event, cx| {
            cx.update_window(id, |window, cx| on_event(emitter, event, window, cx));
        })
    }

    pub fn defer(&self, cx: &mut App, f: impl FnOnce(&mut Window, &mut App) + 'static) {
        let id = self.id;
        cx.defer(move |cx| {
            cx.update_window(id, f);
        });
    }

    pub fn counts(&self) -> &FrameCounts {
        &self.counts
    }

    pub fn take_counts(&mut self) -> FrameCounts {
        std::mem::take(&mut self.counts)
    }

    pub fn current_view(&self) -> Option<EntityId> {
        self.view_stack.last().copied()
    }

    pub(crate) fn invalidate(&mut self, notified: &HashSet<EntityId>) {
        let hit: Vec<EntityId> = self
            .rendered
            .views
            .iter()
            .filter(|(view, entry)| {
                notified.contains(view) || !entry.accessed.is_disjoint(notified)
            })
            .map(|(view, _)| *view)
            .collect();
        for view in hit {
            self.mark_view_dirty(view);
        }
        if let Some(root) = self.root_entity_id() {
            if notified.contains(&root) {
                self.dirty = true;
            }
        }
    }

    fn mark_view_dirty(&mut self, view: EntityId) {
        self.touched.insert(view);
        let mut at = Some(view);
        while let Some(view) = at {
            if !self.dirty_views.insert(view) {
                break;
            }
            at = self.rendered.views.get(&view).and_then(|e| e.parent);
        }
    }

    pub fn draw(&mut self, cx: &mut App) -> Option<DrawnFrame> {
        if !self.is_dirty() {
            return None;
        }
        for callback in std::mem::take(&mut self.next_frame) {
            callback(self, cx);
        }
        self.animating = false;
        let root = self.root.clone()?;
        if let Some(targets) = self.placed_targets() {
            return self.draw_in_place(&targets, cx);
        }
        self.touched.clear();
        let refreshing = std::mem::take(&mut self.refreshing);
        super::test::frame_counts::begin_frame(self.id, refreshing);
        self.drawing = true;
        cx.drawing = Some(self.id);
        std::mem::swap(&mut self.global_ids, &mut self.last_global_ids);
        self.global_ids.clear();
        let access_ids = self.access_ids.get_mut();
        std::mem::swap(&mut access_ids.now, &mut access_ids.last);
        access_ids.now.clear();
        self.reusable.clear();
        if !refreshing {
            self.reusable.extend(
                self.rendered
                    .views
                    .keys()
                    .filter(|v| !self.dirty_views.contains(v))
                    .copied(),
            );
        }
        self.next = std::mem::take(&mut self.spare);
        self.open_views.clear();
        self.reused.clear();
        self.view_states.clear();
        self.pending_access.clear();
        self.layout.clear();
        self.rendered_this_frame.clear();
        super::text_selection::listen(self, cx);
        let mut element = root.into_any_element();
        let available = self.viewport.map(AvailableSpace::Definite);
        self.bands.push(Band::Canvas);
        element.prepaint_as_root(Point::default(), available, self, cx);
        let mut deferred = std::mem::take(&mut self.deferred_draws);
        deferred.sort_by_key(|(priority, _, _)| *priority);
        for (_, origin, child) in &mut deferred {
            self.with_absolute_element_offset(*origin, |window| child.prepaint(window, cx));
        }
        element.paint(self, cx);
        let over_card = super::planted("panel-over-card-band");
        if !over_card {
            for (_, _, child) in &mut deferred {
                child.paint(self, cx);
            }
        }
        self.bands.pop();
        if let Some(prompt) = self.prompt.clone() {
            let mut prompt = prompt.into_any_element();
            self.bands.push(Band::Card);
            prompt.prepaint_as_root(Point::default(), available, self, cx);
            prompt.paint(self, cx);
            self.bands.pop();
        }
        if over_card {
            self.bands.push(Band::Card);
            for (_, _, child) in &mut deferred {
                child.paint(self, cx);
            }
            self.bands.pop();
        }
        let tooltip = self.next.tooltip.take().filter(|_| self.prompt.is_none());
        if let Some(request) = tooltip {
            self.bands.push(Band::Overlay);
            self.paint_tooltip(request, cx);
            self.bands.pop();
        }
        self.finish_frame(cx)
    }

    fn finish_frame(&mut self, cx: &mut App) -> Option<DrawnFrame> {
        let damage = damage(
            &self.rendered.scene,
            &self.next.scene,
            &mut self.damage_keys,
        );
        let mut spare = std::mem::replace(&mut self.rendered, std::mem::take(&mut self.next));
        spare.clear();
        self.spare = spare;
        self.dirty_views.clear();
        self.dirty = false;
        self.drawing = false;
        cx.drawing = None;
        self.update_hit_test();
        if self.pointer_inside {
            let position = self.mouse_position;
            self.simulate_mouse_move(position, cx);
        }
        self.counts.frames += 1;
        self.counts.views_rendered += self.rendered_this_frame.len() as u64;
        self.counts
            .views_painted
            .clone_from(&self.rendered_this_frame);
        self.counts.damage.clone_from(&damage);
        super::test::frame_counts::end_frame(
            &self.rendered_this_frame,
            self.layout.node_count() as u64,
        );
        self.tell_client();
        Some(DrawnFrame {
            damage,
            views_rendered: self.rendered_this_frame.clone(),
        })
    }

    pub(crate) fn request_tooltip(&mut self, request: TooltipRequest) {
        self.next.tooltip = Some(request);
    }

    fn paint_tooltip(&mut self, request: TooltipRequest, cx: &mut App) {
        let mut element = request.view.into_any_element();
        let size = element.layout_as_root(AvailableSpace::min_size(), self, cx);
        let at = request.mouse_position;
        let viewport = self.viewport_size();
        let mut origin = at
            + Point {
                x: px(1.),
                y: px(1.),
            };
        if origin.x + size.width > viewport.width {
            origin.x = (at.x - size.width - px(1.)).max(px(0.));
        }
        if origin.y + size.height > viewport.height {
            origin.y = (at.y - size.height - px(1.)).max(px(0.));
        }
        element.prepaint_at(origin, self, cx);
        element.paint(self, cx);
    }

    pub(crate) fn note_debug_bounds(
        &mut self,
        selector: String,
        bounds: Bounds<Pixels>,
        label: Option<String>,
    ) {
        let view = self.view_stack.last().copied();
        self.next.debug.insert(selector, (bounds, view, label));
    }

    pub fn debug_bounds(&self, selector: &str) -> Option<Bounds<Pixels>> {
        self.rendered
            .debug
            .get(selector)
            .map(|(bounds, _, _)| *bounds)
    }

    pub fn debug_label(&self, selector: &str) -> Option<&str> {
        self.rendered.debug.get(selector)?.2.as_deref()
    }

    pub(crate) fn view_parent(&self, view: EntityId) -> Option<EntityId> {
        self.view_stack.iter().rev().find(|v| **v != view).copied()
    }

    pub fn scene(&self) -> &[Primitive] {
        &self.rendered.scene
    }

    pub fn access_nodes(&self) -> &[AccessNode] {
        &self.rendered.access
    }

    pub fn hitboxes(&self) -> &[Hitbox] {
        &self.rendered.hitboxes
    }

    pub fn hits_at(&self, position: Point<Pixels>) -> Vec<HitboxId> {
        hit_test(&self.rendered.hitboxes, position).0
    }

    fn update_hit_test(&mut self) {
        let HitTest {
            hovered,
            scrollable,
        } = &mut self.hit_test;
        hit_test_into(
            &self.rendered.hitboxes,
            self.mouse_position,
            hovered,
            scrollable,
        );
        if let Some(Some(named)) = &self.access_press {
            let on_its_line = |id: &HitboxId| {
                let hitbox = self.rendered.hitboxes.iter().find(|h| h.id == *id);
                hitbox
                    .and_then(|h| h.element.as_ref())
                    .is_none_or(|e| e.0.starts_with(&named.0) || named.0.starts_with(&e.0))
            };
            hovered.retain(on_its_line);
        }
    }

    pub fn cursor_style(&self) -> CursorStyle {
        self.rendered
            .cursors
            .iter()
            .rev()
            .find(|(id, _)| self.hit_test.hovered.contains(id))
            .map(|(_, style)| *style)
            .unwrap_or_default()
    }

    pub(crate) fn enter_view(&mut self, id: EntityId) {
        self.view_stack.push(id);
    }

    pub(crate) fn leave_view(&mut self) {
        self.view_stack.pop();
    }

    fn mark(&self) -> Ranges {
        let f = &self.next;
        Ranges {
            scene: f.scene.len()..f.scene.len(),
            hitboxes: f.hitboxes.len()..f.hitboxes.len(),
            mouse: f.mouse.len()..f.mouse.len(),
            dispatch: f.dispatch.len()..f.dispatch.len(),
            cursors: f.cursors.len()..f.cursors.len(),
            access: f.access.len()..f.access.len(),
        }
    }

    pub(crate) fn begin_view_prepaint(
        &mut self,
        id: EntityId,
        bounds: Bounds<Pixels>,
        view: Option<AnyView>,
    ) {
        self.rendered_this_frame.push(id);
        let start = self.next.hitboxes.len();
        let placed = view.map(|view| Placed {
            view,
            view_stack: self.view_stack.clone(),
            prepaint: self.stacks(),
            paint: Stacks::default(),
            dispatch_parent: Cell::new(None),
            access_parent: Cell::new(None),
        });
        self.open_views.insert(
            id,
            OpenView {
                bounds,
                hitboxes: start..start,
                paint: None,
                placed,
            },
        );
    }

    fn stacks(&self) -> Stacks {
        Stacks {
            offsets: self.offsets.clone(),
            masks: self.masks.clone(),
            opacities: self.opacities.clone(),
            bands: self.bands.clone(),
            text_styles: self.text_styles.clone(),
            id_stack: self.id_stack.clone(),
        }
    }

    fn swap_stacks(&mut self, stacks: Stacks) -> Stacks {
        Stacks {
            offsets: std::mem::replace(&mut self.offsets, stacks.offsets),
            masks: std::mem::replace(&mut self.masks, stacks.masks),
            opacities: std::mem::replace(&mut self.opacities, stacks.opacities),
            bands: std::mem::replace(&mut self.bands, stacks.bands),
            text_styles: std::mem::replace(&mut self.text_styles, stacks.text_styles),
            id_stack: std::mem::replace(&mut self.id_stack, stacks.id_stack),
        }
    }

    pub(crate) fn end_view_prepaint(&mut self, id: EntityId) {
        let end = self.next.hitboxes.len();
        if let Some(open) = self.open_views.get_mut(&id) {
            open.hitboxes.end = end;
        }
    }

    pub(crate) fn begin_view_paint(&mut self, id: EntityId) {
        let start = self.mark();
        let stacks = self
            .open_views
            .get(&id)
            .is_some_and(|open| open.placed.is_some())
            .then(|| self.stacks());
        let (dispatch, access) = (
            self.dispatch_stack.last().copied(),
            self.access_stack.last().copied(),
        );
        if let Some(open) = self.open_views.get_mut(&id) {
            open.paint = Some(start);
            if let (Some(placed), Some(stacks)) = (&mut open.placed, stacks) {
                placed.paint = stacks;
                placed.dispatch_parent.set(dispatch);
                placed.access_parent.set(access);
            }
        }
    }

    pub(crate) fn end_view_paint(&mut self, id: EntityId) {
        let Some(open) = self.open_views.remove(&id) else {
            return;
        };
        let start = open.paint.unwrap_or_else(|| self.mark());
        let end = self.mark();
        let ranges = Ranges {
            scene: start.scene.start..end.scene.end,
            hitboxes: open.hitboxes,
            mouse: start.mouse.start..end.mouse.end,
            dispatch: start.dispatch.start..end.dispatch.end,
            cursors: start.cursors.start..end.cursors.end,
            access: start.access.start..end.access.end,
        };
        let parent = self.view_stack.last().copied();
        let accessed = self.pending_access.remove(&id).unwrap_or_default();
        let states = self.view_states.remove(&id).unwrap_or_default();
        self.next.views.insert(
            id,
            ViewEntry {
                bounds: open.bounds,
                placed: open.placed.map(Rc::new),
                ranges,
                parent,
                accessed,
                states,
            },
        );
    }

    fn nested_in(&self, view: EntityId, ancestor: EntityId) -> bool {
        let mut at = self.rendered.views.get(&view).and_then(|e| e.parent);
        while let Some(v) = at {
            if v == ancestor {
                return true;
            }
            at = self.rendered.views.get(&v).and_then(|e| e.parent);
        }
        false
    }

    pub(crate) fn access_id(&self, id: &GlobalElementId) -> String {
        let mut ids = self.access_ids.borrow_mut();
        if let Some(found) = ids.now.get(id) {
            return found.clone();
        }
        let made = ids.last.remove(id).unwrap_or_else(|| {
            id.0.iter()
                .map(ToString::to_string)
                .collect::<Vec<_>>()
                .join("/")
        });
        let out = made.clone();
        ids.now.insert(id.clone(), made);
        out
    }

    fn global_id(&mut self) -> GlobalElementId {
        let path = self.id_stack.as_slice();
        if let Some(found) = self.global_ids.get(path) {
            return GlobalElementId(found.clone());
        }
        let made: Arc<[ElementId]> = match self.last_global_ids.get(path) {
            Some(found) => found.clone(),
            None => path.into(),
        };
        self.global_ids.insert(made.clone());
        GlobalElementId(made)
    }

    pub(crate) fn with_global_id_opt<R>(
        &mut self,
        id: Option<ElementId>,
        f: impl FnOnce(Option<&GlobalElementId>, &mut Window) -> R,
    ) -> R {
        match id {
            Some(id) => {
                self.id_stack.push(id);
                let global = self.global_id();
                let out = f(Some(&global), self);
                self.id_stack.pop();
                out
            }
            None => f(None, self),
        }
    }

    pub fn with_id<R>(&mut self, id: impl Into<ElementId>, f: impl FnOnce(&mut Window) -> R) -> R {
        self.with_global_id_opt(Some(id.into()), |_, w| f(w))
    }

    pub fn element_offset(&self) -> Point<Pixels> {
        self.offsets.last().copied().unwrap_or_default()
    }

    pub(crate) fn with_band<R>(&mut self, band: Band, f: impl FnOnce(&mut Self) -> R) -> R {
        self.bands.push(band);
        let out = f(self);
        self.bands.pop();
        out
    }

    pub(crate) fn defer_draw(&mut self, child: AnyElement, origin: Point<Pixels>, priority: usize) {
        self.deferred_draws.push((priority, origin, child));
    }

    pub fn with_absolute_element_offset<R>(
        &mut self,
        offset: Point<Pixels>,
        f: impl FnOnce(&mut Window) -> R,
    ) -> R {
        self.offsets.push(offset);
        let out = f(self);
        self.offsets.pop();
        out
    }

    pub fn with_element_offset<R>(
        &mut self,
        offset: Point<Pixels>,
        f: impl FnOnce(&mut Window) -> R,
    ) -> R {
        let at = self.element_offset() + offset;
        self.offsets.push(at);
        let out = f(self);
        self.offsets.pop();
        out
    }

    pub fn request_layout(
        &mut self,
        style: Style,
        children: impl IntoIterator<Item = LayoutId>,
        _: &mut App,
    ) -> LayoutId {
        let style = style.to_taffy(self.rem_size);
        self.layout.request(style, children)
    }

    pub fn request_measured_layout(
        &mut self,
        style: Style,
        measure: impl FnMut(Size<Option<Pixels>>, Size<AvailableSpace>, &mut Window, &mut App) -> Size<Pixels>
            + 'static,
    ) -> LayoutId {
        let style = style.to_taffy(self.rem_size);
        let measure: Measure = Box::new(measure);
        self.layout.request_measured(style, measure)
    }

    pub fn compute_layout(
        &mut self,
        root: LayoutId,
        available: Size<AvailableSpace>,
        cx: &mut App,
    ) {
        let mut spare = self.spare_layout.take().unwrap_or_default();
        spare.clear();
        let mut engine = std::mem::replace(&mut self.layout, spare);
        engine.compute(root, available, self, cx);
        self.spare_layout = Some(std::mem::replace(&mut self.layout, engine));
    }

    pub fn layout_bounds(&self, id: LayoutId) -> Bounds<Pixels> {
        self.layout.bounds(id, self.element_offset())
    }

    pub fn content_size(&self, id: LayoutId) -> Size<Pixels> {
        self.layout.content_size(id)
    }

    pub fn content_mask(&self) -> ContentMask {
        self.masks.last().copied().unwrap_or(ContentMask {
            bounds: Bounds::new(Point::default(), self.viewport),
        })
    }

    pub fn with_content_mask<R>(
        &mut self,
        mask: Option<ContentMask>,
        f: impl FnOnce(&mut Window) -> R,
    ) -> R {
        match mask {
            Some(mask) => {
                let mask = ContentMask {
                    bounds: mask.bounds.intersect(&self.content_mask().bounds),
                };
                self.masks.push(mask);
                let out = f(self);
                self.masks.pop();
                out
            }
            None => f(self),
        }
    }

    pub(crate) fn element_opacity(&self) -> f32 {
        self.opacities.last().copied().unwrap_or(1.)
    }

    pub fn with_opacity<R>(&mut self, opacity: Option<f32>, f: impl FnOnce(&mut Window) -> R) -> R {
        match opacity {
            Some(o) => {
                let o = o * self.opacities.last().copied().unwrap_or(1.);
                self.opacities.push(o);
                let out = f(self);
                self.opacities.pop();
                out
            }
            None => f(self),
        }
    }

    pub fn text_style(&self) -> TextStyle {
        let mut style = TextStyle::default();
        for s in &self.text_styles {
            style.refine(s);
        }
        style
    }

    pub fn with_text_style<R>(
        &mut self,
        style: Option<TextStyle>,
        f: impl FnOnce(&mut Window) -> R,
    ) -> R {
        match style {
            Some(style) => {
                self.text_styles.push(style);
                let out = f(self);
                self.text_styles.pop();
                out
            }
            None => f(self),
        }
    }

    pub fn insert_hitbox(&mut self, bounds: Bounds<Pixels>, behavior: HitboxBehavior) -> Hitbox {
        let id = HitboxId(self.next_hitbox);
        self.next_hitbox += 1;
        let hitbox = Hitbox {
            id,
            bounds,
            content_mask: self.content_mask(),
            behavior,
            element: (!self.id_stack.is_empty()).then(|| self.global_id()),
            band: self.bands.last().copied().unwrap_or_default(),
        };
        self.next.hitboxes.push(hitbox.clone());
        hitbox
    }

    pub fn set_cursor_style(&mut self, style: CursorStyle, hitbox: &Hitbox) {
        self.next.cursors.push((hitbox.id, style));
    }

    pub fn redraw_in_frame(&mut self, view: EntityId) {
        self.reusable.remove(&view);
        self.dirty_views.insert(view);
    }

    pub fn with_access_node<R>(&mut self, node: AccessNode, f: impl FnOnce(&mut Window) -> R) -> R {
        let index = self.next.access.len();
        self.next.access.push(AccessNode {
            parent: self.access_stack.last().copied(),
            band: self.bands.last().copied().unwrap_or_default(),
            ..node
        });
        self.access_stack.push(index);
        let out = f(self);
        self.access_stack.pop();
        out
    }

    pub fn with_element_state<S: 'static, R>(
        &mut self,
        id: &GlobalElementId,
        f: impl FnOnce(Option<S>, &mut Window) -> (R, S),
    ) -> R {
        let key = (id.clone(), TypeId::of::<S>());
        if !self.drawing {
            let state = self
                .rendered
                .states
                .remove(&key)
                .and_then(|s| s.downcast::<S>().ok())
                .map(|s| *s);
            let (out, state) = f(state, self);
            self.rendered.states.insert(key, Box::new(state));
            return out;
        }
        let state = self
            .next
            .states
            .remove(&key)
            .or_else(|| self.rendered.states.remove(&key))
            .and_then(|s| s.downcast::<S>().ok())
            .map(|s| *s);
        let (out, state) = f(state, self);
        if let Some(view) = self.view_stack.last() {
            let keys = self.view_states.entry(*view).or_default();
            if !keys.contains(&key) {
                keys.push(key.clone());
            }
        }
        self.next.states.insert(key, Box::new(state));
        out
    }

    pub fn use_keyed_state<S: 'static>(
        &mut self,
        key: impl Into<ElementId>,
        cx: &mut App,
        init: impl FnOnce(&mut Window, &mut App) -> S,
    ) -> Entity<S> {
        let key = key.into();
        self.id_stack.push(key);
        let global = self.global_id();
        self.id_stack.pop();
        self.with_element_state::<Entity<S>, _>(&global, |state, window| {
            let entity = state.unwrap_or_else(|| {
                let value = init(window, cx);
                cx.new(|_| value)
            });
            (entity.clone(), entity)
        })
    }

    pub(crate) fn frame_interval(&self, display: Duration) -> Duration {
        super::pacing::frame_interval(
            display,
            self.active,
            self.input_rate.is_high(std::time::Instant::now()),
            self.options.inactive_frame_interval,
        )
    }
}

fn hit_test(hitboxes: &[Hitbox], position: Point<Pixels>) -> (Vec<HitboxId>, Vec<HitboxId>) {
    let mut hovered = Vec::new();
    let mut scrollable = Vec::new();
    hit_test_into(hitboxes, position, &mut hovered, &mut scrollable);
    (hovered, scrollable)
}

fn hit_test_into(
    hitboxes: &[Hitbox],
    position: Point<Pixels>,
    hovered: &mut Vec<HitboxId>,
    scrollable: &mut Vec<HitboxId>,
) {
    hovered.clear();
    scrollable.clear();
    let mut blocked = false;
    let top_first = [Band::Card, Band::Overlay, Band::Panel, Band::Canvas];
    'bands: for band in top_first {
        for hitbox in hitboxes.iter().rev().filter(|hitbox| hitbox.band == band) {
            let inside =
                hitbox.content_mask.bounds.contains(&position) && hitbox.bounds.contains(&position);
            if !inside {
                continue;
            }
            if !blocked {
                hovered.push(hitbox.id);
            }
            scrollable.push(hitbox.id);
            match hitbox.behavior {
                HitboxBehavior::Normal => {}
                HitboxBehavior::BlockMouseExceptScroll => blocked = true,
                HitboxBehavior::BlockMouse => break 'bands,
            }
        }
    }
}

impl winit::raw_window_handle::HasWindowHandle for Window {
    fn window_handle(
        &self,
    ) -> Result<winit::raw_window_handle::WindowHandle<'_>, winit::raw_window_handle::HandleError>
    {
        let raw = self
            .native_handle
            .ok_or(winit::raw_window_handle::HandleError::Unavailable)?;
        Ok(unsafe { winit::raw_window_handle::WindowHandle::borrow_raw(raw) })
    }
}
