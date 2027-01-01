//! Issue #2494: a 3D writer layer in the app's canvas panel, drawn through a GPU-layer view (the owner's decision on
//! the issue). The panel hands the view a revision's canonical document by its hash in the evidence store, so the
//! view draws only what the canvas core checked. A render thread evaluates it through `deep-play`, as render-back
//! does, and scene3d's render module draws it into the view's slots on the app's one device, zero copy; the UI thread
//! only latches the newest slot, paints it in place ([`crate::gpu_view`]) and asks for the next frame. A frame is
//! asked for when the last one's `valid_until` has passed on the display's clock (Transport), so a still document
//! draws once. A revision the view can't evaluate or draw gives its reason, which the panel shows in the layer's place.

use std::cell::Cell;
use std::collections::BTreeMap;
use std::hash::{Hash, Hasher};
use std::path::PathBuf;
use std::rc::Rc;
use std::sync::{mpsc, Arc, Mutex, MutexGuard, OnceLock};
use std::time::{Duration, Instant};

use deep_canvas::camera::{Offsets, NO_TURN};
use deep_canvas::registry::{BuildSet, Registry, Sealed};
use deep_canvas_effects::particles::spec::Refusal;
use deep_canvas_marks::boil::Boil;
use deep_canvas_marks::hand;
use deep_canvas_marks::scene::Record;
use deep_canvas_motion::eval::Validity;
use deep_canvas_motion::program::{Program, State};
use deep_canvas_scene3d::contributed::Fills;
use deep_canvas_scene3d::dress::Dressed;
use deep_canvas_scene3d::light::Texels;
use deep_canvas_scene3d::scene::{Assets, Camera, Labels, Scene};
use deep_effects_render::drawn::{frame3, Frame3, Post3};
use deep_effects_render::frame::{Effects, Shared as Post};
use deep_effects_render::scene::{staged, Staged};
use deep_gpu::device::Gpu;
use deep_gpu::encode::Pool;
use deep_gpu::surface::Path;
use deep_gpu::view::{Config, Ui, View};
use deep_scene3d_render::{Module3, Shared};
use deep_shell::ui::{
    px, size, App, AsyncWindowContext, Bounds, ImageFrame, Pixels, RenderImage, Task, Window,
};
use serde_json::{json, Map, Value};

/// Flicks a second (canvas primitives: Time and the flick).
const FLICKS: u128 = 705_600_000;

/// The handoff every view takes (GPU surface: `path`).
pub(crate) const PATH: Path = Path::ZeroCopy;

const ASSET: &str = "/look/asset";

const QUIET: Duration = Duration::from_secs(2);

#[derive(Clone, Debug, PartialEq)]
pub struct Reason {
    pub recorded: String,
    pub shown: String,
}

impl From<String> for Reason {
    fn from(code: String) -> Reason {
        Reason {
            recorded: code.clone(),
            shown: code,
        }
    }
}

impl From<&str> for Reason {
    fn from(code: &str) -> Reason {
        code.to_owned().into()
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Session {
    pub playhead: Option<i64>,
    pub offsets: Offsets,
    pub rate: Option<f64>,
}

impl Session {
    pub fn of(state: &Value) -> Option<Session> {
        let user = state.pointer("/camera/user")?;
        let pan = user["pan"].as_array()?;
        let axis = |i: usize| pan.get(i).and_then(Value::as_f64);
        Some(Session {
            playhead: state.pointer("/view/playhead").and_then(Value::as_i64),
            rate: (state.pointer("/view/rate").and_then(Value::as_f64))
                .filter(|r| r.is_finite() && *r > 0.0 && *r != 1.0),
            offsets: Offsets {
                azimuth: user["azimuth"].as_f64()?,
                elevation: user["elevation"].as_f64()?,
                zoom: user["zoom"].as_f64()?,
                pan: [axis(0)?, axis(1)?, axis(2)?],
                turn: serde_json::from_value(user["turn"].clone()).unwrap_or(NO_TURN),
            },
        })
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Clock(Instant, i64);

impl Default for Clock {
    fn default() -> Clock {
        Clock(Instant::now(), 0)
    }
}

impl Clock {
    pub fn now(&self, session: &Session) -> i64 {
        let elapsed = (self.0.elapsed().as_nanos() * FLICKS / 1_000_000_000) as f64;
        let played = self.1 + (elapsed * session.rate.unwrap_or(1.0)) as i64;
        session.playhead.unwrap_or(played)
    }

    pub fn take(&mut self, from: i64, session: &Session) {
        if session.playhead.is_none() && from > self.now(session) {
            *self = Clock(Instant::now(), from);
        }
    }

    pub fn steer(&mut self, was: &Session, to: &Session) {
        if let (Some(at), None) = (was.playhead, to.playhead) {
            *self = Clock(Instant::now(), at);
        } else if was.playhead.is_none() && to.rate != was.rate {
            *self = Clock(Instant::now(), self.now(was));
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Played {
    pub form: String,
    pub look: Option<String>,
    pub flat: bool,
    pub from: i64,
    pub readings: BTreeMap<String, Value>,
}

impl Played {
    pub fn of(layer: &Value) -> Option<Played> {
        let text = |key: &str| layer[key].as_str().map(str::to_owned);
        let scene = text("scene");
        let readings = layer["readings"].as_object().into_iter().flatten();
        Some(Played {
            flat: scene.is_none(),
            form: scene.or_else(|| text("page"))?,
            look: text("look"),
            from: layer["from"].as_i64().unwrap_or(0),
            readings: readings.map(|(k, v)| (k.clone(), v.clone())).collect(),
        })
    }
}

fn held() -> Result<&'static Sealed, Reason> {
    // fixed: the sealed module registry, built on first use
    static HELD: OnceLock<Result<Sealed, String>> = OnceLock::new();
    let sealed = HELD.get_or_init(|| {
        let modules = deep_module_catalog::modules("app.scene-view")?;
        let registry = modules
            .into_iter()
            .fold(Registry::new(BuildSet::Full), Registry::with);
        registry
            .seal()
            .map_err(|e| format!("{}: {}", e.code, e.what))
    });
    sealed.as_ref().map_err(|why| why.clone().into())
}

/// The app's one device for its GPU-layer views (GPU surface: `device: one per app`), opened with the first 3D layer.
// fixed: the app's one GPU device or why it failed to open, opened with the first 3D layer
static GPU: OnceLock<Result<Arc<Gpu>, String>> = OnceLock::new();

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

/// #2494's fixture: the read-back buffers the app's device has made, 0 while it has opened none.
#[cfg(feature = "canvas-fixture")]
pub(crate) fn readback_buffers() -> u64 {
    let gpu = GPU.get().and_then(|gpu| gpu.as_ref().ok());
    gpu.map_or(0, |gpu| gpu.device().device.counts().read().readbacks)
}

enum Ask {
    /// A revision's canonical document, by its hash in the evidence store.
    Scene(Played),
    Rate(f64),
    Frame {
        t: i64,
        room: [u32; 2],
        offsets: Offsets,
        still: bool,
    },
    /// #2494's fixture: the bytes of the slot that holds a frame, and its size.
    #[cfg(feature = "canvas-fixture")]
    Read(u64, mpsc::Sender<Option<(Vec<u8>, [u32; 2])>>),
}

/// What the render thread tells the panel.
#[derive(Clone, Default)]
struct Told {
    ui: Option<Ui>,
    /// Frames answered, drawn or not, and the last one drawn, as its slot carries it, with its size in px.
    answered: u64,
    drawn: u64,
    size: [u32; 2],
    /// When the frame drawn last changes next, on the view's clock; none for a still one.
    valid_until: Option<i64>,
    t: Option<i64>,
    asked_t: Option<i64>,
    took: Duration,
    /// Why the view draws nothing.
    reason: Option<Reason>,
    camera: Option<Camera>,
    items: Option<painter::Overlay>,
    views: Vec<hosted::Laid>,
    #[cfg(feature = "canvas-fixture")]
    times: Vec<(u64, i64, Value)>,
    #[cfg(feature = "canvas-fixture")]
    finished: Vec<(u64, Instant)>,
}

/// The panel's side of one layer's view.
pub struct SceneView {
    asks: mpsc::Sender<Ask>,
    told: Arc<Mutex<Told>>,
    render: std::thread::JoinHandle<()>,
    clock: Clock,
    session: Session,
    /// Frames asked for, the room the last was asked for in px, and whether the view holds a revision no frame
    /// was asked for yet.
    asked: Rc<Cell<u64>>,
    room: [u32; 2],
    still: bool,
    fresh: bool,
    steered: u64,
    pub(crate) caught_up: bool,
    wake_at: Option<(i64, Task<()>)>,
    /// #2494's fixture: the frame the last paint latched.
    #[cfg(feature = "canvas-fixture")]
    pub(crate) latched: Option<u64>,
    #[cfg(feature = "canvas-fixture")]
    pub(crate) latched_at: i64,
}

impl SceneView {
    /// A view whose documents and assets are read from `evidence`; its render thread ends with it.
    pub fn new(evidence: PathBuf, flat: bool) -> SceneView {
        match flat {
            true => SceneView::with(move |asked, told| page::render(evidence, asked, told)),
            false => SceneView::on(evidence, None),
        }
    }

    fn on(evidence: PathBuf, gpu: Option<Arc<Gpu>>) -> SceneView {
        SceneView::with(move |asked, told| render(evidence, gpu, asked, told))
    }

    fn with(
        render: impl FnOnce(mpsc::Receiver<Ask>, Arc<Mutex<Told>>) + Send + 'static,
    ) -> SceneView {
        let (asks, asked) = mpsc::channel();
        let told = Arc::new(Mutex::new(Told::default()));
        let theirs = told.clone();
        SceneView {
            asks,
            told,
            render: std::thread::spawn(move || render(asked, theirs)),
            clock: Clock::default(),
            session: Session::default(),
            asked: Rc::default(),
            room: [0, 0],
            still: false,
            fresh: false,
            steered: 0,
            caught_up: true,
            wake_at: None,
            #[cfg(feature = "canvas-fixture")]
            latched: None,
            #[cfg(feature = "canvas-fixture")]
            latched_at: 0,
        }
    }

    /// Takes a revision: its canonical document, by its hash.
    pub fn show(&mut self, played: &Played) {
        self.clock.take(played.from, &self.session);
        let _ = self.asks.send(Ask::Scene(played.clone()));
        self.fresh = true;
    }

    pub fn steer(&mut self, session: Session) {
        #[cfg(feature = "canvas-fixture")]
        let session = Session {
            playhead: (session.playhead).filter(|_| !crate::canvas_fixture::keeps_own_clock()),
            rate: (session.rate).filter(|_| !crate::canvas_fixture::ignores_the_rate()),
            ..session
        };
        if session == self.session {
            return;
        }
        self.clock.steer(&self.session, &session);
        self.session = session;
        let _ = self.asks.send(Ask::Rate(self.rate()));
        (self.fresh, self.caught_up) = (true, false);
        if self.room != [0, 0] && self.asked.get() == lock(&self.told).answered {
            self.ask(self.now(), self.room);
        }
    }

    fn ask(&mut self, t: i64, room: [u32; 2]) {
        self.asked.set(self.asked.get() + 1);
        if self.fresh {
            self.steered = self.asked.get();
        }
        (self.fresh, self.room) = (false, room);
        let still = self.still && self.session.playhead.is_none();
        let offsets = self.session.offsets;
        let _ = self.asks.send(Ask::Frame {
            t,
            room,
            offsets,
            still,
        });
    }

    pub fn now(&self) -> i64 {
        self.clock.now(&self.session)
    }

    fn rate(&self) -> f64 {
        self.session.rate.unwrap_or(1.0)
    }

    /// Why the view draws nothing, when it can't. A render thread that ended under the view, as on a panic, is one.
    pub fn reason(&self) -> Option<Reason> {
        let mut told = lock(&self.told);
        if self.render.is_finished() {
            told.reason
                .get_or_insert_with(|| "render_thread_ended".into());
        }
        told.reason.clone()
    }

    pub fn shown_t(&self) -> Option<i64> {
        lock(&self.told).t
    }

    pub fn camera(&self) -> Option<Camera> {
        lock(&self.told).camera.clone()
    }

    pub fn page(&self) -> Option<Arc<RenderImage>> {
        let told = lock(&self.told);
        let items = (told.items.as_ref()).filter(|_| told.ui.is_none() && told.reason.is_none());
        items.map(|items| items.image.clone())
    }

    pub fn draws_items(&self) -> bool {
        let told = lock(&self.told);
        told.drawn > 0 && told.reason.is_none()
    }

    /// Paints the newest ready slot in `bounds`, from its top left at the size its frame fits there, and returns
    /// the frame it holds. A frame that is due is asked for, one at a time, and while one is under way or not shown
    /// yet, the window draws again. One still to come wakes the window at its time.
    pub fn paint(&mut self, bounds: Bounds<Pixels>, window: &mut Window, cx: &App) -> Option<u64> {
        let told = lock(&self.told).clone();
        let side = |i: usize| px(told.size[i] as f32 / window.scale_factor());
        let fitted = Bounds {
            origin: bounds.origin,
            size: size(side(0), side(1)),
        };
        let shown = match &told.ui {
            Some(ui) => crate::gpu_view::paint(ui, fitted, window),
            None => Some(told.drawn).filter(|drawn| *drawn > 0),
        };
        let scale = window.scale_factor();
        let laid = told.views.iter().filter(|_| told.reason.is_none());
        let laid = laid.map(|l| (l, hosted::bounds(fitted, l.rect, scale)));
        if let Some(items) = told.items.as_ref().filter(|_| told.reason.is_none()) {
            items.paint(fitted, window);
        }
        for (view, at) in laid {
            crate::gpu_view::paint(&view.ui, at, window);
            if let Some(items) = &view.items {
                items.paint(at, window);
            }
        }
        #[cfg(feature = "canvas-fixture")]
        {
            (self.latched, self.latched_at) = (shown, self.now());
        }
        self.caught_up = told.reason.is_some();
        if told.reason.is_some() && !self.fresh {
            return shown;
        }
        let device =
            |side: Pixels| (f32::from(side) * window.scale_factor()).round().max(1.) as u32;
        let room = [device(bounds.size.width), device(bounds.size.height)];
        let t = self.now();
        let playing = self.session.playhead.is_none();
        let under_way = self.asked.get() > told.answered;
        let stale = match playing {
            true => told.valid_until.is_some_and(|v| v <= t),
            false => told.asked_t != Some(t),
        };
        let still = cx.reduce_motion();
        let due = self.fresh || room != self.room || stale || still != self.still;
        self.still = still;
        let steered = !self.fresh && told.answered >= self.steered;
        self.caught_up |= steered && shown >= Some(told.drawn);
        if due && !under_way {
            self.ask(t, room);
        }
        let draws_again = due || under_way || shown.unwrap_or(0) != told.drawn;
        #[cfg(feature = "canvas-fixture")]
        let draws_again = match crate::canvas_fixture::view_plant() {
            Some("arms_every_refresh") => true,
            Some("waits_for_its_timer") => draws_again && shown.is_none(),
            _ => draws_again,
        };
        if draws_again {
            self.wake_at = None;
            window.request_animation_frame();
        } else if let Some(until) = told.valid_until.filter(|_| playing) {
            self.sleep_until(until, t, told.took, window, cx);
        }
        shown
    }

    fn sleep_until(&mut self, until: i64, t: i64, took: Duration, window: &Window, cx: &App) {
        if self.wake_at.as_ref().is_some_and(|(at, _)| *at == until) {
            return;
        }
        let wake = wall_time(until - t, self.rate());
        #[cfg(feature = "canvas-fixture")]
        let wake = match crate::canvas_fixture::view_plant() {
            Some("sleeps_past_valid_until") => wake + Duration::from_millis(250),
            _ => wake,
        };
        let lead = took * 2
            + window
                .refresh_interval(cx)
                .unwrap_or(Duration::from_millis(17));
        let ask = wake.saturating_sub(lead);
        let (asks, asked, room, offsets, still) = (
            self.asks.clone(),
            self.asked.clone(),
            self.room,
            self.session.offsets,
            self.still,
        );
        let view = window.current_view();
        let now = Instant::now();
        let woken = window.spawn(cx, async move |cx| {
            until_instant(cx, now + ask).await;
            asked.set(asked.get() + 1);
            let _ = asks.send(Ask::Frame {
                t: until,
                room,
                offsets,
                still,
            });
            until_instant(cx, now + wake).await;
            if let Some(view) = view {
                let _ = cx.update(|_, cx| cx.notify(view));
            }
        });
        self.wake_at = Some((until, woken));
    }

    #[cfg(feature = "canvas-fixture")]
    pub(crate) fn finished(&self) -> Vec<(u64, Instant)> {
        lock(&self.told).finished.clone()
    }

    #[cfg(feature = "canvas-fixture")]
    pub(crate) fn drawn_at(&self, frame: u64) -> Option<(i64, Value)> {
        let told = lock(&self.told);
        let mut times = told.times.iter().filter(|(f, ..)| *f == frame);
        times.next().map(|(_, t, pose)| (*t, pose.clone()))
    }

    /// #2494's fixture: the bytes the slot holding `frame` holds, as GPUI samples them, and the slot's size.
    #[cfg(feature = "canvas-fixture")]
    pub(crate) fn read(&self, frame: u64) -> Option<(Vec<u8>, [u32; 2])> {
        let (to, from) = mpsc::channel();
        self.asks.send(Ask::Read(frame, to)).ok()?;
        from.recv().ok()?
    }
}

fn wall_time(flicks: i64, rate: f64) -> Duration {
    let nanos = flicks.max(0) as f64 * 1e9 / (FLICKS as f64 * rate);
    Duration::from_nanos(nanos.ceil() as u64)
}

async fn until_instant(cx: &AsyncWindowContext, at: Instant) {
    loop {
        let left = at.saturating_duration_since(Instant::now());
        if left.is_zero() {
            return;
        }
        let step = match left < Duration::from_millis(2) {
            true => left,
            false => left.mul_f64(0.8),
        };
        cx.background_executor().timer(step).await;
    }
}

/// A view, what it shares with its renderer, and the effects of its post stage.
type Opened = (
    View,
    Arc<Mutex<Shared>>,
    Arc<Mutex<Effects>>,
    Arc<Mutex<Frame3>>,
);

/// The view on the app's device: three slots handed off zero copy, drawn by scene3d's render module.
fn open(gpu: Option<Arc<Gpu>>) -> Result<Opened, String> {
    let gpu = match gpu {
        Some(gpu) => gpu,
        None => GPU.get_or_init(deep_shell::ui::device::gpu).clone()?,
    };
    let (module, shared) = Module3::new(Default::default());
    // #1719: the post stage render-back draws its frame through.
    let fx = Arc::new(Mutex::new(Effects::new(
        Default::default(),
        Default::default(),
    )));
    let drawn = Arc::new(Mutex::new(Frame3::default()));
    let post = Post3::new(Box::new(Post(fx.clone())), drawn.clone(), fx.clone());
    lock(&shared).post = Some(Box::new(post));
    let config = Config {
        path: PATH,
        slots: 3,
        size: [1, 1],
        upload_bytes_per_frame: 64 << 20,
    };
    Ok((
        View::new(gpu, config, Box::new(module), Pool::new(1))?,
        shared,
        fx,
        drawn,
    ))
}

fn lacks(doc: &Value, held: &Sealed) -> Option<Reason> {
    let requires = doc.pointer("/requires/modules").and_then(Value::as_object);
    let holds = |module: &String| held.modules.iter().any(|m| m.name == *module);
    let module = requires.and_then(|m| m.keys().find(|k| !holds(k)));
    module.map(|m| missing(m))
}

/// The reason for a canvas module the view doesn't hold.
fn missing(module: &str) -> Reason {
    refused("views.module_missing", module)
}

/// The reason for a part of the frame the view doesn't draw.
fn absent(what: &str) -> Reason {
    refused("views.feature_absent", what)
}

fn refused(key: &'static str, at: &str) -> Reason {
    Reason {
        recorded: format!("{}: {at}", key.trim_start_matches("views.")),
        shown: crate::copy::fill(key, &[&at]),
    }
}

/// `doc`'s frame scaled to fit `room` px, as render-back fits a layer's picture to its panel.
fn fitted(doc: &Value, room: [u32; 2]) -> [u32; 2] {
    let side = |i: usize| doc["size"][i].as_f64().unwrap_or(1.0).max(1.0);
    let scale = (f64::from(room[0]) / side(0)).min(f64::from(room[1]) / side(1));
    [0, 1].map(|i| ((side(i) * scale).round() as u32).clamp(1, room[i]))
}

type Hand = (Arc<hand::Look>, u64);

fn hand_of(def: &Value, doc: &Value) -> Option<Hand> {
    let page = [0, 1].map(|i| doc["size"][i].as_f64().unwrap_or(0.0));
    let look = deep_canvas_marks::drawn::read_look(def, page).ok()??;
    Some((look, deep_canvas::document::seed(doc)))
}

fn drawing_at(hand: Option<&Hand>, (t, still): (i64, bool)) -> Option<(Boil, u32)> {
    let boil = hand.and_then(|(look, seed)| hand::boil_of(look, *seed))?;
    Some((boil, boil.drawing(t, still)))
}

fn boiling(hand: Option<&Hand>, (t, still): (i64, bool), until: i64) -> i64 {
    let boil = drawing_at(hand.filter(|_| !still), (t, still));
    let next = boil.and_then(|(boil, _)| boil.next(t));
    next.map_or(until, |next| next.min(until))
}

struct Held {
    doc: Value,
    program: Program,
    sized: deep_play::scene::SizedProgram,
    look: Dressed,
    dirt: Dirt,
    hand: Option<Hand>,
    shots: Shots,
    items: Option<Map<String, Value>>,
    parts: Vec<painter::Part>,
    read_assemblies: std::collections::BTreeSet<String>,
    session: Option<Look>,
    memo: std::cell::RefCell<deep_canvas_scene3d::contributed::Memo>,
}

const OVERLAYS_IN_CLEAN: &str = "overlays_in_the_clean_look";
const PAINT_ROLES_IN_CLEAN: &str = "paint_roles_in_the_clean_look";

impl Held {
    fn worn(&self, t: i64) -> (&Dressed, &Dirt) {
        let own = self.shots.as_ref().and_then(|shots| shots.at(t));
        own.map_or((&self.look, &self.dirt), |(look, dirt)| (look, dirt))
    }

    fn drawn_in<'a>(&self, look: &'a Dressed, _plant: &str) -> std::borrow::Cow<'a, Dressed> {
        #[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
        if crate::canvas_fixture::draws_clean(_plant) {
            if let Ok((clean, _)) = dressed(&self.doc, None, &|_| None) {
                return std::borrow::Cow::Owned(clean);
            }
        }
        std::borrow::Cow::Borrowed(look)
    }
}

fn load(doc: Value, session: Option<&Look>, read: Assets<'_>) -> Result<Held, Reason> {
    if let Some(why) = lacks(&doc, held()?) {
        return Err(why);
    }
    if let Some(issue) = deep_canvas_scene3d::inset::refusals(&doc).first() {
        return Err(format!("refused: {}", issue["path"].as_str().unwrap_or("items")).into());
    }
    let mut doc = hosted::arranged(doc)?;
    if let Some(map) = doc.as_object_mut() {
        deep_canvas_marks::data::geo::inlined(map, read)
            .map_err(|r| format!("{}: {}", r.code, r.path))?;
    }
    let program = Program::compile(
        doc.as_object()
            .ok_or("out_of_range: the revision's document")?,
    )
    .map_err(|r| format!("{}: {}", r.code, r.path))?;
    let (look, dirt) = dressed(&doc, session, read)?;
    let shots = of_shots(&doc, read)?;
    let session = session.cloned();
    let hand = hand_of(&look.json, &doc);
    let items = flat(&doc);
    let parts = painter::parts(&doc);
    let shown = items.iter().chain(parts.iter().map(|(_, part)| part));
    let read_assemblies = shown.flat_map(assemblies_read).collect();
    Ok(Held {
        doc,
        program,
        sized: Default::default(),
        look,
        dirt,
        hand,
        shots,
        items,
        parts,
        read_assemblies,
        session,
        memo: Default::default(),
    })
}

fn within_the_transport(program: &Program, t: i64, short_of_its_end: i64) -> i64 {
    let transport = program.motion.transport;
    match transport.span {
        Some(span) if span > 0 && !transport.ping_pong => {
            let end = transport.start + span;
            let at = |t: i64| program.position(t).0;
            match program.options.input.iter().any(|entry| at(entry.t) >= end) {
                true => t,
                false => t - (at(t) + short_of_its_end - end).max(0),
            }
        }
        _ => t,
    }
}

fn stands(program: &Program, (t, still): (i64, bool), short_of_its_end: i64) -> (i64, bool) {
    let rests = still && program.motion.transport.holds;
    let t = if rests { program.rests_at() } else { t };
    (within_the_transport(program, t, short_of_its_end), rests)
}

fn evaluated(
    held: &Held,
    (t, still): (i64, bool),
    px: [u16; 2],
    offsets: &Offsets,
    labels: &mut Labels,
    read: Assets<'_>,
    maps: &mut dyn maps::MapSource,
) -> Result<(Staged, Frame3, bool, State), Reason> {
    let fills = Fills {
        memo: Some(&held.memo),
        ..Fills::of(self::held()?, None)
    };
    let mut state = held.program.state();
    let validity = Validity::Full;
    #[cfg(feature = "canvas-fixture")]
    let validity = crate::canvas_fixture::validity(validity);
    held.program.evaluate(t, validity, &mut state);
    let posed = deep_canvas_motion::shots::posed_at(&held.doc, (t, still), &held.program, &state);
    #[cfg(feature = "canvas-fixture")]
    let posed = posed.filter(|_| !crate::canvas_fixture::draws_first_camera());
    let doc = posed.as_ref().unwrap_or(&held.doc);
    let (look, dirt) = held.worn(t);
    let look = held.drawn_in(look, PAINT_ROLES_IN_CLEAN);
    let mut frame = staged(doc, t, &look.json, &mut |doc, t| {
        let own = std::ptr::eq(doc, &held.doc).then(|| held.sized.of(doc, px));
        let (mut look, program) = (look.look.clone(), own.flatten());
        look.reduced_motion = still;
        let program = program.as_deref();
        deep_play::scene::evaluate_held(doc, t, look, px, &mut *labels, read, fills, program)
            .map_err(|r| Refusal::new(r.code, r.path, ""))
    })
    .map_err(|r| format!("{}: {}", r.code, r.path))?;
    frame.settings.dirt = dirt.clone().or(frame.settings.dirt.take());
    held.memo.borrow_mut().take_mapped();
    if *offsets != Offsets::default() {
        let shot = doc.as_object().filter(|_| posed.is_some());
        let own = shot
            .map(Program::compile)
            .transpose()
            .map_err(|r| format!("{}: {}", r.code, r.path))?;
        let program = own.as_ref().unwrap_or(&held.program);
        let size = px.map(u32::from);
        let turned = deep_canvas_scene3d::frames::turned_camera;
        frame.scene.camera = turned(doc, program, &frame.scene, t, size, offsets)
            .map_err(|r| format!("{}: {}", r.code, r.path))?;
    }
    frame.scene.texels = maps.texels(doc, &frame.scene)?;
    let over = frame3(doc, &frame.look, &Map::new(), &frame.scene, false, false).map_err(|r| {
        let reason = r["reason"].as_str().unwrap_or_default();
        match r["code"].as_str() {
            Some("fill_unresolved") => refused(
                "views.fill_unresolved",
                reason.split_once(": ").map_or(reason, |(at, _)| at),
            ),
            _ => refused("views.bad_look", &ASSET[1..]),
        }
    })?;
    deep_scene3d_render::readouts_as_labels(&mut frame.scene);
    Ok((frame, over, posed.is_some(), state))
}

fn lit(held: &Held, t: i64, scene: &mut Scene, read: Assets<'_>) -> Result<(), Reason> {
    deep_effects_render::lamps::shape(scene, &held.doc, t, read)
        .map_err(|r| format!("{}: {}", r.code, r.path).into())
}

pub fn undrawn(doc: Value, read: Assets<'_>) -> Option<Reason> {
    let held = match load(doc, None, read) {
        Ok(held) => held,
        Err(why) => return Some(why),
    };
    let side = |i: usize| held.doc["size"][i].as_f64().unwrap_or(1.0).max(1.0);
    let px = [side(0), side(1)].map(|s| s.min(f64::from(u16::MAX)) as u16);
    let mut stored = maps::Stored(read);
    let (none, mut labels) = (Offsets::default(), Labels::new());
    let drawn = evaluated(&held, (0, false), px, &none, &mut labels, read, &mut stored);
    let size = px.map(u32::from);
    drawn
        .err()
        .or_else(|| hosted::refused(&held, size, &labels, read))
}

mod dressed;
mod hosted;
mod maps;
mod page;
mod painter;
use deep_canvas_marks::look::Look;
use dressed::{dressed, of_shots, session_look, Dirt, Shots};
use painter::{assemblies_read, flat, Painter};

fn next(asks: &mpsc::Receiver<Ask>, hold: Duration, quiet: impl FnOnce()) -> Option<Ask> {
    match asks.recv_timeout(hold + QUIET) {
        Err(mpsc::RecvTimeoutError::Timeout) => {
            quiet();
            asks.recv().ok()
        }
        ask => ask.ok(),
    }
}

fn free_targets(shared: &Mutex<Shared>, view: &mut View) {
    view.free_unseen_slots();
    let mut shared = lock(shared);
    if let Some(renderer) = shared.renderer.as_mut() {
        renderer.free_targets(view.device());
    }
    shared.post.iter_mut().for_each(|post| post.rest());
}

/// The render thread: the view, its renderer and each frame's evaluation, off the UI thread, until the panel lets
/// the view go.
fn render(
    evidence: PathBuf,
    gpu: Option<Arc<Gpu>>,
    asks: mpsc::Receiver<Ask>,
    told: Arc<Mutex<Told>>,
) {
    let mut views = hosted::Views::new(gpu.clone(), evidence.clone());
    let (mut view, shared, fx, over) = match open(gpu) {
        Ok(opened) => opened,
        Err(why) => {
            lock(&told).reason = Some(why.into());
            return;
        }
    };
    let ui = view.ui();
    crate::gpu_view::watch(&ui);
    lock(&told).ui = Some(ui.clone());
    let read = |sha: &str| std::fs::read(evidence.join(sha.get(..2)?).join(sha.get(2..)?)).ok();
    let mut scene: Result<Held, Reason> = Err(String::new().into());
    let mut labels = Labels::new();
    let mut painter = Painter::default();
    let mut drawn_in: Option<Look> = None;
    let mut maps = maps::Worker::new(evidence.clone());
    let mut frame = 0;
    #[cfg(feature = "canvas-fixture")]
    let mut slots: Vec<(u64, usize, [u32; 2])> = Vec::new();
    let (mut hold, mut rate) = (Duration::ZERO, 1.0);
    while let Some(ask) = next(&asks, hold, || {
        free_targets(&shared, &mut view);
        views.free_targets();
    }) {
        let (t, room, offsets, still) = match ask {
            Ask::Scene(Played {
                form: sha, look, ..
            }) => {
                let doc = read(&sha).and_then(|b| serde_json::from_slice(&b).ok());
                let session = (look.as_deref())
                    .and_then(|sha| serde_json::from_slice::<Value>(&read(sha)?).ok())
                    .and_then(|def| session_look(&def));
                if session != drawn_in {
                    painter = Painter::default();
                    drawn_in = session.clone();
                }
                scene = match (doc, &session, look) {
                    (None, ..) => Err(refused("views.asset_missing", "the revision's document")),
                    (Some(_), None, Some(_)) => {
                        Err(refused("views.asset_missing", "the session's look"))
                    }
                    (Some(doc), ..) => load(doc, session.as_ref(), &read),
                };
                if let Ok(held) = &scene {
                    views.hold(held);
                }
                labels = Labels::new();
                lock(&told).reason = scene.as_ref().err().cloned();
                continue;
            }
            Ask::Rate(asked) => {
                rate = asked;
                continue;
            }
            Ask::Frame {
                t,
                room,
                offsets,
                still,
            } => (t, room, offsets, still),
            #[cfg(feature = "canvas-fixture")]
            Ask::Read(frame, to) => {
                let slot = slots.iter().find(|(f, ..)| *f == frame);
                let _ = to.send(slot.and_then(|(_, slot, size)| Some((view.read(*slot)?, *size))));
                continue;
            }
        };
        frame += 1;
        let started = Instant::now();
        // The frame at `t`: evaluated as render-back evaluates it, drawn into a free slot and waited for here, never
        // on the UI thread. With no free slot the frame is skipped.
        let drawn = scene.as_ref().map_err(Reason::clone).and_then(|held| {
            let (t, rests) = stands(&held.program, (t, still), 1);
            let size = fitted(&held.doc, room);
            view.resize(size);
            let px = size.map(|side| u16::try_from(side).unwrap_or(u16::MAX));
            let (mut frame_at, drawn, posed, state) = evaluated(
                held,
                (t, still),
                px,
                &offsets,
                &mut labels,
                &read,
                &mut maps,
            )?;
            let placed = hosted::placed(held, size)?;
            let at = ((t, still), size);
            #[cfg(feature = "canvas-fixture")]
            let at = (
                (
                    at.0 .0 * i64::from(!crate::canvas_fixture::draws_items_at_zero()),
                    still,
                ),
                size,
            );
            let items = painter.paint(held, &mut frame_at.scene, &state, at, &placed, &evidence)?;
            lit(held, t, &mut frame_at.scene, &read)?;
            let moves = posed || frame_at.moves();
            lock(&fx).stage(&frame_at);
            *lock(&over) = drawn;
            if let Some(renderer) = lock(&shared).renderer.as_mut() {
                renderer.core.want = frame_at.want;
            }
            let next = (Arc::new(frame_at.scene), frame_at.look);
            lock(&shared).next = Some(next.clone());
            let drawn = view.render(frame)?;
            #[cfg(feature = "canvas-fixture")]
            if let Some(d) = &drawn {
                let mut told = lock(&told);
                let pose = crate::canvas_fixture::pose(&next.0.camera);
                told.times.push((d.frame, t, pose));
                let kept = told.times.len().saturating_sub(8);
                told.times.drain(..kept);
            }
            if let Some(d) = &drawn {
                view.wait_done(d.slot);
                #[cfg(feature = "canvas-fixture")]
                {
                    lock(&told).finished.push((d.frame, Instant::now()));
                    slots.retain(|(_, slot, _)| *slot != d.slot);
                    slots.push((d.frame, d.slot, d.size));
                    // The planted view reads every frame it draws back, as `draw_offscreen` does.
                    if crate::canvas_fixture::reads_back() {
                        if let Some(renderer) = lock(&shared).renderer.as_mut() {
                            let (scene, look) = &next;
                            deep_scene3d_render::draw_offscreen(
                                view.device(),
                                renderer,
                                scene,
                                look,
                                None,
                            );
                        }
                    }
                }
            }
            let laid = views.draw(&placed, (t, still), frame, &labels, &read)?;
            // A frame whose effects move with t is due again as soon as it shows.
            let until = if moves {
                Some(t + 1)
            } else {
                state.valid_until
            };
            let plays = |v: &i64| within_the_transport(&held.program, *v, 1) == *v;
            let until = until.filter(|v| !rests && plays(v));
            let until = until.map(|until| boiling(held.hand.as_ref(), (t, still), until));
            let seen = next.0.camera.clone();
            let drawn = drawn.map(|d| (d.frame, d.size, t, seen));
            Ok((drawn, until, (items, laid)))
        });
        let mut told = lock(&told);
        told.answered += 1;
        told.took = started.elapsed();
        match drawn {
            Ok((drawn, valid_until, (items, laid))) => {
                if let Some((frame, size, drawn_t, seen)) = drawn {
                    (told.drawn, told.size, told.camera) = (frame, size, Some(seen));
                    (told.t, told.asked_t) = (Some(drawn_t), Some(t));
                    (told.items, told.views) = (items, laid);
                }
                told.valid_until = valid_until;
            }
            Err(why) => (told.reason, told.valid_until) = (Some(why), None),
        }
        hold = wall_time(told.valid_until.unwrap_or(t) - t, rate);
    }
    views.close();
    crate::gpu_view::unwatch(&ui);
}

#[cfg(test)]
mod clock_tests;
#[cfg(test)]
mod tests;
