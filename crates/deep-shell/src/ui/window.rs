use std::any::{Any, TypeId};
use std::cell::RefCell;
use std::collections::{HashMap, HashSet};
use std::marker::PhantomData;
use std::ops::Range;
use std::rc::Rc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use crate::bands::Band;

use super::app::{App, AppContext, Context, Entity, EntityId};
use super::color::{transparent_black, Fill, Hsla};
use super::element::{AnyElement, AnyView, ElementId, GlobalElementId, Render};
use super::events::{Capslock, ClickEvent, DispatchPhase, MouseButton, MouseDownEvent};
use super::geometry::{px, size, Bounds, Corners, Edges, Pixels, Point, Size};
use super::keys::{KeyContext, Keystroke, Modifiers};
use super::layout::{AvailableSpace, LayoutEngine, LayoutId, Measure};
use super::scene::{DamageKeys, Primitive};
use super::style::{CursorStyle, Style, TextStyle};
use super::text_system::{TextSystem, WindowTextSystem};

mod chrome;
mod dispatch;
mod draw;
mod focus;
mod hit_test;
mod paint;
mod view_reuse;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct WindowId(pub(crate) u64);

impl WindowId {
    pub fn as_u64(self) -> u64 {
        self.0
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct AnyWindowHandle {
    id: WindowId,
}

impl AnyWindowHandle {
    pub(crate) fn from_id(id: WindowId) -> AnyWindowHandle {
        AnyWindowHandle { id }
    }

    pub fn window_id(&self) -> WindowId {
        self.id
    }

    pub fn update<C: AppContext, R>(
        &self,
        cx: &mut C,
        f: impl FnOnce(AnyView, &mut Window, &mut App) -> R,
    ) -> Result<R, WindowError> {
        cx.update_app(|cx| {
            cx.update_window(self.id, |window, cx| {
                let root = window.root.clone().expect("a window has a root view");
                f(root, window, cx)
            })
        })
        .ok_or_else(WindowError::closed)
    }
}

pub struct WindowHandle<V> {
    id: WindowId,
    kind: PhantomData<fn() -> V>,
}

impl<V> Clone for WindowHandle<V> {
    fn clone(&self) -> Self {
        *self
    }
}

impl<V> Copy for WindowHandle<V> {}

impl<V: 'static> WindowHandle<V> {
    pub fn window_id(&self) -> WindowId {
        self.id
    }

    pub fn update<C: AppContext, R>(
        &self,
        cx: &mut C,
        f: impl FnOnce(&mut V, &mut Window, &mut Context<V>) -> R,
    ) -> Result<R, WindowError> {
        cx.update_app(|cx| {
            cx.update_window(self.id, |window, cx| {
                let root = window
                    .root
                    .clone()
                    .and_then(|root| root.downcast::<V>().ok())
                    .expect("the window's root view has the handle's type");
                root.update(cx, |view, cx| f(view, window, cx))
            })
        })
        .ok_or_else(WindowError::closed)
    }

    pub fn entity<C: AppContext>(&self, cx: &C) -> Result<Entity<V>, WindowError> {
        cx.read_app(|cx| {
            cx.windows
                .get(&self.id)
                .and_then(Option::as_ref)
                .and_then(|window| window.root.clone())
                .and_then(|root| root.downcast::<V>().ok())
        })
        .ok_or_else(WindowError::closed)
    }
}

impl<V> From<WindowHandle<V>> for AnyWindowHandle {
    fn from(h: WindowHandle<V>) -> AnyWindowHandle {
        AnyWindowHandle { id: h.id }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct FocusId(u64);

#[derive(Default)]
pub(crate) struct FocusCounts {
    counts: Mutex<HashMap<FocusId, usize>>,
}

pub struct FocusHandle {
    pub id: FocusId,
    counts: Arc<FocusCounts>,
    pub tab_index: isize,
    pub tab_stop: bool,
}

impl Clone for FocusHandle {
    fn clone(&self) -> Self {
        *self
            .counts
            .counts
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .entry(self.id)
            .or_default() += 1;
        FocusHandle {
            id: self.id,
            counts: self.counts.clone(),
            tab_index: self.tab_index,
            tab_stop: self.tab_stop,
        }
    }
}

impl Drop for FocusHandle {
    fn drop(&mut self) {
        let mut counts = self.counts.counts.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(n) = counts.get_mut(&self.id) {
            *n -= 1;
            if *n == 0 {
                counts.remove(&self.id);
            }
        }
    }
}

impl PartialEq for FocusHandle {
    fn eq(&self, o: &Self) -> bool {
        self.id == o.id
    }
}

impl Eq for FocusHandle {}

impl std::fmt::Debug for FocusHandle {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "FocusHandle({})", self.id.0)
    }
}

static NEXT_FOCUS: AtomicU64 = AtomicU64::new(1);

impl FocusHandle {
    pub(crate) fn for_id(id: FocusId, counts: &Arc<FocusCounts>) -> Option<FocusHandle> {
        let mut held = counts.counts.lock().unwrap_or_else(|e| e.into_inner());
        let n = held.get_mut(&id)?;
        *n += 1;
        Some(FocusHandle {
            id,
            counts: counts.clone(),
            tab_index: 0,
            tab_stop: false,
        })
    }

    pub(crate) fn new(counts: &Arc<FocusCounts>) -> FocusHandle {
        let id = FocusId(NEXT_FOCUS.fetch_add(1, Ordering::Relaxed));
        counts
            .counts
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(id, 1);
        FocusHandle {
            id,
            counts: counts.clone(),
            tab_index: 0,
            tab_stop: false,
        }
    }

    pub fn tab_index(mut self, index: isize) -> Self {
        self.tab_index = index;
        self
    }

    pub fn tab_stop(mut self, stop: bool) -> Self {
        self.tab_stop = stop;
        self
    }

    pub fn focus(&self, window: &mut Window, cx: &mut App) {
        window.focus(self, cx);
    }

    pub fn is_focused(&self, window: &Window) -> bool {
        window.focus == Some(self.id)
    }

    pub fn contains_focused(&self, window: &Window, _: &App) -> bool {
        window.focus_path().contains(&self.id)
    }

    pub fn within_focused(&self, window: &Window, _: &App) -> bool {
        match window.focus {
            Some(focused) => window.focus_path_of(self.id).contains(&focused),
            None => false,
        }
    }
}

pub trait Focusable: 'static {
    fn focus_handle(&self, cx: &App) -> FocusHandle;
}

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

#[derive(Clone, Debug, Default, PartialEq)]
pub struct PaintQuad {
    pub bounds: Bounds<Pixels>,
    pub corner_radii: Corners<Pixels>,
    pub background: Fill,
    pub border_widths: Edges<Pixels>,
    pub border_color: Hsla,
}

impl PaintQuad {
    pub fn corner_radii(mut self, r: impl Into<Corners<Pixels>>) -> Self {
        self.corner_radii = r.into();
        self
    }

    pub fn border_widths(mut self, w: impl Into<Edges<Pixels>>) -> Self {
        self.border_widths = w.into();
        self
    }

    pub fn border_color(mut self, c: impl Into<Hsla>) -> Self {
        self.border_color = c.into();
        self
    }

    pub fn background(mut self, c: impl Into<Fill>) -> Self {
        self.background = c.into();
        self
    }
}

impl From<Pixels> for Corners<Pixels> {
    fn from(v: Pixels) -> Self {
        Corners::all(v)
    }
}

impl From<Pixels> for Edges<Pixels> {
    fn from(v: Pixels) -> Self {
        Edges::all(v)
    }
}

pub fn fill(bounds: Bounds<Pixels>, background: impl Into<Fill>) -> PaintQuad {
    PaintQuad {
        bounds,
        background: background.into(),
        ..PaintQuad::default()
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum BorderStyle {
    #[default]
    Solid,
}

pub fn quad(
    bounds: Bounds<Pixels>,
    corner_radii: impl Into<Corners<Pixels>>,
    background: impl Into<Fill>,
    border_widths: impl Into<Edges<Pixels>>,
    border_color: impl Into<Hsla>,
    _: BorderStyle,
) -> PaintQuad {
    PaintQuad {
        bounds,
        corner_radii: corner_radii.into(),
        background: background.into(),
        border_widths: border_widths.into(),
        border_color: border_color.into(),
    }
}

pub fn outline(bounds: Bounds<Pixels>, color: impl Into<Hsla>, style: BorderStyle) -> PaintQuad {
    quad(
        bounds,
        px(0.),
        transparent_black(),
        px(1.),
        color.into(),
        style,
    )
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
}

#[derive(Clone)]
struct ViewEntry {
    bounds: Bounds<Pixels>,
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

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum WindowBounds {
    Windowed(Bounds<Pixels>),
    Maximized(Bounds<Pixels>),
    Fullscreen(Bounds<Pixels>),
}

impl Default for WindowBounds {
    fn default() -> Self {
        WindowBounds::Windowed(Bounds::default())
    }
}

impl WindowBounds {
    pub fn get_bounds(&self) -> Bounds<Pixels> {
        match self {
            WindowBounds::Windowed(b)
            | WindowBounds::Maximized(b)
            | WindowBounds::Fullscreen(b) => *b,
        }
    }

    pub fn centered(display_id: Option<DisplayId>, size: Size<Pixels>, cx: &App) -> WindowBounds {
        WindowBounds::Windowed(Bounds::centered(display_id, size, cx))
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct TitlebarOptions {
    pub title: Option<super::element::SharedString>,
    pub appears_transparent: bool,
    pub traffic_light_position: Option<Point<Pixels>>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum WindowKind {
    #[default]
    Normal,
    PopUp,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct DisplayId(pub(crate) u64);

impl DisplayId {
    pub fn new(id: u64) -> DisplayId {
        DisplayId(id)
    }
}

impl From<u64> for DisplayId {
    fn from(id: u64) -> DisplayId {
        DisplayId(id)
    }
}

impl From<DisplayId> for u64 {
    fn from(id: DisplayId) -> u64 {
        id.0
    }
}

#[derive(Clone, Debug)]
pub struct WindowOptions {
    pub window_bounds: Option<WindowBounds>,
    pub titlebar: Option<TitlebarOptions>,
    pub focus: bool,
    pub show: bool,
    pub kind: WindowKind,
    pub app_owns_titlebar_drag: bool,
    pub display_id: Option<DisplayId>,
    pub window_min_size: Option<Size<Pixels>>,
    pub inactive_frame_interval: Option<Duration>,
}

impl Default for WindowOptions {
    fn default() -> Self {
        WindowOptions {
            window_bounds: None,
            titlebar: Some(TitlebarOptions::default()),
            focus: true,
            show: true,
            kind: WindowKind::Normal,
            app_owns_titlebar_drag: false,
            display_id: None,
            window_min_size: None,
            inactive_frame_interval: Some(super::pacing::INACTIVE_FRAME_INTERVAL),
        }
    }
}

#[derive(Debug)]
pub struct WindowError(pub String);

impl std::fmt::Display for WindowError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for WindowError {}

impl WindowError {
    fn closed() -> WindowError {
        WindowError("the window is closed".into())
    }
}

pub fn open_window<V: Render>(
    options: WindowOptions,
    cx: &mut App,
    build: impl FnOnce(&mut Window, &mut App) -> Entity<V>,
) -> Result<(AnyWindowHandle, Entity<V>), WindowError> {
    let mut built = None;
    let handle = cx.open_window(options, |window, cx| {
        let view = build(window, cx);
        built = Some(view.clone());
        view
    })?;
    let view = built.ok_or_else(|| WindowError("the window built no view".into()))?;
    Ok((handle.into(), view))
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
    next_frame: Vec<FrameCallback>,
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

    pub(crate) fn wants_next_frame(&self) -> bool {
        !self.next_frame.is_empty()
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
            Some(view) => window.mark_view_dirty(view),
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

    pub fn redraw_in_frame(&mut self, view: EntityId) {
        self.dirty_views.insert(view);
    }

    pub fn with_access_node<R>(&mut self, node: AccessNode, f: impl FnOnce(&mut Window) -> R) -> R {
        let index = self.next.access.len();
        self.next.access.push(AccessNode {
            parent: self.access_stack.last().copied(),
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

pub(crate) struct ClickProbe;

impl App {
    pub fn open_window<V: Render>(
        &mut self,
        options: WindowOptions,
        build: impl FnOnce(&mut Window, &mut App) -> Entity<V>,
    ) -> Result<WindowHandle<V>, WindowError> {
        let id = WindowId(self.next_window);
        self.next_window += 1;
        let mut window = Box::new(Window::new(
            id,
            &options,
            &self.focus_counts,
            self.text_system.clone(),
        ));
        window.visible |= self.dispatcher().is_test();
        self.notified.insert(id, HashSet::new());
        let root = build(&mut window, self);
        window.set_root(root.into());
        self.windows.insert(id, Some(window));
        Ok(WindowHandle {
            id,
            kind: PhantomData,
        })
    }

    pub fn draw_window(&mut self, id: WindowId) -> Option<DrawnFrame> {
        self.update_window(id, |window, cx| window.run_next_frame(cx));
        self.update_window(id, |window, cx| {
            let notified = cx.take_notified(id);
            window.invalidate(&notified);
            cx.give_back_notified(id, notified);
            let armed = std::mem::take(&mut window.next_frame);
            let drawn = window.draw(cx);
            window.next_frame.splice(0..0, armed);
            drawn
        })
        .flatten()
    }

    pub fn window_needs_draw(&mut self, id: WindowId) -> bool {
        self.update_window(id, |window, cx| {
            let notified = cx.take_notified(id);
            window.invalidate(&notified);
            cx.give_back_notified(id, notified);
            window.is_dirty()
        })
        .unwrap_or(false)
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
