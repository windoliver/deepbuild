//! Issue #2494: a 3D writer layer in the app's canvas panel, drawn through a GPU-layer view (the owner's decision on
//! the issue). The panel hands the view a revision's canonical document by its hash in the evidence store, so the
//! view draws only what the canvas core checked. A render thread evaluates it through `deep-play`, as render-back
//! does, and scene3d's render module draws it into the view's slots on the app's one device, zero copy; the UI thread
//! only latches the newest slot, paints it in place ([`crate::gpu_view`]) and asks for the next frame. A frame is
//! asked for when the last one's `valid_until` has passed on the display's clock (Transport), so a still document
//! draws once. A revision the view can't evaluate or draw gives its reason, which the panel shows in the layer's place.

use std::cell::Cell;
use std::hash::{Hash, Hasher};
use std::path::PathBuf;
use std::rc::Rc;
use std::sync::{mpsc, Arc, Mutex, MutexGuard, OnceLock};
use std::time::{Duration, Instant};

use deep_canvas::camera::{Offsets, NO_TURN};
use deep_canvas::registry::{BuildSet, Registry, Sealed};
use deep_canvas_effects::particles::spec::Refusal;
use deep_canvas_marks::scene::Record;
use deep_canvas_motion::eval::Validity;
use deep_canvas_motion::program::{Program, State};
use deep_canvas_scene3d::contributed::Fills;
use deep_canvas_scene3d::dress::Dressed;
use deep_canvas_scene3d::light::Texels;
use deep_canvas_scene3d::scene::{Assets, Labels, Scene};
use deep_effects_render::drawn::{frame3, Frame3, Post3};
use deep_effects_render::frame::{Effects, Shared as Post};
use deep_effects_render::scene::{staged, Staged};
use deep_gpu::device::Gpu;
use deep_gpu::encode::Pool;
use deep_gpu::surface::Path;
use deep_gpu::view::{Config, Ui, View};
use deep_scene3d_render::{Module3, Shared};
use deep_shell::ui::{
    px, size, App, AsyncWindowContext, Bounds, Pixels, RenderImage, Task, Window,
};
use serde_json::{json, Map, Value};

/// Flicks a second (canvas primitives: Time and the flick).
const FLICKS: u128 = 705_600_000;

/// The handoff every view takes (GPU surface: `path`).
pub(crate) const PATH: Path = Path::ZeroCopy;

const ASSET: &str = "/look/asset";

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

fn held() -> Result<&'static Sealed, Reason> {
    // fixed: the sealed module registry, built on first use
    static HELD: OnceLock<Result<Sealed, String>> = OnceLock::new();
    let sealed = HELD.get_or_init(|| {
        let modules = [
            deep_canvas_marks::modules::text(),
            deep_canvas_marks::modules::look(),
            deep_canvas_marks::modules::marks2d(),
            deep_canvas_marks::modules::data(),
            deep_canvas_vector::module::module(),
            deep_canvas_motion::module::module(),
            deep_canvas_input::module::module(),
            deep_canvas_scene3d::module::module(),
            deep_canvas_effects::module::module(),
            deep_canvas_scene3d::building::module(),
        ];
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
    Scene(String, Option<String>),
    Frame {
        t: i64,
        room: [u32; 2],
        offsets: Offsets,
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
    took: Duration,
    /// Why the view draws nothing.
    reason: Option<Reason>,
    items: Option<Arc<RenderImage>>,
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
    clock: (Instant, i64),
    session: Session,
    /// Frames asked for, the room the last was asked for in px, and whether the view holds a revision no frame
    /// was asked for yet.
    asked: Rc<Cell<u64>>,
    room: [u32; 2],
    fresh: bool,
    pub(crate) caught_up: bool,
    items: Vec<Arc<RenderImage>>,
    wake_at: Option<(i64, Task<()>)>,
    /// #2494's fixture: the frame the last paint latched.
    #[cfg(feature = "canvas-fixture")]
    pub(crate) latched: Option<u64>,
    #[cfg(feature = "canvas-fixture")]
    pub(crate) latched_at: i64,
}

impl SceneView {
    /// A view whose documents and assets are read from `evidence`; its render thread ends with it.
    pub fn new(evidence: PathBuf) -> SceneView {
        SceneView::on(evidence, None)
    }

    fn on(evidence: PathBuf, gpu: Option<Arc<Gpu>>) -> SceneView {
        let (asks, asked) = mpsc::channel();
        let told = Arc::new(Mutex::new(Told::default()));
        let theirs = told.clone();
        SceneView {
            asks,
            told,
            render: std::thread::spawn(move || render(evidence, gpu, asked, theirs)),
            clock: (Instant::now(), 0),
            session: Session::default(),
            asked: Rc::default(),
            room: [0, 0],
            fresh: false,
            caught_up: true,
            items: Vec::new(),
            wake_at: None,
            #[cfg(feature = "canvas-fixture")]
            latched: None,
            #[cfg(feature = "canvas-fixture")]
            latched_at: 0,
        }
    }

    /// Takes a revision: its canonical document, by its hash.
    pub fn show(&mut self, scene: &str, look: Option<&str>) {
        let _ = self
            .asks
            .send(Ask::Scene(scene.to_owned(), look.map(str::to_owned)));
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
        let playing = self.session.playhead.is_none();
        if let (Some(at), None) = (self.session.playhead, session.playhead) {
            self.clock = (Instant::now(), at);
        } else if playing && session.rate != self.session.rate {
            self.clock = (Instant::now(), self.now());
        }
        self.session = session;
        (self.fresh, self.caught_up) = (true, false);
        if self.room != [0, 0] && self.asked.get() == lock(&self.told).answered {
            self.ask(self.now(), self.room);
        }
    }

    fn ask(&mut self, t: i64, room: [u32; 2]) {
        (self.fresh, self.room) = (false, room);
        self.asked.set(self.asked.get() + 1);
        let offsets = self.session.offsets;
        let _ = self.asks.send(Ask::Frame { t, room, offsets });
    }

    pub fn now(&self) -> i64 {
        let (since, from) = self.clock;
        let elapsed = (since.elapsed().as_nanos() * FLICKS / 1_000_000_000) as f64;
        let played = from + (elapsed * self.rate()) as i64;
        self.session.playhead.unwrap_or(played)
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

    pub fn draws_items(&self) -> bool {
        let told = lock(&self.told);
        told.items.is_some() && told.reason.is_none()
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
        let shown = (told.ui.as_ref()).and_then(|ui| crate::gpu_view::paint(ui, fitted, window));
        let scale = window.scale_factor();
        let laid = told.views.iter().filter(|_| told.reason.is_none());
        let laid = laid.map(|l| (l, hosted::bounds(fitted, l.rect, scale)));
        let mut painted: Vec<Arc<RenderImage>> = Vec::new();
        if let Some(items) = told.items.as_ref().filter(|_| told.reason.is_none()) {
            let _ = window.paint_image(fitted, fitted, Default::default(), items.clone(), 0, false);
            painted.push(items.clone());
        }
        for (view, at) in laid {
            crate::gpu_view::paint(&view.ui, at, window);
            if let Some(items) = &view.items {
                let _ = window.paint_image(at, at, Default::default(), items.clone(), 0, false);
                painted.push(items.clone());
            }
        }
        let gone = std::mem::replace(&mut self.items, painted);
        for gone in gone
            .into_iter()
            .filter(|g| self.items.iter().all(|i| i.id != g.id))
        {
            let _ = window.drop_image(gone);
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
            false => told.t != Some(t),
        };
        let due = self.fresh || room != self.room || stale;
        self.caught_up |= !due && !under_way && shown == Some(told.drawn);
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
        let flicks = ((until - t).max(0) as f64 / self.rate()).ceil() as u128;
        let wake = Duration::from_nanos((flicks * 1_000_000_000).div_ceil(FLICKS) as u64);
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
        let (asks, asked, room, offsets) = (
            self.asks.clone(),
            self.asked.clone(),
            self.room,
            self.session.offsets,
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
    Reason {
        recorded: crate::copy::english("views.module_missing", &[&module]),
        shown: crate::copy::fill("views.module_missing", &[&module]),
    }
}

/// The reason for a part of the frame the view doesn't draw.
fn absent(what: &str) -> Reason {
    refused("views.feature_absent", what)
}

fn refused(key: &'static str, at: &str) -> Reason {
    Reason {
        recorded: crate::copy::english(key, &[&at]),
        shown: crate::copy::fill(key, &[&at]),
    }
}

/// `doc`'s frame scaled to fit `room` px, as render-back fits a layer's picture to its panel.
fn fitted(doc: &Value, room: [u32; 2]) -> [u32; 2] {
    let side = |i: usize| doc["size"][i].as_f64().unwrap_or(1.0).max(1.0);
    let scale = (f64::from(room[0]) / side(0)).min(f64::from(room[1]) / side(1));
    [0, 1].map(|i| ((side(i) * scale).round() as u32).clamp(1, room[i]))
}

struct Held {
    doc: Value,
    program: Program,
    look: Dressed,
    dirt: Dirt,
    items: Option<Map<String, Value>>,
    parts: Vec<painter::Part>,
    read_assemblies: std::collections::BTreeSet<String>,
    session: Option<Look>,
    memo: std::cell::RefCell<deep_canvas_scene3d::contributed::Memo>,
}

const OVERLAYS_IN_CLEAN: &str = "overlays_in_the_clean_look";
const PAINT_ROLES_IN_CLEAN: &str = "paint_roles_in_the_clean_look";

impl Held {
    fn drawn_in(&self, _plant: &str) -> std::borrow::Cow<'_, Dressed> {
        #[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
        if crate::canvas_fixture::draws_clean(_plant) {
            if let Ok((clean, _)) = dressed(&self.doc, None, &|_| None) {
                return std::borrow::Cow::Owned(clean);
            }
        }
        std::borrow::Cow::Borrowed(&self.look)
    }
}

fn load(doc: Value, session: Option<&Look>, read: Assets<'_>) -> Result<Held, Reason> {
    if let Some(why) = lacks(&doc, held()?) {
        return Err(why);
    }
    if let Some(issue) = deep_canvas_scene3d::inset::refusals(&doc).first() {
        return Err(format!("refused: {}", issue["path"].as_str().unwrap_or("items")).into());
    }
    let doc = hosted::arranged(doc)?;
    let program = Program::compile(
        doc.as_object()
            .ok_or("out_of_range: the revision's document")?,
    )
    .map_err(|r| format!("{}: {}", r.code, r.path))?;
    let (look, dirt) = dressed(&doc, session, read)?;
    let session = session.cloned();
    let items = flat(&doc);
    let parts = painter::parts(&doc);
    let shown = items.iter().chain(parts.iter().map(|(_, part)| part));
    let read_assemblies = shown.flat_map(assemblies_read).collect();
    Ok(Held {
        doc,
        program,
        look,
        dirt,
        items,
        parts,
        read_assemblies,
        session,
        memo: Default::default(),
    })
}

fn evaluated(
    held: &Held,
    t: i64,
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
    held.program.evaluate(t, Validity::Full, &mut state);
    let posed = deep_canvas_motion::shots::posed_at(&held.doc, t, &held.program, &state);
    #[cfg(feature = "canvas-fixture")]
    let posed = posed.filter(|_| !crate::canvas_fixture::draws_first_camera());
    let doc = posed.as_ref().unwrap_or(&held.doc);
    let look = held.drawn_in(PAINT_ROLES_IN_CLEAN);
    let mut frame = staged(doc, t, &look.json, &mut |doc, t| {
        deep_play::scene::evaluate_in(doc, t, look.look.clone(), px, &mut *labels, read, fills)
            .map_err(|r| Refusal::new(r.code, r.path, ""))
    })
    .map_err(|r| format!("{}: {}", r.code, r.path))?;
    frame.settings.dirt = held.dirt.clone().or(frame.settings.dirt.take());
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

pub fn undrawn(doc: Value, read: Assets<'_>) -> Option<Reason> {
    let held = match load(doc, None, read) {
        Ok(held) => held,
        Err(why) => return Some(why),
    };
    let side = |i: usize| held.doc["size"][i].as_f64().unwrap_or(1.0).max(1.0);
    let px = [side(0), side(1)].map(|s| s.min(f64::from(u16::MAX)) as u16);
    let mut stored = maps::Stored(read);
    let none = Offsets::default();
    let drawn = evaluated(&held, 0, px, &none, &mut Labels::new(), read, &mut stored);
    let size = px.map(u32::from);
    drawn.err().or_else(|| hosted::refused(&held, size, read))
}

mod dressed;
mod hosted;
mod maps;
mod painter;
use deep_canvas_marks::look::Look;
use dressed::{dressed, session_look, Dirt};
use painter::{assemblies_read, flat, Painter};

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
    for ask in asks {
        let (t, room, offsets) = match ask {
            Ask::Scene(sha, look) => {
                let doc = read(&sha).and_then(|b| serde_json::from_slice(&b).ok());
                let session = (look.as_deref())
                    .and_then(|sha| serde_json::from_slice::<Value>(&read(sha)?).ok())
                    .and_then(|def| session_look(&def));
                if session != drawn_in {
                    painter = Painter::default();
                    drawn_in = session.clone();
                }
                scene = match (doc, &session, look) {
                    (None, ..) => Err(Reason::from("asset_missing: the revision's document")),
                    (Some(_), None, Some(_)) => {
                        Err(Reason::from("asset_missing: the session's look"))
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
            Ask::Frame { t, room, offsets } => (t, room, offsets),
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
            let size = fitted(&held.doc, room);
            view.resize(size);
            let px = size.map(|side| u16::try_from(side).unwrap_or(u16::MAX));
            let (mut frame_at, drawn, posed, state) =
                evaluated(held, t, px, &offsets, &mut labels, &read, &mut maps)?;
            let placed = hosted::placed(held, size)?;
            let at = (t, size);
            #[cfg(feature = "canvas-fixture")]
            let at = (
                at.0 * i64::from(!crate::canvas_fixture::draws_items_at_zero()),
                size,
            );
            let items = painter.paint(held, &mut frame_at.scene, &state, at, &placed, &evidence)?;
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
            let laid = views.draw(&placed, t, frame, &read)?;
            // A frame whose effects move with t is due again as soon as it shows.
            let until = if moves { Some(t) } else { state.valid_until };
            Ok((drawn.map(|d| (d.frame, d.size)), until, (items, laid)))
        });
        let mut told = lock(&told);
        told.answered += 1;
        told.took = started.elapsed();
        match drawn {
            Ok((drawn, valid_until, (items, laid))) => {
                if let Some((frame, size)) = drawn {
                    (told.drawn, told.size, told.t) = (frame, size, Some(t));
                    (told.items, told.views) = (items, laid);
                }
                told.valid_until = valid_until;
            }
            Err(why) => (told.reason, told.valid_until) = (Some(why), None),
        }
    }
    views.close();
    crate::gpu_view::unwatch(&ui);
}

#[cfg(test)]
mod tests {
    use super::{fitted, held, lacks};
    use deep_gpu::counted::Reading;
    use deep_gpu::device::{Backend, Gpu};
    use deep_shell::ui::{bounds, point, px, rgb, size, Hsla, Offscreen, Paint, Primitive};
    use deep_shell::Band;
    use serde_json::{json, Value};
    use std::sync::Arc;

    /// A scene the view holds every module for, with `more` written over its fields.
    fn scene(more: Value) -> Value {
        let mut doc = json!({"requires": {"modules": {"scene3d": "^1", "motion": "^1"}},
                             "items": {"box": {"kind": "mark.box@1"}}});
        for (field, value) in more.as_object().into_iter().flatten() {
            doc[field] = value.clone();
        }
        doc
    }

    #[test]
    fn a_document_naming_no_look_draws_in_the_session_look_it_is_handed() {
        let chalk = deep_canvas_marks::look::shipped("chalk").expect("the chalk look ships");
        let session = super::session_look(&chalk).expect("the chalk look resolves");
        let item = |id: &str, kind: &str, params: Value| json!({"id": id, "name": id, "kind": kind, "layer": "main", "order": "a0", "params": params});
        let doc = json!({"size": [320, 240], "camera": "cam",
        "requires": {"modules": {"scene3d": "^1"}},
        "items": {
            "cam": item("cam", "camera@1", json!({"position": [0, 2, 9], "target": [0, 0, 0], "fov": 40})),
            "above": item("above", "camera@1", json!({"position": [0.01, 12, 0], "target": [0, 0, 0], "fov": 40})),
            "box": item("box", "mark.box@1", json!({"size": [1, 1, 1], "paint": {"fill": {"role": "accent"}}})),
            "from-above": item("from-above", "overlay.view@1",
                json!({"camera": "above", "size": [0.4, 0.4], "border": "ink"})),
        }});
        let drawn = |session| {
            let held = super::load(doc.clone(), session, &|_| None)
                .unwrap_or_else(|why| panic!("{why:?}"));
            let placed =
                super::hosted::placed(&held, [320, 240]).expect("the view overlay is placed");
            (
                held.look.look.roles.clone(),
                held.look.ty.clone(),
                placed[0].border,
            )
        };
        let (roles, ty, border) = drawn(Some(&session));
        assert_eq!(
            roles, session.light,
            "the frame's roles are the session look's"
        );
        assert_eq!(
            ty, session.light_type,
            "the frame's type is the session look's"
        );
        assert_eq!(
            Some(&border),
            session.light.get("ink"),
            "the view's border is the session look's ink"
        );
        assert_ne!(
            drawn(None).0,
            roles,
            "with no session look the frame keeps the clean look's roles"
        );
    }

    #[test]
    fn a_frame_fits_its_room_at_the_documents_own_shape() {
        assert_eq!(fitted(&json!({"size": [480, 360]}), [960, 720]), [960, 720]);
        assert_eq!(fitted(&json!({"size": [960, 540]}), [800, 600]), [800, 450]);
        assert_eq!(fitted(&json!({"size": [300, 600]}), [800, 600]), [300, 600]);
    }

    #[test]
    fn a_document_the_view_cannot_draw_whole_gives_its_reason() {
        let held = held().expect("the view's modules seal");
        let said = |more: Value| lacks(&scene(more), held).map(|why| why.recorded);
        let drawn = [
            json!({}),
            json!({"requires": {"modules": {"scene3d": "^1", "effects": "^1"}}}),
            json!({"requires": {"modules": {"scene3d": "^1", "building": "^1"}}}),
            json!({"requires": {"modules": {"scene3d": "^1", "input": "^1", "data": "^1"}}}),
            json!({"requires": {"modules": {"scene3d": "^1", "vector": "^1"}}}),
            json!({"items": {"title": {"kind": "text@1"}}}),
            json!({"look": {"asset": "look@1"}}),
            json!({"shots": {}}),
            json!({"items": {"set": {"kind": "arrange@1"}}}),
            json!({"items": {"inset": {"kind": "overlay.view@1"}}}),
            json!({"items": {"tag": {"kind": "overlay.frame@1"}}}),
        ];
        for more in drawn {
            assert_eq!(said(more.clone()), None, "{more}");
        }
        let physics = json!({"requires": {"modules": {"scene3d": "^1", "physics": "^1"}}});
        assert_eq!(said(physics).as_deref(), Some("module_missing: physics"));
    }

    /// #1719: the panel's frame draws through the post stage render-back's does: a sun's shadow over
    /// solids with no material, and particles. Each fixture draws the same twice, and without the
    /// part it names draws otherwise.
    #[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
    #[test]
    fn a_frame_draws_through_the_post_stage() {
        let dir = std::env::temp_dir().join(format!("deep-1719-panel-{}", std::process::id()));
        let drawn = |shadow: bool, count: u32| {
            let item = |id: &str, kind: &str, params: Value| json!({"id": id, "kind": kind, "layer": "main", "name": id, "order": "a0", "params": params});
            let mut items = json!({
                "cam": item("cam", "camera@1", json!({"position": [4, 6, 8], "target": [0, 0, 0], "fov": 40})),
                "sun": item("sun", "light.sun@1", json!({"illuminance": 3, "shadow": shadow})),
                "box": item("box", "mark.box@1", json!({"size": [1, 2, 1]})),
                "slab": item("slab", "mark.box@1", json!({"size": [6, 0.2, 6]})),
            });
            items["sun"]["at"] = json!({"rot": [-40, 30, 0]});
            items["slab"]["at"] = json!({"pos": [0, -1.1, 0]});
            if count > 0 {
                let emit = json!({"count": count, "emit": {"rate": 1000}, "life": [1, 2]});
                items["sparks"] = item("sparks", "particles@1", emit);
            }
            let doc = json!({"size": [160, 120], "camera": "cam", "seed": 7, "items": items,
                "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
                "requires": {"modules": {"scene3d": "^1", "effects": "^1"}}});
            let sha = "a".repeat(64);
            let kept = dir.join(&sha[..2]);
            std::fs::create_dir_all(&kept).expect("a folder");
            std::fs::write(kept.join(&sha[2..]), doc.to_string()).expect("the document is kept");
            let mut view = super::SceneView::new(dir.clone());
            view.show(&sha, None);
            let frame = super::Ask::Frame {
                t: 705_600_000,
                room: [160, 120],
                offsets: Default::default(),
            };
            view.asks.send(frame).expect("the render thread runs");
            let bytes = view.read(1).map(|(bytes, _)| bytes);
            bytes.unwrap_or_else(|| panic!("no frame: {:?}", view.reason()))
        };
        let plain = drawn(false, 0);
        assert_eq!(plain, drawn(false, 0), "a still frame draws the same twice");
        assert_ne!(plain, drawn(true, 0), "the sun's shadow draws nothing");
        assert_ne!(plain, drawn(false, 400), "the particles draw nothing");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
    fn lesson(dir: &std::path::Path, more: Value) -> super::SceneView {
        let item = |id: &str, kind: &str, params: Value| json!({"id": id, "kind": kind, "layer": "main", "name": id, "order": "a0", "params": params});
        let mut doc = json!({"size": [160, 120], "camera": "cam", "seed": 7,
            "items": {
                "cam": item("cam", "camera@1", json!({"position": [0, 1, 6], "target": [0, 0, 0], "fov": 40})),
                "sun": item("sun", "light.sun@1", json!({"illuminance": 3})),
                "card": item("card", "mark.box@1", json!({"size": [2, 1.4, 0.2], "paint": {"fill": {"role": "accent"}}})),
            },
            "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
            "requires": {"modules": {"scene3d": "^1", "motion": "^1"}}});
        for (field, value) in more.as_object().into_iter().flatten() {
            match field.as_str() {
                "items" => {
                    for (id, it) in value.as_object().into_iter().flatten() {
                        doc["items"][id] = it.clone();
                    }
                }
                _ => doc[field] = value.clone(),
            }
        }
        let sha = "b".repeat(64);
        let kept = dir.join(&sha[..2]);
        std::fs::create_dir_all(&kept).expect("a folder");
        std::fs::write(kept.join(&sha[2..]), doc.to_string()).expect("the document is kept");
        let mut view = super::SceneView::new(dir.to_path_buf());
        view.show(&sha, None);
        view
    }

    #[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
    fn ask(view: &super::SceneView, t: i64) {
        let frame = super::Ask::Frame {
            t,
            room: [160, 120],
            offsets: Default::default(),
        };
        view.asks.send(frame).expect("the render thread runs");
    }

    #[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
    fn items_after(view: &super::SceneView, answered: u64) -> Option<Vec<u8>> {
        let until = std::time::Instant::now() + std::time::Duration::from_secs(60);
        while super::lock(&view.told).answered < answered && std::time::Instant::now() < until {
            std::thread::sleep(std::time::Duration::from_millis(10));
        }
        let told = super::lock(&view.told);
        (told.items.as_ref()).and_then(|i| i.as_bytes(0).map(<[u8]>::to_vec))
    }

    #[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
    #[test]
    fn a_session_look_the_store_lacks_is_the_views_reason_and_no_clean_frame() {
        let dir = std::env::temp_dir().join(format!("deep-app-5868-gone-{}", std::process::id()));
        let mut view = lesson(&dir, json!({}));
        view.show(&"b".repeat(64), Some(&"d".repeat(64)));
        ask(&view, 0);
        let _ = items_after(&view, 1);
        let reason = view.reason().map(|r| r.recorded);
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(reason.as_deref(), Some("asset_missing: the session's look"));
    }

    #[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
    #[test]
    fn the_same_scene_shown_again_in_a_new_session_look_draws_its_2d_items_in_that_look() {
        let dir = std::env::temp_dir().join(format!("deep-app-5868-{}", std::process::id()));
        let title = json!({"items": {"title": {"id": "title", "kind": "text@1", "layer": "main", "name": "title",
            "order": "a1", "params": {"text": "Energy", "at": [10, 10], "size": 28, "font": "body",
                "paint": {"fill": {"role": "ink"}}}}}});
        let mut view = lesson(&dir, title);
        ask(&view, 0);
        let clean =
            items_after(&view, 1).unwrap_or_else(|| panic!("no 2D items: {:?}", view.reason()));
        let chalk = deep_canvas_marks::look::shipped("chalk").expect("the chalk look ships");
        let look = "c".repeat(64);
        let kept = dir.join(&look[..2]);
        std::fs::create_dir_all(&kept).expect("a folder");
        std::fs::write(kept.join(&look[2..]), chalk.to_string()).expect("the look is kept");
        let scene = "b".repeat(64);
        view.show(&scene, Some(&look));
        ask(&view, 0);
        let again =
            items_after(&view, 2).unwrap_or_else(|| panic!("no 2D items: {:?}", view.reason()));
        let mut fresh = super::SceneView::new(dir.clone());
        fresh.show(&scene, Some(&look));
        ask(&fresh, 0);
        let first =
            items_after(&fresh, 1).unwrap_or_else(|| panic!("no 2D items: {:?}", fresh.reason()));
        let _ = std::fs::remove_dir_all(&dir);
        assert_ne!(
            again, clean,
            "the 2D items keep the picture drawn in the clean look"
        );
        assert_eq!(
            again, first,
            "the view draws what a new view in the session look draws"
        );
    }

    #[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
    #[test]
    fn an_inset_on_a_box_face_draws_its_picture_into_the_frame() {
        let dir = std::env::temp_dir().join(format!("deep-app-inset-{}", std::process::id()));
        let drawn = |more: Value| {
            let view = lesson(&dir, more);
            ask(&view, 0);
            let bytes = view.read(1).map(|(bytes, _)| bytes);
            bytes.unwrap_or_else(|| panic!("no frame: {:?}", view.reason()))
        };
        let inset = |role: &str| {
            json!({"items": {"label": {"id": "label", "kind": "inset@1", "layer": "main", "name": "Label", "order": "a1",
            "params": {"face": "card#front", "size": [1.6, 1.0],
                "content": {"ground": {"kind": "rect@1", "order": "a0",
                    "params": {"box": [0, 0, 400, 400], "paint": {"fill": {"role": role}}}}}}}}})
        };
        let plain = drawn(json!({}));
        let inked = drawn(inset("ink"));
        assert!(plain != inked, "the inset draws nothing");
        assert!(
            inked != drawn(inset("ground")),
            "the inset's picture draws nothing"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
    #[test]
    fn a_3d_layers_2d_items_draw_at_the_views_t() {
        let dir = std::env::temp_dir().join(format!("deep-app-items-{}", std::process::id()));
        let view = lesson(
            &dir,
            json!({"items": {"title": {"id": "title", "kind": "text@1", "layer": "main", "name": "Title", "order": "a1",
                    "params": {"text": "Energy", "at": [10, 40], "size": 32, "font": "body", "paint": {"fill": {"role": "ink"}}}}},
                "drivers": {"fade": {"target": "items/title/adjust/opacity", "expr": "t / 2", "vars": {"t": "time"}}}}),
        );
        ask(&view, 0);
        let start = items_after(&view, 1)
            .unwrap_or_else(|| panic!("no 2D items picture at 0 s: {:?}", view.reason()));
        ask(&view, 2 * 705_600_000);
        let end = items_after(&view, 2)
            .unwrap_or_else(|| panic!("no 2D items picture at 2 s: {:?}", view.reason()));
        assert!(
            start.chunks(4).all(|p| p[3] == 0),
            "the title shows at 0 s, at opacity 0"
        );
        assert!(
            end.chunks(4).any(|p| p[3] > 0),
            "the title doesn't show at 2 s"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn the_2d_items_picture_is_drawn_again_only_when_what_it_shows_changes() {
        let mut items = json!({"cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "cam", "order": "a0",
            "params": {"position": [0, 1, 6], "target": [0, 0, 0], "fov": 40}}});
        for i in 0..40 {
            let id = format!("label_{i}");
            let at = [20 + (i % 5) * 250, 20 + (i / 5) * 95];
            items[&id] = json!({"id": id, "kind": "text@1", "layer": "main", "name": id, "order": "a1",
                "params": {"text": format!("Energy store {i}"), "at": at, "size": 28, "font": "body",
                    "paint": {"fill": {"role": "ink"}}}});
        }
        let doc = json!({"size": [1280, 800], "camera": "cam", "items": items,
            "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
            "requires": {"modules": {"scene3d": "^1", "motion": "^1"}},
            "drivers": {"fade": {"target": "items/label_0/adjust/opacity", "expr": "min(1, t)", "vars": {"t": "time"}}}});
        let held = super::load(doc, None, &|_| None).unwrap_or_else(|why| panic!("{why:?}"));
        let evidence = std::env::temp_dir();
        let mut painter = super::Painter::default();
        let mut draw = |t: i64| {
            let start = std::time::Instant::now();
            let image = painter
                .items(&held, t, [1280, 800], &evidence)
                .expect("the items draw");
            (image.expect("a picture of the 2D items"), start.elapsed())
        };
        let second = 705_600_000;
        let (start, first_ms) = draw(0);
        let (moved, moved_ms) = draw(second / 2);
        let (held_still, still_ms) = draw(2 * second);
        let (again, again_ms) = draw(3 * second);
        eprintln!("2D items at 1280x800, 40 texts: first {first_ms:?}, changed {moved_ms:?}, changed {still_ms:?}, unchanged {again_ms:?}");
        assert!(
            !Arc::ptr_eq(&start, &moved),
            "a changed fade isn't drawn again"
        );
        assert!(
            Arc::ptr_eq(&held_still, &again),
            "an unchanged frame is drawn again"
        );
    }

    #[test]
    fn changing_a_joules_label_reuses_the_paragraphs_pixels() {
        let mut doc = turning_leaf("{data/joules} J");
        doc["size"] = json!([859, 1210]);
        doc["data"] = json!({"joules": {"source": "story", "value": 5}});
        doc["channels"] = json!({"reading":{"target":"data/joules","type":"f32","keys":{
            "k0":{"t":"0s","value":5},"k1":{"t":"1s","value":12345},"k2":{"t":"2s","value":2}
        }}});
        let items = &mut doc["items"];
        items["title"]["at"] = json!({"pos":[83.5,504.25,0]});
        for (id, y) in [("above", 92), ("below", 906)] {
            items[id] = json!({"id":id,"kind":"text@1","layer":"main","name":id,"order":"a3","at":{"pos":[83.5,y,0]},
                "params":{"text":"Energy moves between stores.","size":28,"font":"body","paint":{"fill":{"role":"ink"}}}});
        }
        items["highlight"] = json!({"id":"highlight","kind":"rect@1","layer":"main","name":"Highlight","order":"a4",
            "params":{"box":[110,520,416,32],"paint":{"fill":{"role":"accent"}}},"adjust":{"opacity":0.35}});
        let held = super::load(doc, None, &|_| None).unwrap_or_else(|why| panic!("{why:?}"));
        let mut painter = super::Painter::default();
        let draw = |p: &mut super::Painter, t: i64| {
            let image = p
                .items(&held, t * 705_600_000, [859, 1210], &std::env::temp_dir())
                .unwrap()
                .unwrap();
            image.as_bytes(0).unwrap().to_vec()
        };
        let mut last = draw(&mut painter, 0);
        for t in [1, 2, 0] {
            let next = draw(&mut painter, t);
            assert!(next != last, "the joules label stayed still");
            assert!(
                next == draw(&mut super::Painter::default(), t),
                "a fresh frame differs at {t}"
            );
            assert!(
                painter.page.rows < 814,
                "painted {} rows including the paragraphs",
                painter.page.rows
            );
            last = next;
        }
    }

    #[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
    #[test]
    fn a_turning_page_shows_a_changing_joules_label() {
        let dir = std::env::temp_dir().join(format!("deep-page-{}", std::process::id()));
        let mut doc = turning_leaf("{data/joules:.0} J");
        doc["size"] = json!([859, 1210]);
        doc["data"] = json!({"joules":{"source":"story","value":0}});
        doc["channels"]["reading"] = json!({"target":"data/joules","type":"f32","keys":{
            "k0":{"t":"0s","value":0,"interp":"linear"},"k1":{"t":"1s","value":120}}});
        doc["items"]["title"]["at"] = json!({"pos":[72,556,0]});
        for n in 0..12 {
            let id = format!("paragraph{n}");
            let y = 44 + n * 81 + if n < 6 { 0 } else { 170 };
            doc["items"][&id] = json!({"id":id,"kind":"text@1","layer":"main","name":id,"order":"a3",
              "at":{"pos":[72,y,0]},"params":{"text":"Energy moves from one store to another.\nThe total energy stays the same.","size":24,"font":"body","paint":{"fill":{"role":"ink"}}}});
        }
        let view = lesson(&dir, doc);
        let mut times = Vec::new();
        let mut previous = None;
        let mut changes = 0;
        for n in 0..=60 {
            let offsets = super::Offsets {
                azimuth: f64::from(n) * 0.45,
                ..Default::default()
            };
            view.asks
                .send(super::Ask::Frame {
                    t: i64::from(n) * 11_760_000,
                    room: [859, 1210],
                    offsets,
                })
                .unwrap();
            let (pixels, size) = view
                .read(n as u64 + 1)
                .unwrap_or_else(|| panic!("missing frame {n}: {:?}", view.reason()));
            assert_eq!(size, [859, 1210]);
            let told = super::lock(&view.told);
            let ui = told.ui.as_ref().unwrap();
            let (shown, frame) = ui.latch().unwrap();
            ui.committed(frame, &[deep_gpu::view::identity(&shown)]);
            ui.completed(frame, 0);
            if n > 0 {
                times.push(told.took);
                changes += usize::from(previous.as_ref() != Some(&pixels));
            }
            previous = Some(pixels);
        }
        times.sort();
        eprintln!(
            "859x1210, 60 camera steps, {changes} distinct changes, worker p50 {:?} p90 {:?}",
            times[29], times[53]
        );
        assert!(changes > 0);
        let _ = std::fs::remove_dir_all(&dir);
    }

    fn turning_leaf(caption: &str) -> Value {
        json!({"size": [1280, 800], "camera": "cam",
            "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
            "requires": {"modules": {"scene3d": "^1", "motion": "^1"}},
            "assemblies": {"leaf": {"motion": {"kind": "turn", "axis": [0, 0, -1], "pivot": [0, 0, 0], "range": [0, 180]}, "value": 0}},
            "channels": {"open": {"target": "assemblies/leaf/value", "keys": {
                "k0": {"t": "0s", "value": 0, "interp": "linear"}, "k1": {"t": "4s", "value": 180}}}},
            "items": {
                "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "cam", "order": "a0",
                    "params": {"position": [0, 1, 6], "target": [0, 0, 0], "fov": 40}},
                "page": {"id": "page", "kind": "mark.box@1", "layer": "main", "name": "page", "order": "a1", "parent": "leaf",
                    "params": {"size": [1, 0.1, 1]}},
                "title": {"id": "title", "kind": "text@1", "layer": "main", "name": "Title", "order": "a2",
                    "params": {"template": caption, "at": [10, 40], "size": 32, "font": "body", "paint": {"fill": {"role": "ink"}}}}}})
    }

    #[test]
    fn a_caption_reuses_its_picture_while_only_a_jar_changes() {
        let mut doc = turning_leaf("{data/caption}");
        doc["data"] = json!({
            "caption": {"source": "story", "value": "Before"},
            "joules": {"source": "story", "value": 0}
        });
        doc["channels"] = json!({
            "fill": {"target": "data/joules", "type": "f32", "keys": {
                "k0": {"t": "0s", "value": 0, "interp": "linear"}, "k1": {"t": "2s", "value": 12}}},
            "say": {"target": "data/caption", "type": "enum", "keys": {
                "k0": {"t": "0s", "value": "Before"}, "k1": {"t": "2s", "value": "After"}}}
        });
        let held = super::load(doc, None, &|_| None).unwrap_or_else(|why| panic!("{why:?}"));
        let mut painter = super::Painter::default();
        let mut draw = |second: i64| {
            painter
                .items(
                    &held,
                    second * 705_600_000,
                    [859, 1210],
                    &std::env::temp_dir(),
                )
                .expect("the items draw")
                .expect("a caption")
        };
        let (start, filling, end) = (draw(0), draw(1), draw(2));
        assert!(
            start.as_bytes(0).unwrap() != end.as_bytes(0).unwrap(),
            "the caption changes"
        );
        assert!(Arc::ptr_eq(&start, &filling), "a jar redraws the caption");
    }

    #[test]
    fn a_turning_assembly_no_2d_item_reads_leaves_the_2d_items_picture_as_it_was() {
        let held = super::load(turning_leaf("Energy"), None, &|_| None)
            .unwrap_or_else(|why| panic!("{why:?}"));
        let evidence = std::env::temp_dir();
        let mut painter = super::Painter::default();
        let mut draw = |t: i64| {
            let image = painter
                .items(&held, t, [1280, 800], &evidence)
                .expect("the items draw");
            image.expect("a picture of the 2D items")
        };
        let (start, turned) = (draw(705_600_000), draw(2 * 705_600_000));
        assert!(
            Arc::ptr_eq(&start, &turned),
            "the leaf's turn draws the 2D items again"
        );
    }

    #[test]
    fn a_turning_assembly_a_caption_reads_draws_the_2d_items_again() {
        let held = super::load(turning_leaf("{assemblies/leaf/value}"), None, &|_| None)
            .unwrap_or_else(|why| panic!("{why:?}"));
        let evidence = std::env::temp_dir();
        let mut painter = super::Painter::default();
        let mut draw = |t: i64| {
            let image = painter
                .items(&held, t, [1280, 800], &evidence)
                .expect("the items draw");
            image.expect("a picture of the 2D items")
        };
        let (start, turned) = (draw(705_600_000), draw(2 * 705_600_000));
        assert!(
            !Arc::ptr_eq(&start, &turned),
            "the caption's angle isn't drawn again"
        );
    }

    #[test]
    fn a_document_with_a_staged_shot_loads_and_draws_its_2d_items() {
        let doc = json!({"size": [480, 300], "camera": "cam",
            "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
            "requires": {"modules": {"scene3d": "^1", "motion": "^1"}},
            "items": {
                "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "cam", "order": "a0",
                    "params": {"position": [0, 1, 6], "target": [0, 0, 0], "fov": 40}},
                "title": {"id": "title", "kind": "text@1", "layer": "main", "name": "Title", "order": "a1",
                    "params": {"text": "Energy", "at": [10, 40], "size": 32, "font": "body", "paint": {"fill": {"role": "ink"}}}}},
            "shots": {"close": {"camera": "cam", "move": "hold", "target": [0, 0.5, 0]}},
            "controls": {"beat": {"kind": "stages", "default": "wide",
                "stages": {"wide": {}, "close": {"shot": "close"}}}}});
        let held = super::load(doc, None, &|_| None).unwrap_or_else(|why| panic!("{why:?}"));
        assert!(held.items.is_some(), "the 2D items are left out");
        let mut painter = super::Painter::default();
        let drawn = painter.items(&held, 705_600_000, [480, 300], &std::env::temp_dir());
        assert!(
            drawn.as_ref().is_ok_and(Option::is_some),
            "the 2D items beside a staged shot don't draw: {:?}",
            drawn.err()
        );
    }

    #[test]
    fn a_fill_the_look_does_not_name_is_refused_at_the_items_fill() {
        let look = include_bytes!("../../deep-canvas-marks/looks/notebook_pencil.json");
        let sha = "c".repeat(64);
        let doc = scene(json!({"size": [64, 64], "camera": "cam",
            "look": {"asset": "notebook_pencil@1"},
            "assets": {"notebook_pencil": {"sha256": sha, "license": "Apache-2.0"}},
            "items": {
                "cam": {"kind": "camera@1", "params": {"position": [0, 0.06, 0.32], "target": [0, 0.055, 0], "fov": 40}},
                "jar": {"kind": "mark.box@1", "params": {"size": [0.08, 0.11, 0.08],
                    "paint": {"fill": {"fill": "nope", "role": "ink"}}}}}}));
        let why = super::undrawn(doc, &|s| (s == sha).then(|| look.to_vec()));
        assert_eq!(
            why.map(|w| w.recorded).as_deref(),
            Some("fill_unresolved: items/jar/params/paint/fill/fill")
        );
    }

    #[test]
    fn a_heightmap_plate_layer_reads_its_heightmap_from_the_panels_evidence_store() {
        use image::ImageEncoder;
        let dir = std::env::temp_dir().join(format!("deep-5328-app-{}", std::process::id()));
        let keep = |sha: &str, bytes: &[u8]| {
            let kept = dir.join(&sha[..2]);
            std::fs::create_dir_all(&kept).expect("a folder");
            std::fs::write(kept.join(&sha[2..]), bytes).expect("the file is kept");
        };
        let codes: Vec<u8> = (0..36_u16)
            .flat_map(|i| (i % 6 * 13_107).to_ne_bytes())
            .collect();
        let mut png = Vec::new();
        image::codecs::png::PngEncoder::new(&mut png)
            .write_image(&codes, 6, 6, image::ExtendedColorType::L16)
            .expect("the heightmap is encoded");
        let map = "d".repeat(64);
        keep(&map, &png);
        let item = |id: &str, kind: &str, params: Value| json!({"id": id, "kind": kind, "layer": "main", "name": id, "order": "a0", "params": params});
        let terrain = json!({"height": {"heightmap": {"sha256": map, "range": [0, 10]}},
                             "size": [20, 20], "spacing": 4});
        let doc = json!({"size": [160, 120], "camera": "cam",
            "assets": {"heightmap": {"sha256": map}},
            "items": {
                "cam": item("cam", "camera@1", json!({"position": [0, 30, 30], "target": [0, 5, 0], "fov": 40})),
                "ground": item("ground", "plate@1", json!({"terrain": terrain})),
            },
            "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
            "requires": {"modules": {"scene3d": "^1"}}});
        let sha = "e".repeat(64);
        keep(&sha, doc.to_string().as_bytes());
        let _panel = crate::show::CanvasPanel::new(dir.clone());
        let gpu = Gpu::open(Backend::Noop).expect("the noop lane opens a device");
        let mut view = super::SceneView::on(dir.clone(), Some(gpu));
        view.show(&sha, None);
        let (room, offsets) = ([160, 120], Default::default());
        let frame = super::Ask::Frame {
            t: 0,
            room,
            offsets,
        };
        view.asks.send(frame).expect("the render thread runs");
        let start = std::time::Instant::now();
        while super::lock(&view.told).answered == 0 {
            assert!(start.elapsed().as_secs() < 60, "the frame is answered");
            std::thread::yield_now();
        }
        let told = super::lock(&view.told).clone();
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(told.reason, None, "the heightmap plate is drawn");
        assert_eq!(told.drawn, 1, "the frame has its slot");
    }

    fn with_operators(doc: &mut Value) {
        let step = |op: &str, args: Value| json!({"op": op, "args": args});
        let rows = json!({"origin": "composed", "about": "Every other row of an 8 by 8 grid.",
            "inputs": {}, "steps": {
                "e": step("element@1", json!({})), "gy": step("div@1", json!({"a": "e", "b": 8})),
                "odd": step("rem@1", json!({"a": "gy", "b": 2})),
                "f": step("convert@1", json!({"x": "odd", "to": "f32"})),
                "w": step("write@1", json!({"buf": "rows", "i": "e", "v": "f"}))},
            "outputs": {"rows": {"storage": {"type": "f32", "count": 64}}},
            "elements": 64, "workgroup": 64, "cost": {"ns_per_element": 1}});
        let lines = json!({"origin": "composed", "about": "The rows as dark lines.",
            "inputs": {"rows": {"type": "f32", "count": 64, "range": [0, 1],
                                "from": {"storage": {"op": "rows", "output": "rows"}}}},
            "steps": {
                "uv": step("screen_uv@1", json!({})), "v": step("split@1", json!({"x": "uv", "pick": "y"})),
                "vs": step("mul@1", json!({"a": "v", "b": 8})), "vf": step("floor@1", json!({"x": "vs"})),
                "vu": step("convert@1", json!({"x": "vf", "to": "u32"})),
                "row": step("min@1", json!({"a": "vu", "b": 7})), "cell": step("mul@1", json!({"a": "row", "b": 8})),
                "r": step("read@1", json!({"buf": "rows", "i": "cell"})),
                "k": step("sub@1", json!({"a": 1.0, "b": "r"})),
                "out": step("compose@1", json!({"x": "k", "y": "k", "z": "k", "w": 1.0}))},
            "outputs": {"color": "out", "blend": "replace"}, "chain": "effects", "order": "a0",
            "resolution": "full", "cost": {"ns_per_px": 1}, "fallback": "look"});
        for (k, (id, kind, params)) in [
            ("rows", "gpu.compute@1", rows),
            ("lines", "gpu.pass@1", lines),
        ]
        .into_iter()
        .enumerate()
        {
            doc["items"][id] = json!({"id": id, "name": id, "kind": kind, "layer": "main",
                                      "order": format!("b{k}"), "params": params});
        }
    }

    fn drawn_after(
        view: &mut super::SceneView,
        dir: &std::path::Path,
        sha: &str,
        doc: &Value,
    ) -> super::Told {
        let kept = dir.join(&sha[..2]);
        std::fs::create_dir_all(&kept).expect("a folder");
        std::fs::write(kept.join(&sha[2..]), doc.to_string()).expect("the document is kept");
        view.show(sha, None);
        let asked = super::lock(&view.told).answered;
        let frame = super::Ask::Frame {
            t: 0,
            room: [64, 64],
            offsets: Default::default(),
        };
        view.asks.send(frame).expect("the render thread runs");
        let start = std::time::Instant::now();
        while super::lock(&view.told).answered == asked {
            assert!(start.elapsed().as_secs() < 60, "the frame is answered");
            std::thread::yield_now();
        }
        super::lock(&view.told).clone()
    }

    #[test]
    fn the_view_declares_a_documents_operators_first_and_after_a_revision() {
        let dir = std::env::temp_dir().join(format!("deep-5710-app-{}", std::process::id()));
        let item = |id: &str, kind: &str, params: Value| json!({"id": id, "kind": kind, "layer": "main", "name": id, "order": "a0", "params": params});
        let plain = json!({"format": 1, "size": [64, 64], "camera": "cam", "seed": 3,
            "items": {
                "cam": item("cam", "camera@1", json!({"position": [0, 2, 7], "target": [0, 0, 0], "fov": 40})),
                "box": item("box", "mark.box@1", json!({"size": [1, 1, 1]})),
            },
            "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
            "requires": {"modules": {"scene3d": "^1", "effects": "^1"}}});
        let mut operated = plain.clone();
        with_operators(&mut operated);
        let _panel = crate::show::CanvasPanel::new(dir.clone());
        let gpu = Gpu::open(Backend::Noop).expect("the noop lane opens a device");
        let mut first = super::SceneView::on(dir.clone(), Some(gpu.clone()));
        let opened_on = drawn_after(&mut first, &dir, &"c".repeat(64), &operated);
        let mut kept = super::SceneView::on(dir.clone(), Some(gpu));
        let before = drawn_after(&mut kept, &dir, &"d".repeat(64), &plain);
        let added = drawn_after(&mut kept, &dir, &"f".repeat(64), &operated);
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(
            (opened_on.reason, opened_on.drawn),
            (None, 1),
            "the first frame draws the operators"
        );
        assert_eq!(
            (before.reason, before.drawn),
            (None, 1),
            "the plain document draws"
        );
        assert_eq!(
            (added.reason, added.drawn),
            (None, 2),
            "the revision with an operator draws on the same view"
        );
    }

    #[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
    #[test]
    fn a_pass_listed_before_the_operator_it_reads_draws_what_it_draws_listed_after() {
        let dir = std::env::temp_dir().join(format!("deep-5710-order-{}", std::process::id()));
        let mut listed_after = json!({"format": 1, "size": [64, 64], "camera": "cam", "seed": 3,
            "items": {"cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "cam", "order": "a0",
                "params": {"position": [0, 2, 7], "target": [0, 0, 0], "fov": 40}}},
            "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
            "requires": {"modules": {"scene3d": "^1", "effects": "^1"}}});
        with_operators(&mut listed_after);
        let mut listed_before = listed_after.clone();
        let items = listed_before["items"].as_object_mut().expect("items");
        let rows = items.remove("rows").expect("the compute operator");
        items.insert("rows".into(), rows);
        assert_eq!(items.keys().collect::<Vec<_>>(), ["cam", "lines", "rows"]);
        let opened = |digit: &str, doc: &Value| {
            let mut view = super::SceneView::new(dir.clone());
            let told = drawn_after(&mut view, &dir, &digit.repeat(64), doc);
            assert_eq!(told.reason, None);
            view.read(told.drawn).expect("the frame is kept").0
        };
        let (after, before) = (opened("a", &listed_after), opened("b", &listed_before));
        let _ = std::fs::remove_dir_all(&dir);
        let row = |y: usize| &after[y * 64 * 4..][..4];
        assert_ne!(row(4), row(12), "the pass draws its lines");
        assert!(
            after == before,
            "the pass listed first draws before its rows are written"
        );
    }

    #[test]
    fn the_3d_layer_reads_each_frame_of_the_every_pass_scene_on_the_noop_lane() {
        let evidence: Value =
            serde_json::from_str(include_str!("../../../docs/evidence/1903/envelope.json"))
                .expect("the #1903 evidence");
        let doc = &evidence["scene"];
        let dir = std::env::temp_dir().join(format!("deep-4632-app-{}", std::process::id()));
        let sha = "b".repeat(64);
        let kept = dir.join(&sha[..2]);
        std::fs::create_dir_all(&kept).expect("a folder");
        std::fs::write(kept.join(&sha[2..]), doc.to_string()).expect("the document is kept");
        let gpu = Gpu::open(Backend::Noop).expect("the noop lane opens a device");
        let mut view = super::SceneView::on(dir.clone(), Some(gpu.clone()));
        view.show(&sha, None);
        let room = [0, 1].map(|i| doc["size"][i].as_u64().expect("its size") as u32);
        let counted = || gpu.device().device.counts().read();
        let device = gpu.device();
        let mut shell = Offscreen::on(&device.device, &device.queue, room);
        let atlas = deep_text::Atlas::new();
        let whole = bounds(
            point(px(0.), px(0.)),
            size(px(room[0] as f32), px(room[1] as f32)),
        );
        let veil: Hsla = rgb(0x808080).into();
        let veiled = Paint::Quad {
            background: Hsla { a: 0.1, ..veil },
            gradient: None,
            border_color: veil,
            border: Default::default(),
            radii: Default::default(),
        };
        let mut frames: Vec<Reading> = Vec::new();
        for k in 0..300u64 {
            let began = counted();
            let t = (k as u128 * super::FLICKS / 60) as i64;
            let offsets = Default::default();
            view.asks
                .send(super::Ask::Frame { t, room, offsets })
                .expect("the render thread runs");
            let start = std::time::Instant::now();
            while super::lock(&view.told).answered <= k {
                assert!(start.elapsed().as_secs() < 60, "frame {k} answered");
                std::thread::yield_now();
            }
            let told = super::lock(&view.told).clone();
            assert_eq!(told.reason, None, "frame {k} is drawn");
            assert_eq!(told.drawn, k + 1, "frame {k} has its own slot");
            let (shown, _) = (told.ui.expect("the view's side").latch())
                .unwrap_or_else(|| panic!("frame {k} is ready to show"));
            let surface = Paint::Surface {
                id: shown.id(),
                view: shown.view().clone(),
            };
            let scene = [surface, veiled.clone()].map(|paint| Primitive {
                band: Band::Canvas,
                bounds: whole,
                clip: whole,
                paint,
                private: false,
            });
            shell.render(&scene, 1., &atlas, rgb(0xFFFFFF).into());
            frames.push(counted().since(began));
        }
        let rows: Vec<Value> = (frames.iter().enumerate())
            .map(|(k, m)| {
                json!({"frame": k, "textures": m.textures, "samplers": m.samplers,
                "texture_views": m.texture_views, "waits": m.waits, "ui_waits": m.ui_waits})
            })
            .collect();
        let proof = std::env::temp_dir().join("deep-4632-proof");
        std::fs::create_dir_all(&proof).expect("the proof folder");
        let written = json!({"frames": rows}).to_string();
        std::fs::write(proof.join("app-every-pass-300.json"), written).expect("the readings");
        let made = (frames.iter().enumerate().skip(1))
            .find(|(_, m)| m.textures + m.samplers > 0)
            .map(|(k, m)| {
                format!(
                    "frame {k} makes {} textures, {} samplers",
                    m.textures, m.samplers
                )
            });
        assert_eq!(
            made, None,
            "every frame after the first makes 0 textures and 0 samplers"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }
}
