use std::any::{Any, TypeId};
use std::cell::{Cell, RefCell};
use std::collections::{HashMap, HashSet};
use std::marker::PhantomData;
use std::ops::Range;
use std::rc::Rc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use deep_text::{Shaped, PAGE, PHASES};

use crate::bands::Band;

use super::app::{App, AppContext, Context, Entity, EntityId};
use super::color::{transparent_black, Fill, Hsla};
use super::element::{AnyElement, AnyView, ElementId, GlobalElementId, IntoElement, Render};
use super::events::{
    Capslock, ClickEvent, DispatchPhase, KeyDownEvent, KeyUpEvent, ModifiersChangedEvent,
    MouseButton, MouseDownEvent, MouseMoveEvent, MouseUpEvent, PlatformInput,
};
use super::geometry::{px, size, Bounds, Corners, Edges, Pixels, Point, Size};
use super::keys::{Action, KeyContext, Keystroke, Matched, Modifiers};
use super::layout::{AvailableSpace, LayoutEngine, LayoutId, Measure};
use super::path::Path;
use super::scene::{damage, DamageKeys, Paint, Primitive, RenderImage};
use super::style::{CursorStyle, Style, TextStyle};
use super::text_system::{TextSystem, WindowTextSystem};

mod chrome;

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

#[derive(Clone, Copy, PartialEq)]
enum Edge {
    Start,
    End,
}

fn moved(at: usize, edge: Edge, shifts: &[(Range<usize>, Range<usize>)], holds: &[bool]) -> usize {
    let mut delta = 0isize;
    for ((old, new), holds) in shifts.iter().zip(holds) {
        let shifted = match (edge, *holds) {
            (Edge::Start, true) => false,
            (Edge::End, true) => true,
            (Edge::Start, false) => at >= old.end,
            (Edge::End, false) => at >= old.end && at > old.start,
        };
        if shifted {
            delta += new.len() as isize - old.len() as isize;
        }
    }
    (at as isize + delta) as usize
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

fn pen(at: f32) -> (i32, u8) {
    let steps = (at * f32::from(PHASES)).round() as i32;
    let whole = steps.div_euclid(i32::from(PHASES));
    (whole, (steps - whole * i32::from(PHASES)) as u8)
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

    fn placed_targets(&self) -> Option<Vec<EntityId>> {
        if self.dirty
            || self.refreshing
            || self.touched.is_empty()
            || self.rendered.tooltip.is_some()
        {
            return None;
        }
        let mut targets = Vec::new();
        for t in &self.touched {
            if (self.touched.iter()).any(|o| o != t && self.nested_in(*t, *o)) {
                continue;
            }
            self.rendered.views.get(t)?.placed.as_ref()?;
            targets.push(*t);
        }
        let covered = |v: &EntityId| {
            (targets.iter()).any(|t| t == v || self.nested_in(*v, *t) || self.nested_in(*t, *v))
        };
        if !self.dirty_views.iter().all(covered) {
            return None;
        }
        let ranges = |t: &EntityId| &self.rendered.views[t].ranges;
        targets.sort_by_key(|t| ranges(t).scene.start);
        let picks: [fn(&Ranges) -> usize; 5] = [
            |r| r.hitboxes.start,
            |r| r.mouse.start,
            |r| r.dispatch.start,
            |r| r.cursors.start,
            |r| r.access.start,
        ];
        for pick in picks {
            let mut order = targets.clone();
            order.sort_by_key(|t| pick(ranges(t)));
            if order != targets {
                return None;
            }
        }
        Some(targets)
    }

    fn draw_in_place(&mut self, targets: &[EntityId], cx: &mut App) -> Option<DrawnFrame> {
        self.touched.clear();
        super::test::frame_counts::begin_frame(self.id, false);
        self.drawing = true;
        self.reusable.clear();
        let reusable: Vec<EntityId> = (self.rendered.views.keys())
            .filter(|v| !self.dirty_views.contains(v))
            .copied()
            .collect();
        self.reusable.extend(reusable);
        self.next = std::mem::take(&mut self.spare);
        self.open_views.clear();
        self.reused.clear();
        self.view_states.clear();
        self.pending_access.clear();
        self.layout.clear();
        self.rendered_this_frame.clear();
        let inside: HashSet<EntityId> = (self.rendered.views.keys())
            .filter(|v| (targets.iter()).any(|t| *t == **v || self.nested_in(**v, *t)))
            .copied()
            .collect();
        let owned: HashSet<StateKey> = (inside.iter())
            .flat_map(|v| self.rendered.views[v].states.iter().cloned())
            .collect();
        let kept: Vec<StateKey> = (self.rendered.states.keys())
            .filter(|key| !owned.contains(*key))
            .cloned()
            .collect();
        for key in kept {
            if let Some(state) = self.rendered.states.remove(&key) {
                self.next.states.insert(key, state);
            }
        }
        let mut shifts: Vec<(Ranges, Ranges)> = Vec::new();
        let mut copied = Ranges::default();
        for t in targets {
            let entry = self.rendered.views[t].clone();
            let placed = entry.placed.clone()?;
            self.copy_frame(&mut copied, Some(&entry.ranges), &shifts);
            let start = self.mark();
            let stacks = self.swap_stacks(placed.prepaint.clone());
            let views = std::mem::replace(&mut self.view_stack, placed.view_stack.clone());
            let mut element = placed.view.prepaint_placed(entry.bounds, self, cx);
            self.swap_stacks(placed.paint.clone());
            let none = vec![false; shifts.len()];
            let node = |parent: Option<usize>, pick: fn(&Ranges) -> &Range<usize>| {
                parent.map(|p| moved(p, Edge::Start, &along(&shifts, pick), &none))
            };
            let dispatch = node(placed.dispatch_parent.get(), |r| &r.dispatch);
            let access = node(placed.access_parent.get(), |r| &r.access);
            let dispatch =
                std::mem::replace(&mut self.dispatch_stack, dispatch.into_iter().collect());
            let access = std::mem::replace(&mut self.access_stack, access.into_iter().collect());
            placed.view.paint_placed(&mut element, self, cx);
            self.swap_stacks(stacks);
            self.view_stack = views;
            self.dispatch_stack = dispatch;
            self.access_stack = access;
            let end = self.mark();
            shifts.push((entry.ranges.clone(), span(&start, &end)));
            copied = entry.ranges.clone();
        }
        self.copy_frame(&mut copied, None, &shifts);
        let entries: Vec<(EntityId, ViewEntry)> = (self.rendered.views.iter())
            .filter(|(v, _)| !inside.contains(v))
            .map(|(v, e)| (*v, e.clone()))
            .collect();
        let none = vec![false; shifts.len()];
        for (v, mut e) in entries {
            let holds: Vec<bool> = targets.iter().map(|t| self.nested_in(*t, v)).collect();
            let fit = |r: &Range<usize>, pick: fn(&Ranges) -> &Range<usize>| {
                let along = along(&shifts, pick);
                moved(r.start, Edge::Start, &along, &holds)..moved(r.end, Edge::End, &along, &holds)
            };
            e.ranges = Ranges {
                scene: fit(&e.ranges.scene, |r| &r.scene),
                hitboxes: fit(&e.ranges.hitboxes, |r| &r.hitboxes),
                mouse: fit(&e.ranges.mouse, |r| &r.mouse),
                dispatch: fit(&e.ranges.dispatch, |r| &r.dispatch),
                cursors: fit(&e.ranges.cursors, |r| &r.cursors),
                access: fit(&e.ranges.access, |r| &r.access),
            };
            if let Some(placed) = &e.placed {
                let node = |parent: Option<usize>, pick: fn(&Ranges) -> &Range<usize>| {
                    parent.map(|p| moved(p, Edge::Start, &along(&shifts, pick), &none))
                };
                placed
                    .dispatch_parent
                    .set(node(placed.dispatch_parent.get(), |r| &r.dispatch));
                placed
                    .access_parent
                    .set(node(placed.access_parent.get(), |r| &r.access));
            }
            self.next.views.entry(v).or_insert(e);
        }
        let debug: Vec<(String, DebugEntry)> = (self.rendered.debug.iter())
            .filter(|(_, (_, view, _))| !view.is_some_and(|v| inside.contains(&v)))
            .map(|(selector, entry)| (selector.clone(), entry.clone()))
            .collect();
        for (selector, entry) in debug {
            self.next.debug.entry(selector).or_insert(entry);
        }
        let late = !self.deferred_draws.is_empty() || self.next.tooltip.is_some();
        self.deferred_draws.clear();
        self.next.tooltip = None;
        let frame = self.finish_frame(cx);
        self.dirty |= late;
        frame
    }

    fn copy_frame(
        &mut self,
        copied: &mut Ranges,
        upto: Option<&Ranges>,
        shifts: &[(Ranges, Ranges)],
    ) {
        let (from, to) = (&self.rendered, &mut self.next);
        let until =
            |pick: fn(&Ranges) -> &Range<usize>, len: usize| upto.map_or(len, |u| pick(u).start);
        let none = vec![false; shifts.len()];
        let scene = until(|r| &r.scene, from.scene.len());
        to.scene
            .extend_from_slice(&from.scene[copied.scene.end..scene]);
        let hitboxes = until(|r| &r.hitboxes, from.hitboxes.len());
        to.hitboxes
            .extend_from_slice(&from.hitboxes[copied.hitboxes.end..hitboxes]);
        let mouse = until(|r| &r.mouse, from.mouse.len());
        to.mouse
            .extend_from_slice(&from.mouse[copied.mouse.end..mouse]);
        let cursors = until(|r| &r.cursors, from.cursors.len());
        to.cursors
            .extend_from_slice(&from.cursors[copied.cursors.end..cursors]);
        let dispatch = until(|r| &r.dispatch, from.dispatch.len());
        let along_dispatch = along(shifts, |r| &r.dispatch);
        for node in &from.dispatch[copied.dispatch.end..dispatch] {
            let mut node = node.clone();
            node.parent = node
                .parent
                .map(|p| moved(p, Edge::Start, &along_dispatch, &none));
            to.dispatch.push(node);
        }
        let access = until(|r| &r.access, from.access.len());
        let along_access = along(shifts, |r| &r.access);
        for node in &from.access[copied.access.end..access] {
            let mut node = node.clone();
            node.parent = node
                .parent
                .map(|p| moved(p, Edge::Start, &along_access, &none));
            to.access.push(node);
        }
        *copied = Ranges {
            scene: 0..scene,
            hitboxes: 0..hitboxes,
            mouse: 0..mouse,
            dispatch: 0..dispatch,
            cursors: 0..cursors,
            access: 0..access,
        };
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

    pub(crate) fn reuse_view(&mut self, id: EntityId, bounds: Bounds<Pixels>) -> bool {
        if !self.reusable.contains(&id) {
            return false;
        }
        let Some(entry) = self.rendered.views.get(&id).cloned() else {
            return false;
        };
        if entry.bounds != bounds {
            return false;
        }
        let mut moved: Vec<(EntityId, ViewEntry)> = self
            .rendered
            .views
            .iter()
            .filter(|(v, _)| self.nested_in(**v, id))
            .map(|(v, e)| (*v, e.clone()))
            .collect();
        let mut root = entry;
        root.parent = self.view_stack.last().copied();
        moved.push((id, root));
        let old = root_hitboxes(&moved, id);
        let base = self.next.hitboxes.len();
        self.next
            .hitboxes
            .extend_from_slice(&self.rendered.hitboxes[old.clone()]);
        for (_, e) in &mut moved {
            let r = &e.ranges.hitboxes;
            e.ranges.hitboxes = r.start - old.start + base..r.end - old.start + base;
            for key in &e.states {
                if let Some(state) = self.rendered.states.remove(key) {
                    self.next.states.insert(key.clone(), state);
                }
            }
        }
        self.reused.insert(
            id,
            moved
                .iter()
                .find(|(v, _)| *v == id)
                .map(|(_, e)| e.ranges.clone())
                .unwrap_or_default(),
        );
        self.next.views.extend(moved);
        true
    }

    pub(crate) fn reuse_view_paint(&mut self, id: EntityId) {
        let Some(old) = self.reused.remove(&id) else {
            return;
        };
        let start = self.mark();
        let (prev, next) = (&self.rendered, &mut self.next);
        next.scene.extend_from_slice(&prev.scene[old.scene.clone()]);
        next.mouse.extend_from_slice(&prev.mouse[old.mouse.clone()]);
        next.cursors
            .extend_from_slice(&prev.cursors[old.cursors.clone()]);
        let dispatch_parent = self.dispatch_stack.last().copied();
        for node in &prev.dispatch[old.dispatch.clone()] {
            let mut node = node.clone();
            node.parent = match node.parent {
                Some(p) if old.dispatch.contains(&p) => {
                    Some(p - old.dispatch.start + start.dispatch.start)
                }
                _ => dispatch_parent,
            };
            next.dispatch.push(node);
        }
        let plain = super::test::frame_counts::reuses_plainly();
        let access_parent = self.access_stack.last().copied();
        let kept = if plain {
            &prev.access[..0]
        } else {
            &prev.access[old.access.clone()]
        };
        for node in kept {
            let mut node = node.clone();
            node.parent = match node.parent {
                Some(p) if old.access.contains(&p) => {
                    Some(p - old.access.start + start.access.start)
                }
                _ => access_parent,
            };
            next.access.push(node);
        }
        let inside: Vec<EntityId> = self
            .next
            .views
            .keys()
            .filter(|v| **v == id || self.nested_in_next(**v, id))
            .copied()
            .collect();
        let debug: Vec<(String, DebugEntry)> = self
            .rendered
            .debug
            .iter()
            .filter(|(_, (_, view, _))| view.is_some_and(|v| inside.contains(&v)))
            .map(|(selector, entry)| (selector.clone(), entry.clone()))
            .collect();
        self.next.debug.extend(debug);
        for v in inside {
            if let Some(e) = self.next.views.get_mut(&v) {
                if let Some(placed) = &e.placed {
                    let at =
                        |parent: Option<usize>, from: &Range<usize>, to: &Range<usize>, outer| {
                            match parent {
                                Some(p) if from.contains(&p) => Some(p - from.start + to.start),
                                _ => outer,
                            }
                        };
                    placed.dispatch_parent.set(at(
                        placed.dispatch_parent.get(),
                        &old.dispatch,
                        &start.dispatch,
                        dispatch_parent,
                    ));
                    placed.access_parent.set(at(
                        placed.access_parent.get(),
                        &old.access,
                        &start.access,
                        access_parent,
                    ));
                }
                shift_paint(&mut e.ranges, &old, &start);
                if plain {
                    e.ranges.access = start.access.clone();
                }
            }
        }
    }

    fn nested_in_next(&self, view: EntityId, ancestor: EntityId) -> bool {
        let mut at = self.next.views.get(&view).and_then(|e| e.parent);
        while let Some(v) = at {
            if v == ancestor {
                return true;
            }
            at = self.next.views.get(&v).and_then(|e| e.parent);
        }
        false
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

    fn faded(&self, color: Hsla) -> Hsla {
        color.opacity(self.opacities.last().copied().unwrap_or(1.))
    }

    fn push(&mut self, bounds: Bounds<Pixels>, paint: Paint) {
        let clip = self.content_mask().bounds;
        if !bounds.intersects(&clip) {
            return;
        }
        let band = self.bands.last().copied().unwrap_or(Band::Canvas);
        self.next.scene.push(Primitive {
            band,
            bounds,
            clip,
            paint,
        });
    }

    pub fn paint_quad(&mut self, quad: PaintQuad) {
        let (background, gradient) = match quad.background {
            Fill::Color(c) => (self.faded(c), None),
            Fill::LinearGradient { angle, stops } => (
                self.faded(stops[0].color),
                Some(super::scene::Gradient {
                    angle,
                    to: self.faded(stops[1].color),
                    from_percentage: stops[0].percentage,
                    to_percentage: stops[1].percentage,
                }),
            ),
        };
        let border_color = self.faded(quad.border_color);
        let unfilled = background.a == 0. && gradient.is_none_or(|g| g.to.a == 0.);
        if unfilled && (border_color.a == 0. || quad.border_widths == Edges::all(px(0.))) {
            return;
        }
        self.push(
            quad.bounds,
            Paint::Quad {
                background,
                gradient,
                border_color,
                border: quad.border_widths,
                radii: quad.corner_radii,
            },
        );
    }

    pub fn paint_shadows(
        &mut self,
        bounds: Bounds<Pixels>,
        radii: Corners<Pixels>,
        shadows: &[super::style::BoxShadow],
    ) {
        for s in shadows {
            let color = self.faded(s.color);
            let b = Bounds::new(bounds.origin + s.offset, bounds.size).dilate(s.spread_radius);
            self.push(
                b.dilate(s.blur_radius),
                Paint::Shadow {
                    color,
                    blur: s.blur_radius,
                    radii,
                },
            );
        }
    }

    pub fn paint_image(
        &mut self,
        bounds: Bounds<Pixels>,
        image_bounds: Bounds<Pixels>,
        corner_radii: Corners<Pixels>,
        data: Arc<RenderImage>,
        frame_index: usize,
        grayscale: bool,
    ) -> anyhow::Result<()> {
        anyhow::ensure!(
            frame_index < data.frame_count(),
            "the image has no frame {frame_index}"
        );
        let visible = bounds.intersect(&image_bounds);
        if visible.size.width <= px(0.) || visible.size.height <= px(0.) {
            return Ok(());
        }
        let mask = (visible != image_bounds).then_some(ContentMask { bounds: visible });
        self.with_content_mask(mask, |window| {
            window.push(
                image_bounds,
                Paint::Image {
                    image: data,
                    frame: frame_index,
                    radii: corner_radii,
                    grayscale,
                },
            )
        });
        Ok(())
    }

    pub fn paint_path(&mut self, path: Path<Pixels>, color: impl Into<Hsla>) {
        let triangles = path.triangles;
        if triangles.len() < 3 {
            return;
        }
        let color = self.faded(color.into());
        let (mut lo, mut hi) = (triangles[0], triangles[0]);
        for p in &triangles {
            lo = Point {
                x: lo.x.min(p.x),
                y: lo.y.min(p.y),
            };
            hi = Point {
                x: hi.x.max(p.x),
                y: hi.y.max(p.y),
            };
        }
        self.push(
            Bounds::from_corners(lo, hi),
            Paint::Path {
                color,
                triangles: triangles.into(),
            },
        );
    }

    pub fn paint_surface(&mut self, bounds: Bounds<Pixels>, shown: &deep_gpu::surface::Shown) {
        self.push(
            bounds,
            Paint::Surface {
                id: shown.id(),
                view: shown.view().clone(),
            },
        );
    }

    pub fn paint_clear(&mut self, bounds: Bounds<Pixels>) {
        self.push(bounds, Paint::Clear);
    }

    pub fn paint_glyph(&mut self, bounds: Bounds<Pixels>, page: u32, uv: [f32; 4], color: Hsla) {
        let color = self.faded(color);
        if color.a > 0. {
            self.push(bounds, Paint::Glyph { color, page, uv });
        }
    }

    pub fn paint_text(&mut self, shaped: &Shaped, origin: Point<Pixels>, color: Hsla) {
        let color = self.faded(color);
        if color.a == 0. {
            return;
        }
        let scale = self.scale;
        let page = PAGE as f32;
        let mut glyphs = std::mem::take(&mut self.glyphs);
        for glyph in &shaped.glyphs {
            let (x, phase_x) = pen((origin.x.0 + glyph.x) * scale);
            let (y, phase_y) = pen((origin.y.0 + glyph.y) * scale);
            let placed = self.text.atlas.glyph_at(
                &glyph.font,
                glyph.id,
                &glyph.coords,
                glyph.size * scale,
                [phase_x, phase_y],
                glyph.skew,
            );
            match placed {
                Some(p) => glyphs.push((
                    Bounds::new(
                        Point {
                            x: px((x + p.left) as f32 / scale),
                            y: px((y + p.top) as f32 / scale),
                        },
                        size(px(p.w as f32 / scale), px(p.h as f32 / scale)),
                    ),
                    p.page,
                    [
                        p.x as f32 / page,
                        p.y as f32 / page,
                        p.w as f32 / page,
                        p.h as f32 / page,
                    ],
                )),
                None => self.text.glyphs_left_out += 1,
            }
        }
        for (bounds, page, uv) in glyphs.drain(..) {
            self.push(bounds, Paint::Glyph { color, page, uv });
        }
        self.glyphs = glyphs;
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

    pub fn on_mouse_event<E: 'static>(
        &mut self,
        handler: impl Fn(&E, DispatchPhase, &mut Window, &mut App) + 'static,
    ) {
        self.next
            .mouse
            .push(Rc::new(move |event, phase, window, cx| {
                if let Some(event) = event.downcast_ref::<E>() {
                    handler(event, phase, window, cx);
                }
            }));
    }

    pub fn with_dispatch_node<R>(
        &mut self,
        context: Option<KeyContext>,
        focus: Option<FocusId>,
        f: impl FnOnce(&mut Window) -> R,
    ) -> R {
        let parent = self.dispatch_stack.last().copied();
        let index = self.next.dispatch.len();
        self.next.dispatch.push(DispatchNode {
            parent,
            context,
            focus,
            ..DispatchNode::default()
        });
        self.dispatch_stack.push(index);
        let out = f(self);
        self.dispatch_stack.pop();
        out
    }

    pub(crate) fn set_tab_stop(&mut self, index: isize) {
        if let Some(&node) = self.dispatch_stack.last() {
            self.next.dispatch[node].tab = Some(index);
        }
    }

    fn tab_order(&self) -> Vec<FocusId> {
        let mut stops: Vec<(isize, FocusId)> = self
            .rendered
            .dispatch
            .iter()
            .filter_map(|n| Some((n.tab?, n.focus?)))
            .collect();
        stops.sort_by_key(|(index, _)| *index);
        stops.into_iter().map(|(_, focus)| focus).collect()
    }

    fn focus_step(&mut self, forward: bool, cx: &mut App) {
        let order = self.tab_order();
        if order.is_empty() {
            return;
        }
        let at = self.focus.and_then(|f| order.iter().position(|o| *o == f));
        let next = match (at, forward) {
            (None, true) => 0,
            (None, false) => order.len() - 1,
            (Some(at), true) => (at + 1) % order.len(),
            (Some(at), false) => (at + order.len() - 1) % order.len(),
        };
        if let Some(handle) = FocusHandle::for_id(order[next], &self.focus_counts) {
            self.focus(&handle, cx);
        }
    }

    pub fn focus_next(&mut self, cx: &mut App) {
        self.focus_step(true, cx);
    }

    pub fn focus_prev(&mut self, cx: &mut App) {
        self.focus_step(false, cx);
    }

    pub fn redraw_in_frame(&mut self, view: EntityId) {
        self.dirty_views.insert(view);
    }

    pub fn on_key_event<E: 'static>(
        &mut self,
        handler: impl Fn(&E, DispatchPhase, &mut Window, &mut App) + 'static,
    ) {
        let Some(&node) = self.dispatch_stack.last() else {
            return;
        };
        self.next.dispatch[node]
            .key_listeners
            .push(Rc::new(move |event, phase, window, cx| {
                if let Some(event) = event.downcast_ref::<E>() {
                    handler(event, phase, window, cx);
                }
            }));
    }

    pub fn on_action(
        &mut self,
        kind: TypeId,
        handler: impl Fn(&dyn Any, DispatchPhase, &mut Window, &mut App) + 'static,
    ) {
        let Some(&node) = self.dispatch_stack.last() else {
            return;
        };
        self.next.dispatch[node]
            .action_listeners
            .push((kind, Rc::new(handler)));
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

    pub fn focus_handle(&self) -> FocusHandle {
        FocusHandle::new(&self.focus_counts)
    }

    pub fn focus_id(&mut self, id: FocusId) {
        if self.focus != Some(id) {
            self.focus = Some(id);
            self.pending_keys.clear();
            self.refresh();
        }
    }

    pub fn focus(&mut self, handle: &FocusHandle, _: &mut App) {
        if self.focus != Some(handle.id) {
            self.focus = Some(handle.id);
            self.pending_keys.clear();
            self.refresh();
        }
    }

    pub fn blur(&mut self, _: &mut App) {
        self.pending_keys.clear();
        if self.focus.take().is_some() {
            self.refresh();
        }
    }

    pub fn focused(&self, _: &App) -> Option<FocusHandle> {
        self.focus
            .and_then(|id| FocusHandle::for_id(id, &self.focus_counts))
    }

    pub fn focused_id(&self) -> Option<FocusId> {
        self.focus
    }

    fn node_of(&self, focus: FocusId) -> Option<usize> {
        self.rendered
            .dispatch
            .iter()
            .rposition(|n| n.focus == Some(focus))
    }

    fn path_from(&self, node: Option<usize>) -> Vec<usize> {
        let mut path = Vec::new();
        let mut at = node;
        while let Some(n) = at {
            path.push(n);
            at = self.rendered.dispatch[n].parent;
        }
        path.reverse();
        path
    }

    fn focus_path(&self) -> Vec<FocusId> {
        match self.focus.and_then(|f| self.node_of(f)) {
            Some(node) => self
                .path_from(Some(node))
                .into_iter()
                .filter_map(|n| self.rendered.dispatch[n].focus)
                .collect(),
            None => Vec::new(),
        }
    }

    fn focus_path_of(&self, focus: FocusId) -> Vec<FocusId> {
        let Some(start) = self.node_of(focus) else {
            return Vec::new();
        };
        let mut below = Vec::new();
        for (index, node) in self.rendered.dispatch.iter().enumerate() {
            let mut at = Some(index);
            while let Some(n) = at {
                if n == start {
                    below.extend(node.focus);
                    break;
                }
                at = self.rendered.dispatch[n].parent;
            }
        }
        below
    }

    fn dispatch_path(&self) -> Vec<usize> {
        let focused = self.focus.and_then(|f| self.node_of(f));
        if focused.is_some() {
            return self.path_from(focused);
        }
        if self.rendered.dispatch.is_empty() {
            Vec::new()
        } else {
            vec![0]
        }
    }

    pub fn context_stack(&self) -> Vec<KeyContext> {
        self.dispatch_path()
            .into_iter()
            .filter_map(|n| self.rendered.dispatch[n].context.clone())
            .collect()
    }

    pub fn prevent_default(&mut self) {
        self.default_prevented = true;
    }

    pub fn default_prevented(&self) -> bool {
        self.default_prevented
    }

    pub fn dispatch_event(&mut self, event: PlatformInput, cx: &mut App) -> bool {
        self.default_prevented = false;
        cx.propagate = true;
        if let Some(position) = event.mouse_position() {
            self.mouse_position = position;
        }
        match &event {
            PlatformInput::MouseDown(e) => {
                self.modifiers = e.modifiers;
                self.pressed = Some(e.button);
            }
            PlatformInput::MouseUp(e) => {
                self.modifiers = e.modifiers;
                self.pressed = None;
            }
            PlatformInput::MouseMove(e) => {
                self.modifiers = e.modifiers;
                self.pointer_inside = true;
            }
            PlatformInput::MouseExited(_) => self.pointer_inside = false,
            PlatformInput::ScrollWheel(e) => self.modifiers = e.modifiers,
            PlatformInput::ModifiersChanged(e) => {
                self.modifiers = e.modifiers;
                self.capslock = e.capslock;
            }
            PlatformInput::KeyDown(e) => self.modifiers = e.keystroke.modifiers,
            _ => {}
        }
        if event.mouse_position().is_some() {
            self.update_hit_test();
        }
        match &event {
            PlatformInput::KeyDown(e) => self.dispatch_key_down(e, cx),
            PlatformInput::KeyUp(e) => self.dispatch_key(e, cx),
            PlatformInput::ModifiersChanged(e) => self.dispatch_key(e, cx),
            _ => {
                if let PlatformInput::MouseDown(down) = &event {
                    self.mouse_down = Some(down.clone());
                }
                if let Some(e) = event.mouse_event() {
                    self.dispatch_mouse(e, cx);
                }
                if let PlatformInput::MouseUp(up) = &event {
                    self.finish_click(up, cx);
                }
            }
        }
        if self.has_changes() || cx.notified.get(&self.id).is_some_and(|n| !n.is_empty()) {
            self.input_rate.record(std::time::Instant::now());
        }
        !cx.propagate || self.default_prevented
    }

    pub(crate) fn frame_interval(&self, display: Duration) -> Duration {
        super::pacing::frame_interval(
            display,
            self.active,
            self.input_rate.is_high(std::time::Instant::now()),
            self.options.inactive_frame_interval,
        )
    }

    fn dispatch_mouse(&mut self, event: &dyn Any, cx: &mut App) {
        let listeners = self.rendered.mouse.clone();
        for l in &listeners {
            l(event, DispatchPhase::Capture, self, cx);
            if !cx.propagate {
                return;
            }
        }
        for l in listeners.iter().rev() {
            l(event, DispatchPhase::Bubble, self, cx);
            if !cx.propagate {
                return;
            }
        }
    }

    fn finish_click(&mut self, up: &MouseUpEvent, cx: &mut App) {
        let Some(down) = self.mouse_down.take() else {
            return;
        };
        if !cx.propagate {
            return;
        }
        let click = ClickEvent::Mouse(super::events::MouseClickEvent {
            down,
            up: up.clone(),
        });
        self.pending_click = Some(click);
        let event = ClickProbe;
        self.dispatch_mouse(&event, cx);
        self.pending_click = None;
    }

    pub(crate) fn pending_click(&self) -> Option<&ClickEvent> {
        self.pending_click.as_ref()
    }

    fn dispatch_key(&mut self, event: &dyn Any, cx: &mut App) {
        let path = self.dispatch_path();
        for &n in &path {
            for l in self.rendered.dispatch[n].key_listeners.clone() {
                l(event, DispatchPhase::Capture, self, cx);
                if !cx.propagate {
                    return;
                }
            }
        }
        for &n in path.iter().rev() {
            for l in self.rendered.dispatch[n].key_listeners.clone() {
                l(event, DispatchPhase::Bubble, self, cx);
                if !cx.propagate {
                    return;
                }
            }
        }
    }

    fn dispatch_key_down(&mut self, event: &KeyDownEvent, cx: &mut App) {
        let stack = self.context_stack();
        cx.propagate = true;
        super::requests::intercept(
            &super::requests::KeystrokeEvent {
                keystroke: event.keystroke.clone(),
                context_stack: stack.clone(),
            },
            self,
            cx,
        );
        if !cx.propagate {
            return;
        }
        let mut typed = self.pending_keys.clone();
        typed.push(event.keystroke.clone());
        let matched = cx.keymap.borrow().match_keystrokes(&typed, &stack);
        match matched {
            Matched::Pending => {
                self.pending_keys = typed;
                return;
            }
            Matched::Action(action) => {
                self.pending_keys.clear();
                if self.dispatch_action_on_path(action.as_ref(), cx) {
                    return;
                }
                cx.propagate = true;
            }
            Matched::Unbound => self.pending_keys.clear(),
        }
        self.dispatch_key(event, cx);
        let m = &event.keystroke.modifiers;
        let plain = !(m.platform || m.control || m.alt || m.function);
        if cx.propagate && plain && event.keystroke.key == "tab" {
            self.focus_step(!m.shift, cx);
        }
    }

    pub fn dispatch_action(&mut self, action: Box<dyn Action>, cx: &mut App) {
        cx.propagate = true;
        self.dispatch_action_on_path(action.as_ref(), cx);
    }

    fn dispatch_action_on_path(&mut self, action: &dyn Action, cx: &mut App) -> bool {
        let kind = action.as_any().type_id();
        let path = self.dispatch_path();
        let any = action.as_any();
        for &n in &path {
            for (k, l) in self.rendered.dispatch[n].action_listeners.clone() {
                if k == kind {
                    l(any, DispatchPhase::Capture, self, cx);
                    if !cx.propagate {
                        return true;
                    }
                }
            }
        }
        for &n in path.iter().rev() {
            for (k, l) in self.rendered.dispatch[n].action_listeners.clone() {
                if k == kind {
                    cx.propagate = false;
                    l(any, DispatchPhase::Bubble, self, cx);
                    if !cx.propagate {
                        return true;
                    }
                }
            }
        }
        cx.dispatch_global_action(action)
    }

    pub fn is_action_available(&self, action: &dyn Action, cx: &App) -> bool {
        let kind = action.as_any().type_id();
        self.dispatch_path().into_iter().any(|n| {
            self.rendered.dispatch[n]
                .action_listeners
                .iter()
                .any(|(k, _)| *k == kind)
        }) || cx.global_actions.contains_key(&kind)
    }

    pub fn simulate_mouse_move(&mut self, position: Point<Pixels>, cx: &mut App) {
        self.dispatch_event(
            MouseMoveEvent {
                position,
                pressed_button: self.pressed,
                modifiers: self.modifiers,
            }
            .into(),
            cx,
        );
    }

    pub fn simulate_click(&mut self, position: Point<Pixels>, modifiers: Modifiers, cx: &mut App) {
        self.dispatch_event(
            MouseDownEvent {
                button: MouseButton::Left,
                position,
                modifiers,
                click_count: 1,
                first_mouse: false,
            }
            .into(),
            cx,
        );
        self.dispatch_event(
            MouseUpEvent {
                button: MouseButton::Left,
                position,
                modifiers,
                click_count: 1,
            }
            .into(),
            cx,
        );
    }

    pub fn simulate_keystrokes(&mut self, keystrokes: &str, cx: &mut App) {
        for key in keystrokes.split_whitespace() {
            let keystroke = Keystroke::parse(key).expect("a keystroke parses");
            self.dispatch_event(
                KeyDownEvent {
                    keystroke: keystroke.clone(),
                    is_held: false,
                    prefer_character_input: false,
                }
                .into(),
                cx,
            );
            self.dispatch_event(KeyUpEvent { keystroke }.into(), cx);
        }
    }

    pub fn simulate_modifiers(&mut self, modifiers: Modifiers, cx: &mut App) {
        let capslock = self.capslock;
        self.dispatch_event(
            ModifiersChangedEvent {
                modifiers,
                capslock,
            }
            .into(),
            cx,
        );
    }
}

pub(crate) struct ClickProbe;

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

fn along(
    shifts: &[(Ranges, Ranges)],
    pick: fn(&Ranges) -> &Range<usize>,
) -> Vec<(Range<usize>, Range<usize>)> {
    (shifts.iter())
        .map(|(old, new)| (pick(old).clone(), pick(new).clone()))
        .collect()
}

fn span(start: &Ranges, end: &Ranges) -> Ranges {
    Ranges {
        scene: start.scene.start..end.scene.end,
        hitboxes: start.hitboxes.start..end.hitboxes.end,
        mouse: start.mouse.start..end.mouse.end,
        dispatch: start.dispatch.start..end.dispatch.end,
        cursors: start.cursors.start..end.cursors.end,
        access: start.access.start..end.access.end,
    }
}

fn root_hitboxes(views: &[(EntityId, ViewEntry)], root: EntityId) -> Range<usize> {
    views
        .iter()
        .find(|(v, _)| *v == root)
        .map(|(_, e)| e.ranges.hitboxes.clone())
        .unwrap_or_default()
}

fn shift_paint(ranges: &mut Ranges, from: &Ranges, to: &Ranges) {
    fn by(r: &mut Range<usize>, from: &Range<usize>, to: &Range<usize>) {
        let start = r.start - from.start + to.start;
        let end = r.end - from.start + to.start;
        *r = start..end;
    }
    by(&mut ranges.scene, &from.scene, &to.scene);
    by(&mut ranges.mouse, &from.mouse, &to.mouse);
    by(&mut ranges.dispatch, &from.dispatch, &to.dispatch);
    by(&mut ranges.cursors, &from.cursors, &to.cursors);
    by(&mut ranges.access, &from.access, &to.access);
}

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
