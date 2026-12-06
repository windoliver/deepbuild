use std::any::{Any, TypeId};
use std::collections::{HashMap, HashSet};
use std::marker::PhantomData;
use std::ops::Range;
use std::rc::Rc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use deep_text::{Atlas, Shaped, Shaper, Spec, PAGE, PHASES};

use crate::bands::Band;

use super::app::{App, Context, Entity, EntityId};
use super::color::{transparent_black, Hsla};
use super::element::{AnyView, ElementId, GlobalElementId, IntoElement, Render};
use super::events::{
    ClickEvent, DispatchPhase, KeyDownEvent, KeyUpEvent, ModifiersChangedEvent, MouseButton,
    MouseDownEvent, MouseMoveEvent, MouseUpEvent, PlatformInput,
};
use super::geometry::{px, size, Bounds, Corners, Edges, Pixels, Point, Size};
use super::keys::{Action, KeyContext, Keystroke, Matched, Modifiers};
use super::layout::{AvailableSpace, LayoutEngine, LayoutId, Measure};
use super::scene::{damage, Paint, Primitive, RenderImage};
use super::style::{CursorStyle, Style, TextAlign, TextStyle};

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
    pub fn window_id(&self) -> WindowId {
        self.id
    }

    pub fn update<R>(
        &self,
        cx: &mut App,
        f: impl FnOnce(AnyView, &mut Window, &mut App) -> R,
    ) -> Option<R> {
        cx.update_window(self.id, |window, cx| {
            let root = window.root.clone().expect("a window has a root view");
            f(root, window, cx)
        })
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

    pub fn update<R>(
        &self,
        cx: &mut App,
        f: impl FnOnce(&mut V, &mut Window, &mut Context<V>) -> R,
    ) -> Option<R> {
        cx.update_window(self.id, |window, cx| {
            let root = window
                .root
                .clone()
                .and_then(|root| root.downcast::<V>().ok())
                .expect("the window's root view has the handle's type");
            root.update(cx, |view, cx| f(view, window, cx))
        })
    }

    pub fn entity(&self, cx: &mut App) -> Option<Entity<V>> {
        cx.update_window(self.id, |window, _| {
            window.root.clone().and_then(|r| r.downcast::<V>().ok())
        })
        .flatten()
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

    pub fn focus(&self, window: &mut Window) {
        window.focus(self);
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
    pub background: Hsla,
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

    pub fn background(mut self, c: impl Into<Hsla>) -> Self {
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

pub fn fill(bounds: Bounds<Pixels>, background: impl Into<Hsla>) -> PaintQuad {
    PaintQuad {
        bounds,
        background: background.into(),
        ..PaintQuad::default()
    }
}

pub fn quad(
    bounds: Bounds<Pixels>,
    corner_radii: impl Into<Corners<Pixels>>,
    background: impl Into<Hsla>,
    border_widths: impl Into<Edges<Pixels>>,
    border_color: impl Into<Hsla>,
) -> PaintQuad {
    PaintQuad {
        bounds,
        corner_radii: corner_radii.into(),
        background: background.into(),
        border_widths: border_widths.into(),
        border_color: border_color.into(),
    }
}

pub fn outline(bounds: Bounds<Pixels>, color: impl Into<Hsla>) -> PaintQuad {
    quad(bounds, px(0.), transparent_black(), px(1.), color.into())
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
    pub parent: Option<usize>,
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
    debug: HashMap<String, Bounds<Pixels>>,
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

pub struct TextSystem {
    pub shaper: Shaper,
    pub atlas: Atlas,
    pub glyphs_left_out: u64,
}

impl Default for TextSystem {
    fn default() -> Self {
        TextSystem {
            shaper: Shaper::new(),
            atlas: Atlas::new(),
            glyphs_left_out: 0,
        }
    }
}

pub struct TextRun<'a> {
    pub text: &'a str,
    pub style: &'a TextStyle,
    pub width: Option<Pixels>,
    pub rem: Pixels,
}

impl TextSystem {
    pub fn shape(&mut self, run: &TextRun<'_>) -> Arc<Shaped> {
        let family = run.style.font_family.as_deref();
        let mut spec = Spec::label(run.text);
        if let Some(family) = family {
            spec.family = family;
        }
        spec.size = run.style.size(run.rem).0;
        spec.weight = run.style.weight();
        spec.line_height = run.style.line_height_in(run.rem).map(|p| p.0);
        spec.width = run.width.map(|w| w.0);
        spec.tabular = run
            .style
            .font_features
            .as_ref()
            .is_some_and(|f| f.tabular());
        let nowrap = run.style.white_space == Some(super::style::WhiteSpace::Nowrap);
        if nowrap {
            spec.max_lines = Some(1);
        }
        if let Some(lines) = run.style.line_clamp {
            spec.max_lines = Some(lines);
        }
        spec.mask = !(run.style.truncate.unwrap_or(false) || run.style.line_clamp.is_some());
        if nowrap && !run.style.truncate.unwrap_or(false) {
            spec.width = None;
        }
        spec.align = match run.style.text_align.unwrap_or_default() {
            TextAlign::Left => deep_text::Align::Start,
            TextAlign::Center => deep_text::Align::Center,
            TextAlign::Right => deep_text::Align::End,
        };
        self.shaper.shape(&spec)
    }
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

    pub fn centered(size: Size<Pixels>, cx: &App) -> WindowBounds {
        WindowBounds::Windowed(Bounds::centered(None, size, cx))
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
    origin: Point<Pixels>,
    pub(crate) root: Option<AnyView>,
    title: String,
    viewport: Size<Pixels>,
    scale: f32,
    rem_size: Pixels,
    layout: LayoutEngine,
    offsets: Vec<Point<Pixels>>,
    id_stack: Vec<ElementId>,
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
    dirty: bool,
    drawing: bool,
    next_hitbox: u64,
    hit_test: HitTest,
    mouse_position: Point<Pixels>,
    modifiers: Modifiers,
    pressed: Option<MouseButton>,
    mouse_down: Option<(MouseDownEvent, Vec<HitboxId>)>,
    pub(crate) focus: Option<FocusId>,
    focus_counts: Arc<FocusCounts>,
    pending_keys: Vec<Keystroke>,
    next_frame: Vec<FrameCallback>,
    animating: bool,
    active: bool,
    visible: bool,
    counts: FrameCounts,
    rendered_this_frame: Vec<EntityId>,
    pub text: TextSystem,
    default_prevented: bool,
    pub(crate) pending_access: HashMap<EntityId, HashSet<EntityId>>,
    pending_click: Option<(ClickEvent, Vec<HitboxId>)>,
    pointer_inside: bool,
}

impl Window {
    pub(crate) fn new(id: WindowId, options: &WindowOptions) -> Window {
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
            origin: options
                .window_bounds
                .map(|b| b.get_bounds().origin)
                .unwrap_or_default(),
            viewport,
            scale: 1.,
            rem_size: px(16.),
            layout: LayoutEngine::default(),
            offsets: Vec::new(),
            id_stack: Vec::new(),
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
            dirty: true,
            drawing: false,
            next_hitbox: 1,
            hit_test: HitTest::default(),
            mouse_position: Point::default(),
            modifiers: Modifiers::default(),
            pressed: None,
            mouse_down: None,
            focus: None,
            focus_counts: Arc::new(FocusCounts::default()),
            pending_keys: Vec::new(),
            next_frame: Vec::new(),
            animating: false,
            active: options.focus,
            visible: options.show,
            counts: FrameCounts::default(),
            rendered_this_frame: Vec::new(),
            text: TextSystem::default(),
            default_prevented: false,
            pending_access: HashMap::new(),
            pending_click: None,
            pointer_inside: false,
        }
    }

    pub fn window_handle(&self) -> AnyWindowHandle {
        AnyWindowHandle { id: self.id }
    }

    pub fn window_id(&self) -> WindowId {
        self.id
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

    pub fn is_window_active(&self) -> bool {
        self.active
    }

    pub fn set_active(&mut self, active: bool) {
        self.active = active;
        self.refresh();
    }

    pub fn is_visible(&self) -> bool {
        self.visible
    }

    pub fn set_visible(&mut self, visible: bool) {
        self.visible = visible;
    }

    pub fn refresh(&mut self) {
        if !self.drawing {
            self.dirty = true;
        }
    }

    pub fn is_dirty(&self) -> bool {
        self.dirty || !self.dirty_views.is_empty() || !self.next_frame.is_empty()
    }

    pub fn on_next_frame(&mut self, f: impl FnOnce(&mut Window, &mut App) + 'static) {
        self.next_frame.push(Box::new(f));
    }

    pub fn request_animation_frame(&mut self) {
        let view = self.view_stack.last().copied();
        self.animating = true;
        self.on_next_frame(move |window, _| match view {
            Some(view) => window.mark_view_dirty(view),
            None => window.refresh(),
        });
    }

    pub fn defer(&mut self, cx: &mut App, f: impl FnOnce(&mut Window, &mut App) + 'static) {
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
        self.drawing = true;
        self.reusable = self
            .rendered
            .views
            .keys()
            .filter(|v| !self.dirty_views.contains(v))
            .copied()
            .collect();
        self.next = Frame::default();
        self.open_views.clear();
        self.reused.clear();
        self.view_states.clear();
        self.pending_access.clear();
        self.layout.clear();
        self.rendered_this_frame.clear();
        let mut element = root.into_any_element();
        let available = self.viewport.map(AvailableSpace::Definite);
        self.bands.push(Band::Canvas);
        element.prepaint_as_root(Point::default(), available, self, cx);
        element.paint(self, cx);
        self.bands.pop();
        if let Some(prompt) = self.prompt.clone() {
            let mut prompt = prompt.into_any_element();
            self.bands.push(Band::Card);
            prompt.prepaint_as_root(Point::default(), available, self, cx);
            prompt.paint(self, cx);
            self.bands.pop();
        }
        let damage = damage(&self.rendered.scene, &self.next.scene);
        self.rendered = std::mem::take(&mut self.next);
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
        self.counts.views_painted = self.rendered_this_frame.clone();
        self.counts.damage = damage.clone();
        super::test::frame_counts::note_drawn(
            self.rendered_this_frame.clone(),
            self.layout.node_count() as u64,
        );
        Some(DrawnFrame {
            damage,
            views_rendered: self.rendered_this_frame.clone(),
        })
    }

    pub(crate) fn note_debug_bounds(&mut self, selector: String, bounds: Bounds<Pixels>) {
        self.next.debug.insert(selector, bounds);
    }

    pub fn debug_bounds(&self, selector: &str) -> Option<Bounds<Pixels>> {
        self.rendered.debug.get(selector).copied()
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
        let (hovered, scrollable) = hit_test(&self.rendered.hitboxes, self.mouse_position);
        self.hit_test = HitTest {
            hovered,
            scrollable,
        };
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

    pub(crate) fn begin_view_prepaint(&mut self, id: EntityId, bounds: Bounds<Pixels>) {
        self.rendered_this_frame.push(id);
        let start = self.next.hitboxes.len();
        self.open_views.insert(
            id,
            OpenView {
                bounds,
                hitboxes: start..start,
                paint: None,
            },
        );
    }

    pub(crate) fn end_view_prepaint(&mut self, id: EntityId) {
        let end = self.next.hitboxes.len();
        if let Some(open) = self.open_views.get_mut(&id) {
            open.hitboxes.end = end;
        }
    }

    pub(crate) fn begin_view_paint(&mut self, id: EntityId) {
        let start = self.mark();
        if let Some(open) = self.open_views.get_mut(&id) {
            open.paint = Some(start);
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
        let access_parent = self.access_stack.last().copied();
        for node in &prev.access[old.access.clone()] {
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
        for v in inside {
            if let Some(e) = self.next.views.get_mut(&v) {
                shift_paint(&mut e.ranges, &old, &start);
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

    pub(crate) fn with_global_id_opt<R>(
        &mut self,
        id: Option<ElementId>,
        f: impl FnOnce(Option<&GlobalElementId>, &mut Window) -> R,
    ) -> R {
        match id {
            Some(id) => {
                self.id_stack.push(id);
                let global = GlobalElementId(self.id_stack.clone().into());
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
        let mut engine = std::mem::take(&mut self.layout);
        engine.compute(root, available, self, cx);
        let made = std::mem::replace(&mut self.layout, engine);
        drop(made);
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

    pub fn with_band<R>(&mut self, band: Band, f: impl FnOnce(&mut Window) -> R) -> R {
        self.bands.push(band);
        let out = f(self);
        self.bands.pop();
        out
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
        let background = self.faded(quad.background);
        let border_color = self.faded(quad.border_color);
        if background.a == 0. && (border_color.a == 0. || quad.border_widths == Edges::all(px(0.)))
        {
            return;
        }
        self.push(
            quad.bounds,
            Paint::Quad {
                background,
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
        radii: Corners<Pixels>,
        image: Arc<RenderImage>,
        grayscale: bool,
    ) {
        self.push(
            bounds,
            Paint::Image {
                image,
                radii,
                grayscale,
            },
        );
    }

    pub fn paint_path(&mut self, triangles: Vec<Point<Pixels>>, color: impl Into<Hsla>) {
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

    pub fn paint_surface(&mut self, bounds: Bounds<Pixels>, id: u64) {
        self.push(bounds, Paint::Surface { id });
    }

    pub fn paint_text(&mut self, shaped: &Shaped, origin: Point<Pixels>, color: Hsla) {
        let color = self.faded(color);
        if color.a == 0. {
            return;
        }
        let scale = self.scale;
        let page = PAGE as f32;
        let mut glyphs = Vec::with_capacity(shaped.glyphs.len());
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
        for (bounds, page, uv) in glyphs {
            self.push(bounds, Paint::Glyph { color, page, uv });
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
        let global = GlobalElementId(
            self.id_stack
                .iter()
                .cloned()
                .chain(std::iter::once(key))
                .collect::<Vec<_>>()
                .into(),
        );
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

    pub fn focus(&mut self, handle: &FocusHandle) {
        if self.focus != Some(handle.id) {
            self.focus = Some(handle.id);
            self.pending_keys.clear();
            self.refresh();
        }
    }

    pub fn blur(&mut self) {
        if self.focus.take().is_some() {
            self.refresh();
        }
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
            PlatformInput::ModifiersChanged(e) => self.modifiers = e.modifiers,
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
                    self.mouse_down = Some((down.clone(), self.hit_test.hovered.clone()));
                }
                if let Some(e) = event.mouse_event() {
                    self.dispatch_mouse(e, cx);
                }
                if let PlatformInput::MouseUp(up) = &event {
                    self.finish_click(up, cx);
                }
            }
        }
        !cx.propagate || self.default_prevented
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
        let Some((down, pressed_on)) = self.mouse_down.take() else {
            return;
        };
        if !cx.propagate {
            return;
        }
        let click = ClickEvent::Mouse(super::events::MouseClickEvent {
            down,
            up: up.clone(),
        });
        let landed = self.hit_test.hovered.clone();
        let clickable: Vec<HitboxId> = pressed_on
            .into_iter()
            .filter(|id| landed.contains(id))
            .collect();
        self.pending_click = Some((click, clickable));
        let event = ClickProbe;
        self.dispatch_mouse(&event, cx);
        self.pending_click = None;
    }

    pub fn click_for(&self, hitbox: &Hitbox) -> Option<&ClickEvent> {
        self.pending_click
            .as_ref()
            .filter(|(_, ids)| ids.contains(&hitbox.id))
            .map(|(click, _)| click)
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
        let mut typed = self.pending_keys.clone();
        typed.push(event.keystroke.clone());
        match cx.keymap.match_keystrokes(&typed, &stack) {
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
        self.dispatch_event(ModifiersChangedEvent { modifiers }.into(), cx);
    }
}

pub(crate) struct ClickProbe;

fn hit_test(hitboxes: &[Hitbox], position: Point<Pixels>) -> (Vec<HitboxId>, Vec<HitboxId>) {
    let mut hovered = Vec::new();
    let mut scrollable = Vec::new();
    let mut blocked = false;
    for hitbox in hitboxes.iter().rev() {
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
            HitboxBehavior::BlockMouse => break,
        }
    }
    (hovered, scrollable)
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
        let mut window = Box::new(Window::new(id, &options));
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
        self.update_window(id, |window, cx| {
            let notified = cx
                .notified
                .get_mut(&id)
                .map(std::mem::take)
                .unwrap_or_default();
            window.invalidate(&notified);
            window.draw(cx)
        })
        .flatten()
    }

    pub fn window_needs_draw(&mut self, id: WindowId) -> bool {
        self.update_window(id, |window, cx| {
            let notified = cx
                .notified
                .get_mut(&id)
                .map(std::mem::take)
                .unwrap_or_default();
            window.invalidate(&notified);
            window.is_dirty()
        })
        .unwrap_or(false)
    }
}
