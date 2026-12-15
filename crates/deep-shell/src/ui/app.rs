use std::any::{Any, TypeId};
use std::cell::RefCell;
use std::collections::{HashMap, HashSet, VecDeque};
use std::future::Future;
use std::marker::PhantomData;
use std::ops::{Deref, DerefMut};
use std::rc::{Rc, Weak as RcWeak};
use std::sync::{Arc, Mutex, Weak};

use anyhow::Context as _;

use super::element::AnyView;
use super::executor::{BackgroundExecutor, Dispatcher, ForegroundExecutor, Task};
use super::keys::{Action, KeyBinding, Keymap};
use super::window::{AnyWindowHandle, Window, WindowId};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct EntityId(u64);

impl EntityId {
    pub fn as_u64(self) -> u64 {
        self.0
    }
}

impl From<u64> for EntityId {
    fn from(id: u64) -> Self {
        EntityId(id)
    }
}

impl std::fmt::Display for EntityId {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.0)
    }
}

type Released = Arc<Mutex<Vec<EntityId>>>;

struct Token {
    id: EntityId,
    released: Released,
}

impl Drop for Token {
    fn drop(&mut self) {
        self.released
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .push(self.id);
    }
}

pub struct Entity<T> {
    id: EntityId,
    token: Arc<Token>,
    kind: PhantomData<fn() -> T>,
}

impl<T> Clone for Entity<T> {
    fn clone(&self) -> Self {
        Entity {
            id: self.id,
            token: self.token.clone(),
            kind: PhantomData,
        }
    }
}

impl<T> PartialEq for Entity<T> {
    fn eq(&self, o: &Self) -> bool {
        self.id == o.id
    }
}

impl<T> Eq for Entity<T> {}

impl<T> std::hash::Hash for Entity<T> {
    fn hash<H: std::hash::Hasher>(&self, h: &mut H) {
        self.id.hash(h);
    }
}

impl<T> std::fmt::Debug for Entity<T> {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "Entity({})", self.id)
    }
}

pub struct WeakEntity<T> {
    id: EntityId,
    token: Weak<Token>,
    kind: PhantomData<fn() -> T>,
}

impl<T> Clone for WeakEntity<T> {
    fn clone(&self) -> Self {
        WeakEntity {
            id: self.id,
            token: self.token.clone(),
            kind: PhantomData,
        }
    }
}

impl<T> WeakEntity<T> {
    pub fn new_invalid() -> Self {
        WeakEntity {
            id: EntityId(0),
            token: Weak::new(),
            kind: PhantomData,
        }
    }

    pub fn upgrade(&self) -> Option<Entity<T>> {
        Some(Entity {
            id: self.id,
            token: self.token.upgrade()?,
            kind: PhantomData,
        })
    }

    pub fn entity_id(&self) -> EntityId {
        self.id
    }

    pub fn update<C: AppContext, R>(
        &self,
        cx: &mut C,
        f: impl FnOnce(&mut T, &mut Context<T>) -> R,
    ) -> anyhow::Result<R>
    where
        T: 'static,
    {
        let entity = self.upgrade().context("entity released")?;
        Ok(entity.update(cx, f))
    }

    pub fn update_in<R>(
        &self,
        cx: &mut AsyncWindowContext,
        f: impl FnOnce(&mut T, &mut Window, &mut Context<T>) -> R,
    ) -> anyhow::Result<R>
    where
        T: 'static,
    {
        let entity = self.upgrade().context("entity released")?;
        cx.update(|window, cx| entity.update(cx, |this, cx| f(this, window, cx)))
    }

    pub fn read_with<C: AppContext, R>(
        &self,
        cx: &C,
        f: impl FnOnce(&T, &App) -> R,
    ) -> anyhow::Result<R>
    where
        T: 'static,
    {
        let entity = self.upgrade().context("entity released")?;
        Ok(entity.read_with(cx, f))
    }
}

impl<T: 'static> Entity<T> {
    pub fn entity_id(&self) -> EntityId {
        self.id
    }

    pub fn downgrade(&self) -> WeakEntity<T> {
        WeakEntity {
            id: self.id,
            token: Arc::downgrade(&self.token),
            kind: PhantomData,
        }
    }

    pub fn read<'a>(&self, cx: &'a App) -> &'a T {
        if let Some(reads) = cx.reads.borrow_mut().last_mut() {
            reads.insert(self.id);
        }
        cx.entities
            .get(&self.id)
            .and_then(|slot| slot.as_ref())
            .and_then(|b| b.downcast_ref::<T>())
            .expect("an entity is read while it is not being updated")
    }

    pub fn read_with<C: AppContext, R>(&self, cx: &C, f: impl FnOnce(&T, &App) -> R) -> R {
        cx.read_app(|cx| f(self.read(cx), cx))
    }

    pub fn update<C: AppContext, R>(
        &self,
        cx: &mut C,
        f: impl FnOnce(&mut T, &mut Context<T>) -> R,
    ) -> R {
        cx.update_app(|app| self.update_leased(app, f))
    }

    fn update_leased<R>(&self, app: &mut App, f: impl FnOnce(&mut T, &mut Context<T>) -> R) -> R {
        app.depth += 1;
        let mut lease = app
            .entities
            .get_mut(&self.id)
            .and_then(|slot| slot.take())
            .expect("an entity is updated while it is not already being updated");
        let value = lease
            .downcast_mut::<T>()
            .expect("an entity holds the type its handle names");
        let mut context = Context {
            app,
            entity: self.clone(),
        };
        let out = f(value, &mut context);
        let app = context.app;
        app.entities.insert(self.id, Some(lease));
        app.depth -= 1;
        app.flush();
        out
    }

    pub fn update_in<R>(
        &self,
        window: &mut Window,
        cx: &mut App,
        f: impl FnOnce(&mut T, &mut Window, &mut Context<T>) -> R,
    ) -> R {
        self.update(cx, |this, cx| f(this, window, cx))
    }

    pub fn into_any(self) -> AnyEntity {
        AnyEntity {
            id: self.id,
            token: self.token,
            kind: TypeId::of::<T>(),
        }
    }
}

#[derive(Clone)]
pub struct AnyEntity {
    id: EntityId,
    token: Arc<Token>,
    kind: TypeId,
}

impl AnyEntity {
    pub fn entity_id(&self) -> EntityId {
        self.id
    }

    pub fn downcast<T: 'static>(self) -> Option<Entity<T>> {
        (self.kind == TypeId::of::<T>()).then(|| Entity {
            id: self.id,
            token: self.token,
            kind: PhantomData,
        })
    }
}

pub trait AppContext {
    fn update_app<R>(&mut self, f: impl FnOnce(&mut App) -> R) -> R;

    fn read_app<R>(&self, f: impl FnOnce(&App) -> R) -> R;

    #[allow(clippy::new_ret_no_self, clippy::wrong_self_convention)]
    fn new<T: 'static>(&mut self, build: impl FnOnce(&mut Context<T>) -> T) -> Entity<T>
    where
        Self: Sized,
    {
        self.update_app(|cx| cx.new_entity(build))
    }
}

impl AppContext for App {
    fn update_app<R>(&mut self, f: impl FnOnce(&mut App) -> R) -> R {
        f(self)
    }

    fn read_app<R>(&self, f: impl FnOnce(&App) -> R) -> R {
        f(self)
    }
}

impl<T> AppContext for Context<'_, T> {
    fn update_app<R>(&mut self, f: impl FnOnce(&mut App) -> R) -> R {
        f(self.app)
    }

    fn read_app<R>(&self, f: impl FnOnce(&App) -> R) -> R {
        f(self.app)
    }
}

pub trait Global: 'static {}

pub trait EventEmitter<E: 'static>: 'static {}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct SubscriptionId(u64);

type ObserverFn = Box<dyn FnMut(&mut App) -> bool>;
type SubscriberFn = Box<dyn FnMut(&dyn Any, &mut App) -> bool>;

pub struct Subscription {
    drop: Option<Box<dyn FnOnce()>>,
}

impl Subscription {
    pub fn new(drop: impl FnOnce() + 'static) -> Subscription {
        Subscription {
            drop: Some(Box::new(drop)),
        }
    }

    pub fn detach(mut self) {
        self.drop = None;
    }
}

impl Drop for Subscription {
    fn drop(&mut self) {
        if let Some(f) = self.drop.take() {
            f();
        }
    }
}

enum Effect {
    Notify(EntityId),
    Emit {
        emitter: EntityId,
        kind: TypeId,
        event: Box<dyn Any>,
    },
    Defer(Box<dyn FnOnce(&mut App)>),
}

type Cancelled = Arc<Mutex<HashSet<SubscriptionId>>>;
pub(crate) type GlobalAction = Box<dyn FnMut(&dyn Any, &mut App)>;

pub struct App {
    entities: HashMap<EntityId, Option<Box<dyn Any>>>,
    next_id: u64,
    released: Released,
    globals: HashMap<TypeId, Box<dyn Any>>,
    observers: HashMap<EntityId, Vec<(SubscriptionId, ObserverFn)>>,
    subscribers: HashMap<(EntityId, TypeId), Vec<(SubscriptionId, SubscriberFn)>>,
    cancelled: Cancelled,
    effects: VecDeque<Effect>,
    depth: usize,
    flushing: bool,
    pub(crate) windows: HashMap<WindowId, Option<Box<Window>>>,
    refresh_owed: HashSet<WindowId>,
    pub(crate) drawing: Option<WindowId>,
    pub(crate) unseen_ids: Vec<WindowId>,
    pub(crate) next_window: u64,
    pub(crate) keymap: Rc<RefCell<Keymap>>,
    pub(crate) global_actions: HashMap<TypeId, Vec<GlobalAction>>,
    pub(crate) clipboard: Option<String>,
    pub(crate) system_clipboard: bool,
    pub(crate) quit: bool,
    pub(crate) reduce_motion: bool,
    pub(crate) opened_urls: Vec<String>,
    pub(crate) rem_size: f32,
    pub(crate) displays: Vec<std::rc::Rc<super::display::PlatformDisplay>>,
    pub(crate) prompt_builder: Option<std::rc::Rc<super::prompt::PromptBuilder>>,
    pub(crate) focus_counts: Arc<super::window::FocusCounts>,
    pub(crate) menus: Option<Vec<super::menu::Menu>>,
    pub(crate) interceptors: super::requests::Interceptors,
    pub(crate) active_window: Option<WindowId>,
    pub(crate) hide_requested: std::cell::Cell<bool>,
    pub(crate) activate_requested: std::cell::Cell<Option<bool>>,
    pub(crate) notified: HashMap<WindowId, HashSet<EntityId>>,
    pub(crate) reads: RefCell<Vec<HashSet<EntityId>>>,
    pub(crate) propagate: bool,
    pub(crate) text_system: Arc<super::text_system::TextSystem>,
    asset_source: Arc<dyn super::assets::AssetSource>,
    wake: Option<Box<dyn Fn()>>,
    dispatcher: Dispatcher,
    foreground: ForegroundExecutor,
    background: BackgroundExecutor,
    this: RcWeak<RefCell<App>>,
}

impl App {
    pub fn start(dispatcher: Dispatcher) -> Rc<RefCell<App>> {
        Rc::new_cyclic(|this: &RcWeak<RefCell<App>>| {
            std::cell::RefCell::new(App {
                entities: HashMap::new(),
                next_id: 1,
                released: Arc::new(Mutex::new(Vec::new())),
                globals: HashMap::new(),
                observers: HashMap::new(),
                subscribers: HashMap::new(),
                cancelled: Arc::new(Mutex::new(HashSet::new())),
                effects: VecDeque::new(),
                depth: 0,
                flushing: false,
                windows: HashMap::new(),
                refresh_owed: HashSet::new(),
                drawing: None,
                unseen_ids: Vec::new(),
                next_window: 1,
                keymap: Rc::default(),
                global_actions: HashMap::new(),
                clipboard: None,
                system_clipboard: false,
                quit: false,
                reduce_motion: false,
                opened_urls: Vec::new(),
                rem_size: 16.,
                displays: Vec::new(),
                prompt_builder: None,
                focus_counts: Arc::default(),
                menus: None,
                interceptors: Default::default(),
                active_window: None,
                hide_requested: Default::default(),
                activate_requested: Default::default(),
                notified: HashMap::new(),
                reads: RefCell::new(Vec::new()),
                propagate: true,
                text_system: Arc::new(super::text_system::TextSystem::new(
                    super::headless::bundled_fonts(),
                )),
                asset_source: Arc::new(()),
                wake: None,
                foreground: ForegroundExecutor::new(dispatcher.clone()),
                background: BackgroundExecutor::new(dispatcher.clone()),
                dispatcher,
                this: this.clone(),
            })
        })
    }

    pub fn dispatcher(&self) -> &Dispatcher {
        &self.dispatcher
    }

    pub fn foreground_executor(&self) -> &ForegroundExecutor {
        &self.foreground
    }

    pub fn background_executor(&self) -> &BackgroundExecutor {
        &self.background
    }

    pub fn rem_size(&self) -> f32 {
        self.rem_size
    }

    pub fn new_entity<T: 'static>(
        &mut self,
        build: impl FnOnce(&mut Context<T>) -> T,
    ) -> Entity<T> {
        let id = EntityId(self.next_id);
        self.next_id += 1;
        let entity = Entity {
            id,
            token: Arc::new(Token {
                id,
                released: self.released.clone(),
            }),
            kind: PhantomData,
        };
        self.entities.insert(id, None);
        self.depth += 1;
        let mut context = Context {
            app: self,
            entity: entity.clone(),
        };
        let value = build(&mut context);
        let app = context.app;
        app.entities.insert(id, Some(Box::new(value)));
        app.depth -= 1;
        app.flush();
        entity
    }

    #[allow(clippy::new_ret_no_self)]
    pub fn new<T: 'static>(&mut self, build: impl FnOnce(&mut Context<T>) -> T) -> Entity<T> {
        self.new_entity(build)
    }

    pub fn is_alive(&self, id: EntityId) -> bool {
        self.entities.contains_key(&id)
    }

    pub fn notify(&mut self, id: EntityId) {
        self.effects.push_back(Effect::Notify(id));
        self.flush();
    }

    pub fn defer(&mut self, f: impl FnOnce(&mut App) + 'static) {
        self.effects.push_back(Effect::Defer(Box::new(f)));
        self.flush();
    }

    fn next_subscription(&mut self) -> SubscriptionId {
        self.next_id += 1;
        SubscriptionId(self.next_id)
    }

    fn cancel_on_drop(&self, id: SubscriptionId) -> Subscription {
        let cancelled = self.cancelled.clone();
        Subscription {
            drop: Some(Box::new(move || {
                cancelled
                    .lock()
                    .unwrap_or_else(|e| e.into_inner())
                    .insert(id);
            })),
        }
    }

    pub fn observe<T: 'static>(
        &mut self,
        entity: &Entity<T>,
        mut on_notify: impl FnMut(Entity<T>, &mut App) + 'static,
    ) -> Subscription {
        let id = self.next_subscription();
        let weak = entity.downgrade();
        self.observers.entry(entity.id).or_default().push((
            id,
            Box::new(move |cx| match weak.upgrade() {
                Some(e) => {
                    on_notify(e, cx);
                    true
                }
                None => false,
            }),
        ));
        self.cancel_on_drop(id)
    }

    pub fn subscribe<T: EventEmitter<E>, E: 'static>(
        &mut self,
        entity: &Entity<T>,
        mut on_event: impl FnMut(Entity<T>, &E, &mut App) + 'static,
    ) -> Subscription {
        let id = self.next_subscription();
        let weak = entity.downgrade();
        self.subscribers
            .entry((entity.id, TypeId::of::<E>()))
            .or_default()
            .push((
                id,
                Box::new(move |event, cx| match weak.upgrade() {
                    Some(e) => {
                        on_event(e, event.downcast_ref::<E>().expect("the event type"), cx);
                        true
                    }
                    None => false,
                }),
            ));
        self.cancel_on_drop(id)
    }

    fn is_cancelled(&self, id: SubscriptionId) -> bool {
        self.cancelled
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .contains(&id)
    }

    pub(crate) fn flush(&mut self) {
        if self.depth > 0 || self.flushing {
            return;
        }
        self.flushing = true;
        loop {
            let released: Vec<EntityId> =
                std::mem::take(&mut *self.released.lock().unwrap_or_else(|e| e.into_inner()));
            for id in released {
                self.entities.remove(&id);
                self.observers.remove(&id);
                self.subscribers.retain(|(e, _), _| *e != id);
            }
            let Some(effect) = self.effects.pop_front() else {
                break;
            };
            match effect {
                Effect::Notify(id) => {
                    self.invalidate_view(id);
                    if let Some(mut list) = self.observers.remove(&id) {
                        let mut kept = Vec::with_capacity(list.len());
                        for (sub, mut f) in list.drain(..) {
                            if !self.is_cancelled(sub) && f(self) {
                                kept.push((sub, f));
                            }
                        }
                        self.observers.entry(id).or_default().splice(0..0, kept);
                    }
                }
                Effect::Emit {
                    emitter,
                    kind,
                    event,
                } => {
                    if let Some(mut list) = self.subscribers.remove(&(emitter, kind)) {
                        let mut kept = Vec::with_capacity(list.len());
                        for (sub, mut f) in list.drain(..) {
                            if !self.is_cancelled(sub) && f(event.as_ref(), self) {
                                kept.push((sub, f));
                            }
                        }
                        self.subscribers
                            .entry((emitter, kind))
                            .or_default()
                            .splice(0..0, kept);
                    }
                }
                Effect::Defer(f) => f(self),
            }
        }
        self.draw_unseen();
        self.flushing = false;
    }

    pub(crate) fn take_notified(&mut self, window: WindowId) -> HashSet<EntityId> {
        self.notified
            .get_mut(&window)
            .map(std::mem::take)
            .unwrap_or_default()
    }

    pub(crate) fn give_back_notified(&mut self, window: WindowId, mut set: HashSet<EntityId>) {
        set.clear();
        if let Some(slot) = self.notified.get_mut(&window) {
            if slot.is_empty() && slot.capacity() < set.capacity() {
                *slot = set;
            }
        }
    }

    fn invalidate_view(&mut self, id: EntityId) {
        super::test::frame_counts::note_notified(id);
        for set in self.notified.values_mut() {
            set.insert(id);
        }
        if let Some(wake) = &self.wake {
            wake();
        }
    }

    pub(crate) fn wake(&self) {
        if let Some(wake) = &self.wake {
            wake();
        }
    }

    pub fn asset_source(&self) -> &Arc<dyn super::assets::AssetSource> {
        &self.asset_source
    }

    pub(crate) fn set_asset_source(&mut self, source: Arc<dyn super::assets::AssetSource>) {
        self.asset_source = source;
    }

    pub fn on_wake(&mut self, wake: impl Fn() + 'static) {
        self.wake = Some(Box::new(wake));
    }

    pub fn refresh_windows(&mut self) {
        for (id, slot) in &mut self.windows {
            match slot {
                Some(window) => window.refresh(),
                None if self.drawing == Some(*id) => {}
                None => {
                    self.refresh_owed.insert(*id);
                }
            }
        }
        if let Some(wake) = &self.wake {
            wake();
        }
    }

    pub fn stop_propagation(&mut self) {
        self.propagate = false;
    }

    pub fn propagate(&mut self) {
        self.propagate = true;
    }

    pub fn bind_keys(&mut self, bindings: impl IntoIterator<Item = KeyBinding>) {
        self.keymap.borrow_mut().add_bindings(bindings);
    }

    pub fn clear_key_bindings(&mut self) {
        self.keymap.borrow_mut().clear();
    }

    pub fn key_bindings(&self) -> Rc<RefCell<Keymap>> {
        self.keymap.clone()
    }

    pub fn platform_info(&self) -> super::keys::PlatformInfo {
        super::keys::PlatformInfo {
            os: super::keys::OperatingSystem::host(),
        }
    }

    pub(crate) fn dispatch_global_action(&mut self, action: &dyn Action) -> bool {
        let kind = action.as_any().type_id();
        let Some(mut handlers) = self.global_actions.remove(&kind) else {
            return false;
        };
        for h in &mut handlers {
            h(action.as_any(), self);
        }
        let added = self.global_actions.remove(&kind).unwrap_or_default();
        handlers.extend(added);
        self.global_actions.insert(kind, handlers);
        true
    }

    pub fn focus_handle(&self) -> super::window::FocusHandle {
        super::window::FocusHandle::new(&self.focus_counts)
    }

    pub fn on_action<A: Action>(&mut self, mut handler: impl FnMut(&A, &mut App) + 'static) {
        self.global_actions
            .entry(TypeId::of::<A>())
            .or_default()
            .push(Box::new(move |action, cx| {
                if let Some(action) = action.downcast_ref::<A>() {
                    handler(action, cx);
                }
            }));
    }

    pub fn global<G: Global>(&self) -> &G {
        self.try_global().expect("the global is set")
    }

    pub fn try_global<G: Global>(&self) -> Option<&G> {
        self.globals.get(&TypeId::of::<G>())?.downcast_ref()
    }

    pub fn global_mut<G: Global>(&mut self) -> &mut G {
        self.globals
            .get_mut(&TypeId::of::<G>())
            .and_then(|g| g.downcast_mut())
            .expect("the global is set")
    }

    pub fn set_global<G: Global>(&mut self, global: G) {
        self.globals.insert(TypeId::of::<G>(), Box::new(global));
    }

    pub fn default_global<G: Global + Default>(&mut self) -> &mut G {
        self.globals
            .entry(TypeId::of::<G>())
            .or_insert_with(|| Box::new(G::default()))
            .downcast_mut()
            .expect("the global's type")
    }

    pub fn update_global<G: Global, R>(&mut self, f: impl FnOnce(&mut G, &mut App) -> R) -> R {
        let mut g = self
            .globals
            .remove(&TypeId::of::<G>())
            .expect("the global is set");
        let out = f(g.downcast_mut().expect("the global's type"), self);
        self.globals.insert(TypeId::of::<G>(), g);
        out
    }

    pub fn has_global<G: Global>(&self) -> bool {
        self.globals.contains_key(&TypeId::of::<G>())
    }

    pub fn spawn<AsyncFn, R>(&self, f: AsyncFn) -> Task<R>
    where
        AsyncFn: AsyncFnOnce(&mut AsyncApp) -> R + 'static,
        R: 'static,
    {
        let mut cx = self.to_async();
        self.foreground.spawn(async move { f(&mut cx).await })
    }

    pub fn background_spawn<T: Send + 'static>(
        &self,
        future: impl Future<Output = T> + Send + 'static,
    ) -> Task<T> {
        self.background.spawn(future)
    }

    pub fn to_async(&self) -> AsyncApp {
        AsyncApp {
            app: self.this.clone(),
            background: self.background.clone(),
            foreground: self.foreground.clone(),
        }
    }

    pub fn write_to_clipboard(&mut self, item: ClipboardItem) {
        if self.system_clipboard {
            super::clipboard::write(&item.text);
        }
        self.clipboard = Some(item.text);
    }

    pub fn read_from_clipboard(&self) -> Option<ClipboardItem> {
        let text = if self.system_clipboard {
            super::clipboard::read().or_else(|| self.clipboard.clone())
        } else {
            self.clipboard.clone()
        };
        text.map(|text| ClipboardItem { text })
    }

    pub fn quit(&mut self) {
        self.quit = true;
    }

    pub fn has_quit(&self) -> bool {
        self.quit
    }

    pub fn open_url(&mut self, url: &str) {
        self.opened_urls.push(url.to_string());
    }

    pub fn opened_urls(&self) -> &[String] {
        &self.opened_urls
    }

    pub fn reduce_motion(&self) -> bool {
        self.reduce_motion
    }

    pub fn set_reduce_motion(&mut self, on: bool) {
        self.reduce_motion = on;
    }

    pub fn windows(&self) -> Vec<AnyWindowHandle> {
        let mut ids: Vec<_> = self.windows.keys().copied().collect();
        ids.sort();
        ids.into_iter().map(AnyWindowHandle::from_id).collect()
    }

    pub fn update_window<R>(
        &mut self,
        id: WindowId,
        f: impl FnOnce(&mut Window, &mut App) -> R,
    ) -> Option<R> {
        let mut window = self.windows.get_mut(&id)?.take()?;
        self.depth += 1;
        let out = f(&mut window, self);
        self.depth -= 1;
        if self.refresh_owed.remove(&id) {
            window.refresh();
        }
        if let Some(slot) = self.windows.get_mut(&id) {
            *slot = Some(window);
        }
        self.flush();
        Some(out)
    }

    pub fn remove_window(&mut self, id: WindowId) {
        self.windows.remove(&id);
        self.notified.remove(&id);
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ClipboardItem {
    text: String,
}

impl ClipboardItem {
    pub fn new_string(text: String) -> Self {
        ClipboardItem { text }
    }

    pub fn text(&self) -> Option<String> {
        Some(self.text.clone())
    }
}

pub struct Context<'a, T> {
    app: &'a mut App,
    entity: Entity<T>,
}

impl<T> Deref for Context<'_, T> {
    type Target = App;
    fn deref(&self) -> &App {
        self.app
    }
}

impl<T> DerefMut for Context<'_, T> {
    fn deref_mut(&mut self) -> &mut App {
        self.app
    }
}

impl<'a, T: 'static> Context<'a, T> {
    pub fn entity(&self) -> Entity<T> {
        self.entity.clone()
    }

    pub fn weak_entity(&self) -> WeakEntity<T> {
        self.entity.downgrade()
    }

    pub fn entity_id(&self) -> EntityId {
        self.entity.id
    }

    pub fn notify(&mut self) {
        let id = self.entity.id;
        super::test::frame_counts::name_entity(id, std::any::type_name::<T>());
        self.app.effects.push_back(Effect::Notify(id));
    }

    pub fn emit<E: 'static>(&mut self, event: E)
    where
        T: EventEmitter<E>,
    {
        let id = self.entity.id;
        self.app.effects.push_back(Effect::Emit {
            emitter: id,
            kind: TypeId::of::<E>(),
            event: Box::new(event),
        });
    }

    #[allow(clippy::new_ret_no_self)]
    pub fn new<U: 'static>(&mut self, build: impl FnOnce(&mut Context<U>) -> U) -> Entity<U> {
        self.app.new_entity(build)
    }

    pub fn observe<U: 'static>(
        &mut self,
        other: &Entity<U>,
        mut on_notify: impl FnMut(&mut T, Entity<U>, &mut Context<T>) + 'static,
    ) -> Subscription {
        let this = self.weak_entity();
        self.app.observe(other, move |other, cx| {
            if let Some(this) = this.upgrade() {
                this.update(cx, |t, cx| on_notify(t, other, cx));
            }
        })
    }

    pub fn subscribe<U: EventEmitter<E>, E: 'static>(
        &mut self,
        other: &Entity<U>,
        mut on_event: impl FnMut(&mut T, Entity<U>, &E, &mut Context<T>) + 'static,
    ) -> Subscription {
        let this = self.weak_entity();
        self.app.subscribe(other, move |other, event, cx| {
            if let Some(this) = this.upgrade() {
                this.update(cx, |t, cx| on_event(t, other, event, cx));
            }
        })
    }

    pub fn spawn<AsyncFn, R>(&self, f: AsyncFn) -> Task<R>
    where
        T: 'static,
        AsyncFn: AsyncFnOnce(WeakEntity<T>, &mut AsyncApp) -> R + 'static,
        R: 'static,
    {
        let this = self.weak_entity();
        let mut cx = self.app.to_async();
        self.app
            .foreground
            .spawn(async move { f(this, &mut cx).await })
    }

    pub fn defer_in(
        &mut self,
        window: &Window,
        f: impl FnOnce(&mut T, &mut Window, &mut Context<T>) + 'static,
    ) where
        T: 'static,
    {
        let this = self.weak_entity();
        let id = window.window_id();
        self.app.defer(move |cx| {
            cx.update_window(id, |window, cx| {
                this.update(cx, |this, cx| f(this, window, cx)).ok();
            });
        });
    }

    pub fn spawn_in<AsyncFn, R>(&self, window: &Window, f: AsyncFn) -> Task<R>
    where
        T: 'static,
        AsyncFn: AsyncFnOnce(WeakEntity<T>, &mut AsyncWindowContext) -> R + 'static,
        R: 'static,
    {
        let this = self.weak_entity();
        let mut cx = AsyncWindowContext {
            app: self.app.to_async(),
            window: window.window_handle(),
        };
        self.app
            .foreground
            .spawn(async move { f(this, &mut cx).await })
    }

    pub fn subscribe_in<Emitter: EventEmitter<Evt>, Evt: 'static>(
        &mut self,
        emitter: &Entity<Emitter>,
        window: &Window,
        mut on_event: impl FnMut(&mut T, &Entity<Emitter>, &Evt, &mut Window, &mut Context<T>) + 'static,
    ) -> Subscription
    where
        T: 'static,
    {
        let this = self.weak_entity();
        let id = window.window_id();
        self.app.subscribe(emitter, move |emitter, event, cx| {
            cx.update_window(id, |window, cx| {
                this.update(cx, |this, cx| on_event(this, &emitter, event, window, cx))
                    .ok();
            });
        })
    }

    pub fn processor<E, R>(
        &self,
        f: impl Fn(&mut T, E, &mut Window, &mut Context<T>) -> R + 'static,
    ) -> impl Fn(E, &mut Window, &mut App) -> R + 'static {
        let this = self.entity();
        move |event, window, cx| this.update(cx, |t, cx| f(t, event, window, cx))
    }

    pub fn listener<E: ?Sized>(
        &self,
        f: impl Fn(&mut T, &E, &mut Window, &mut Context<T>) + 'static,
    ) -> impl Fn(&E, &mut Window, &mut App) + 'static {
        let this = self.weak_entity();
        move |event, window, cx| {
            if let Some(this) = this.upgrade() {
                this.update(cx, |t, cx| f(t, event, window, cx));
            }
        }
    }
}

#[derive(Clone)]
pub struct AsyncApp {
    app: RcWeak<RefCell<App>>,
    background: BackgroundExecutor,
    foreground: ForegroundExecutor,
}

pub struct AsyncWindowContext {
    app: AsyncApp,
    window: super::window::AnyWindowHandle,
}

impl Deref for AsyncWindowContext {
    type Target = AsyncApp;
    fn deref(&self) -> &AsyncApp {
        &self.app
    }
}

impl DerefMut for AsyncWindowContext {
    fn deref_mut(&mut self) -> &mut AsyncApp {
        &mut self.app
    }
}

impl Window {
    pub fn spawn<AsyncFn, R>(&self, cx: &App, f: AsyncFn) -> Task<R>
    where
        AsyncFn: AsyncFnOnce(&mut AsyncWindowContext) -> R + 'static,
        R: 'static,
    {
        let mut async_cx = AsyncWindowContext {
            app: cx.to_async(),
            window: self.window_handle(),
        };
        cx.foreground.spawn(async move { f(&mut async_cx).await })
    }
}

impl AsyncWindowContext {
    pub fn window_handle(&self) -> super::window::AnyWindowHandle {
        self.window
    }

    pub fn update<R>(&mut self, f: impl FnOnce(&mut Window, &mut App) -> R) -> anyhow::Result<R> {
        let window = self.window;
        self.app
            .update_window(window, |_, window, cx| f(window, cx))
    }
}

impl AppContext for AsyncWindowContext {
    fn update_app<R>(&mut self, f: impl FnOnce(&mut App) -> R) -> R {
        self.app.update_app(f)
    }

    fn read_app<R>(&self, f: impl FnOnce(&App) -> R) -> R {
        self.app.read_app(f)
    }
}

impl AppContext for AsyncApp {
    fn update_app<R>(&mut self, f: impl FnOnce(&mut App) -> R) -> R {
        AsyncApp::update(self, f)
    }

    fn read_app<R>(&self, f: impl FnOnce(&App) -> R) -> R {
        let app = self.app.upgrade().expect("app was released");
        let app = app.borrow();
        f(&app)
    }
}

impl AsyncApp {
    pub fn update<R>(&self, f: impl FnOnce(&mut App) -> R) -> R {
        let app = self.app.upgrade().expect("app was released");
        let mut app = app.borrow_mut();
        let out = f(&mut app);
        if app.depth == 0 {
            app.flush();
        }
        out
    }

    pub fn update_window<R>(
        &mut self,
        window: impl Into<super::window::AnyWindowHandle>,
        f: impl FnOnce(AnyView, &mut Window, &mut App) -> R,
    ) -> anyhow::Result<R> {
        let app = self.app.upgrade().context("app was released")?;
        let mut app = app.try_borrow_mut()?;
        let id = window.into().window_id();
        app.update_window(id, |window, cx| {
            let root = window.root.clone().context("window has no root view")?;
            Ok(f(root, window, cx))
        })
        .context("window not found")?
    }

    pub fn background_spawn<R: Send + 'static>(
        &self,
        future: impl Future<Output = R> + Send + 'static,
    ) -> Task<R> {
        self.background.spawn(future)
    }

    pub fn background_executor(&self) -> &BackgroundExecutor {
        &self.background
    }

    pub fn spawn<T: 'static>(&self, future: impl Future<Output = T> + 'static) -> Task<T> {
        self.foreground.spawn(future)
    }
}
