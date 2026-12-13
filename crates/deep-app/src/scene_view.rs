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

use deep_canvas::camera::Offsets;
use deep_canvas::registry::{BuildSet, Registry, Sealed};
use deep_canvas_effects::particles::spec::Refusal;
use deep_canvas_marks::look::{self, Distance};
use deep_canvas_marks::scene::Record;
use deep_canvas_motion::eval::Validity;
use deep_canvas_motion::program::Program;
use deep_canvas_scene3d::contributed::Fills;
use deep_canvas_scene3d::light::Texels;
use deep_canvas_scene3d::look::Look3;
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

const HOSTED: [&str; 3] = ["arrange@1", "overlay.view@1", "overlay.frame@1"];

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
}

impl Session {
    pub fn of(state: &Value) -> Option<Session> {
        let user = state.pointer("/camera/user")?;
        let pan = user["pan"].as_array()?;
        let axis = |i: usize| pan.get(i).and_then(Value::as_f64);
        Some(Session {
            playhead: state.pointer("/view/playhead").and_then(Value::as_i64),
            offsets: Offsets {
                azimuth: user["azimuth"].as_f64()?,
                elevation: user["elevation"].as_f64()?,
                zoom: user["zoom"].as_f64()?,
                pan: [axis(0)?, axis(1)?, axis(2)?],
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
    Scene(String),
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
    #[cfg(feature = "canvas-fixture")]
    times: Vec<(u64, i64)>,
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
    items: Option<Arc<RenderImage>>,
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
            items: None,
            wake_at: None,
            #[cfg(feature = "canvas-fixture")]
            latched: None,
            #[cfg(feature = "canvas-fixture")]
            latched_at: 0,
        }
    }

    /// Takes a revision: its canonical document, by its hash.
    pub fn show(&mut self, scene: &str) {
        let _ = self.asks.send(Ask::Scene(scene.to_owned()));
        self.fresh = true;
    }

    pub fn steer(&mut self, session: Session) {
        #[cfg(feature = "canvas-fixture")]
        let session = Session {
            playhead: (session.playhead).filter(|_| !crate::canvas_fixture::keeps_own_clock()),
            ..session
        };
        if session == self.session {
            return;
        }
        if let (Some(at), None) = (self.session.playhead, session.playhead) {
            self.clock = (Instant::now(), at);
        }
        self.session = session;
        self.fresh = true;
    }

    fn t(&self) -> i64 {
        let (since, from) = self.clock;
        let played = from + (since.elapsed().as_nanos() * FLICKS / 1_000_000_000) as i64;
        self.session.playhead.unwrap_or(played)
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
        if let Some(items) = told.items.as_ref().filter(|_| told.reason.is_none()) {
            let _ = window.paint_image(fitted, fitted, Default::default(), items.clone(), 0, false);
        }
        let painted = told.items.clone().filter(|_| told.reason.is_none());
        let gone = std::mem::replace(&mut self.items, painted);
        if let Some(gone) = gone.filter(|g| self.items.as_ref().is_none_or(|i| i.id != g.id)) {
            let _ = window.drop_image(gone);
        }
        #[cfg(feature = "canvas-fixture")]
        {
            (self.latched, self.latched_at) = (shown, self.t());
        }
        if told.reason.is_some() && !self.fresh {
            return shown;
        }
        let device =
            |side: Pixels| (f32::from(side) * window.scale_factor()).round().max(1.) as u32;
        let room = [device(bounds.size.width), device(bounds.size.height)];
        let t = self.t();
        let playing = self.session.playhead.is_none();
        let under_way = self.asked.get() > told.answered;
        let stale = match playing {
            true => told.valid_until.is_some_and(|v| v <= t),
            false => told.t != Some(t),
        };
        let due = self.fresh || room != self.room || stale;
        if due && !under_way {
            (self.fresh, self.room) = (false, room);
            self.asked.set(self.asked.get() + 1);
            let offsets = self.session.offsets;
            let _ = self.asks.send(Ask::Frame { t, room, offsets });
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
        let flicks = (until - t).max(0) as u128;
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
    pub(crate) fn time_of(&self, frame: u64) -> Option<i64> {
        let told = lock(&self.told);
        told.times
            .iter()
            .find(|(f, _)| *f == frame)
            .map(|(_, t)| *t)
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
    let items = doc["items"]
        .as_object()
        .into_iter()
        .flat_map(|i| i.values());
    let kind = (items.filter_map(|i| i["kind"].as_str())).find(|k| HOSTED.contains(k));
    (module.map(|m| missing(m))).or(kind.map(absent))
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
    Reason {
        recorded: crate::copy::english("views.feature_absent", &[&what]),
        shown: crate::copy::fill("views.feature_absent", &[&what]),
    }
}

/// `doc`'s frame scaled to fit `room` px, as render-back fits a layer's picture to its panel.
fn fitted(doc: &Value, room: [u32; 2]) -> [u32; 2] {
    let side = |i: usize| doc["size"][i].as_f64().unwrap_or(1.0).max(1.0);
    let scale = (f64::from(room[0]) / side(0)).min(f64::from(room[1]) / side(1));
    [0, 1].map(|i| ((side(i) * scale).round() as u32).clamp(1, room[i]))
}

struct Dressed {
    look: Look3,
    json: Value,
    ty: deep_canvas_marks::scene::Type,
    status: Option<look::Status>,
}

fn dressed(doc: &Value, read: Assets<'_>) -> Result<Dressed, Reason> {
    let unfit = |code: &str| Reason::from(format!("{code}: {}", &ASSET[1..]));
    let named = doc.pointer(ASSET).and_then(Value::as_str);
    #[cfg(feature = "canvas-fixture")]
    let named = named.filter(|_| !crate::canvas_fixture::draws_default_look());
    let Some(name) = named else {
        let clean = deep_canvas_marks::modules::clean();
        return Ok(Dressed {
            look: Look3::from_roles(clean.light),
            json: Value::Null,
            ty: clean.light_type,
            status: clean.status,
        });
    };
    let id = name.split('@').next().unwrap_or(name);
    let sha = doc.pointer(&format!("/assets/{id}/sha256"));
    let bytes =
        (sha.and_then(Value::as_str).and_then(read)).ok_or_else(|| unfit("asset_missing"))?;
    let mut json: Value = serde_json::from_slice(&bytes).map_err(|_| unfit("bad_look"))?;
    let bundled: Vec<&str> = deep_text::FACES.iter().map(|f| f.file).collect();
    let binds = doc["status_bindings"]
        .as_object()
        .is_some_and(|b| !b.is_empty());
    let roles = match binds {
        true => look::resolve_in(&json, &bundled, Distance::Everywhere)
            .map(|l| (l.light, l.light_type, l.status)),
        false => look::light_roles(&json, &bundled)
            .and_then(|light| Ok((light, look::light_type(&json, &bundled)?, None))),
    };
    let (roles, ty, status) = roles.map_err(|r| match r {
        look::Refusal::Font(_) => unfit("font_unshippable"),
        _ => unfit("bad_look"),
    })?;
    for (role, [r, g, b]) in &roles {
        json["roles"][role] = json!(format!("#{r:02x}{g:02x}{b:02x}"));
    }
    let look = Look3::read(&json).map_err(|_| unfit("bad_look"))?;
    let finish = json["finish"].as_array().into_iter().flatten();
    let operator = finish
        .filter_map(deep_canvas_effects::look_finish::op_name)
        .next();
    let dirt = json["bloom"]["dirt"]["texture"]
        .as_str()
        .filter(|t| *t != "seeded");
    let part = [
        (operator.is_some(), "look/finish"),
        (dirt.is_some(), "look/bloom/dirt"),
    ];
    match part.iter().find(|(has, _)| *has) {
        Some((_, what)) => Err(absent(what)),
        None => Ok(Dressed {
            look,
            json,
            ty,
            status,
        }),
    }
}

struct Held {
    doc: Value,
    program: Program,
    look: Dressed,
    items: Option<Map<String, Value>>,
    read_assemblies: std::collections::BTreeSet<String>,
    memo: std::cell::RefCell<deep_canvas_scene3d::contributed::Memo>,
}

fn load(doc: Value, read: Assets<'_>) -> Result<Held, Reason> {
    if let Some(why) = lacks(&doc, held()?) {
        return Err(why);
    }
    if let Some(issue) = deep_canvas_scene3d::inset::refusals(&doc).first() {
        return Err(format!("refused: {}", issue["path"].as_str().unwrap_or("items")).into());
    }
    let program = Program::compile(
        doc.as_object()
            .ok_or("out_of_range: the revision's document")?,
    )
    .map_err(|r| format!("{}: {}", r.code, r.path))?;
    let look = dressed(&doc, read)?;
    let items = flat(&doc);
    let read_assemblies = items.as_ref().map(assemblies_read).unwrap_or_default();
    Ok(Held {
        doc,
        program,
        look,
        items,
        read_assemblies,
        memo: Default::default(),
    })
}

fn assemblies_read(doc: &Map<String, Value>) -> std::collections::BTreeSet<String> {
    let items = doc
        .get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten();
    let templates = items.filter_map(|(_, item)| item.pointer("/params/template")?.as_str());
    let slots = templates.flat_map(|t| deep_canvas::template::parts(t).unwrap_or_default());
    slots
        .filter_map(|part| match part {
            deep_canvas::template::Part::Slot(s, _) => s
                .strip_prefix("assemblies/")?
                .split('/')
                .next()
                .map(str::to_string),
            deep_canvas::template::Part::Words(_) => None,
        })
        .collect()
}

fn flat(doc: &Value) -> Option<Map<String, Value>> {
    let drawn: std::collections::BTreeSet<String> =
        deep_play::access::draws(doc).into_iter().collect();
    let mut out = doc.as_object()?.clone();
    let items = out.get_mut("items").and_then(Value::as_object_mut)?;
    items.retain(|id, item| {
        let kind = item.get("kind").and_then(Value::as_str).unwrap_or("");
        drawn.contains(id) && deep_canvas_marks::scene::KINDS.contains(&kind)
    });
    (!items.is_empty()).then_some(out)
}

fn evaluated(
    held: &Held,
    t: i64,
    px: [u16; 2],
    offsets: &Offsets,
    labels: &mut Labels,
    read: Assets<'_>,
) -> Result<(Staged, Frame3, bool), Reason> {
    let fills = Fills {
        memo: Some(&held.memo),
        ..Fills::of(self::held()?, None)
    };
    let posed = deep_canvas_motion::shots::posed(&held.doc, t);
    #[cfg(feature = "canvas-fixture")]
    let posed = posed.filter(|_| !crate::canvas_fixture::draws_first_camera());
    let doc = posed.as_ref().unwrap_or(&held.doc);
    let look = &held.look;
    let mut frame = staged(doc, t, &look.json, &mut |doc, t| {
        deep_play::scene::evaluate_in(doc, t, look.look.clone(), px, &mut *labels, read, fills)
            .map_err(|r| Refusal::new(r.code, r.path, ""))
    })
    .map_err(|r| format!("{}: {}", r.code, r.path))?;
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
    let pictured = |sha: &str| frame.scene.pictures.iter().any(|p| p.key == sha);
    let uses = deep_canvas_scene3d::light::map_uses(&frame.scene);
    if uses.values().any(|u| !pictured(&u.sha)) {
        return Err(absent("maps"));
    }
    let over = frame3(doc, &frame.look, &Map::new(), &frame.scene, false, false).map_err(|r| {
        let reason = r["reason"].as_str().unwrap_or_default();
        let at = reason.split_once(": ").map_or(reason, |(at, _)| at);
        match r["code"].as_str() {
            Some("fill_unresolved") => format!("fill_unresolved: {at}"),
            _ => format!("bad_look: {}", &ASSET[1..]),
        }
    })?;
    deep_scene3d_render::readouts_as_labels(&mut frame.scene);
    Ok((frame, over, posed.is_some()))
}

pub fn undrawn(doc: Value, read: Assets<'_>) -> Option<Reason> {
    let held = match load(doc, read) {
        Ok(held) => held,
        Err(why) => return Some(why),
    };
    let side = |i: usize| held.doc["size"][i].as_f64().unwrap_or(1.0).max(1.0);
    let px = [side(0), side(1)].map(|s| s.min(f64::from(u16::MAX)) as u16);
    evaluated(&held, 0, px, &Offsets::default(), &mut Labels::new(), read).err()
}

fn picture(
    renderer: &mut deep_marks_raster::Renderer,
    sealed: &Sealed,
    look: &Dressed,
    p: &deep_canvas_scene3d::inset::Picture,
    evidence: &std::path::Path,
) -> Result<Texels, Reason> {
    let mut form = (*p.document).clone();
    let items = form.get_mut("items").and_then(Value::as_object_mut);
    for item in items.into_iter().flat_map(|m| m.values_mut()) {
        let kind = item["kind"].as_str().unwrap_or("").to_string();
        if let (Some(core), Some(draw)) = (sealed.draws_as(&kind), sealed.draw_of(&kind)) {
            item["params"] = draw(&item["params"]);
            item["kind"] = json!(core);
        }
    }
    let map = form.as_object().cloned().unwrap_or_default();
    let drawn = renderer
        .prepare_typed(
            &map,
            0,
            (&look.look.roles, &look.ty),
            None,
            &Record::default(),
            evidence,
        )
        .map_err(|u| format!("{}: {}", u.code, u.path))?;
    let px = p.size.map(|v| v.min(u32::from(u16::MAX)) as u16);
    let mut rgba = renderer.raster(&drawn, px, None);
    deep_canvas_scene3d::inset::bleed(&mut rgba, p.size);
    Ok(Texels {
        format: deep_scene3d_render::inset::FORMAT.into(),
        size: p.size,
        mips: 1,
        data: Arc::new(rgba),
    })
}

fn draw_pictures(
    renderer: &mut deep_marks_raster::Renderer,
    pictures: &mut std::collections::BTreeMap<String, Arc<Texels>>,
    held: &Held,
    scene: &mut Scene,
    evidence: &std::path::Path,
) -> Result<(), Reason> {
    let sealed = self::held()?;
    let keys: Vec<&String> = scene.pictures.iter().map(|p| &p.key).collect();
    pictures.retain(|k, _| keys.contains(&k));
    for p in &scene.pictures {
        if !pictures.contains_key(&p.key) {
            let drawn = picture(renderer, sealed, &held.look, p, evidence)?;
            pictures.insert(p.key.clone(), Arc::new(drawn));
        }
        (scene.texels).insert(p.key.clone(), pictures[&p.key].clone());
    }
    Ok(())
}

type Shown<'a> = (
    &'a Option<Map<String, Value>>,
    &'a Program,
    &'a Dressed,
    &'a std::collections::BTreeSet<String>,
);

#[derive(Default)]
struct Page {
    previous: Option<([u16; 2], deep_canvas_marks::scene::Frame)>,
    #[cfg(test)]
    rows: u16,
}

fn text_rows(mark: &deep_canvas_marks::scene::Mark, scale: f64) -> Option<(f64, f64)> {
    let deep_canvas_marks::scene::Mark::Text { spec, origin, .. } = mark else {
        return None;
    };
    if spec.width.is_some()
        || !spec.spans.is_empty()
        || spec.flow != Default::default()
        || spec.line_height.is_some()
        || !spec.text.is_ascii()
        || spec.pixel().is_some()
    {
        return None;
    }
    let lines = spec.text.lines().count().max(1) as f64;
    let top = (origin[1] - 2.0 * spec.size) * scale;
    let bottom = (origin[1] + (2.0 * lines + 1.0) * spec.size) * scale;
    Some((top.floor() - 2.0, bottom.ceil() + 2.0))
}

impl Page {
    fn changed(&self, drawn: &deep_marks_raster::Drawn, px: [u16; 2]) -> Option<(u16, u16)> {
        let (size, old) = self.previous.as_ref()?;
        if *size != px
            || old.size != drawn.frame.size
            || old.layers.len() != drawn.frame.layers.len()
        {
            return None;
        }
        let scale = drawn.scale(px);
        let mut top = px[1];
        let mut bottom = 0;
        for (a, b) in old.layers.iter().zip(&drawn.frame.layers) {
            if a.marks.len() != b.marks.len() {
                return None;
            }
            for (before, after) in a.marks.iter().zip(&b.marks).filter(|(a, b)| a != b) {
                for mark in [before, after] {
                    let (lo, hi) = text_rows(&mark.mark, scale)?;
                    top = top.min(lo as u16);
                    bottom = bottom.max(hi as u16);
                }
            }
        }
        bottom = bottom.min(px[1]);
        (top < bottom && bottom - top < px[1]).then_some((top, bottom))
    }

    fn raster(
        &mut self,
        renderer: &mut deep_marks_raster::Renderer,
        drawn: &deep_marks_raster::Drawn,
        px: [u16; 2],
    ) -> Vec<u8> {
        #[cfg(test)]
        {
            self.rows = px[1];
        }
        let mut bgra = renderer.raster(drawn, px, None);
        for p in bgra.as_chunks_mut::<4>().0 {
            p.swap(0, 2);
        }
        bgra
    }

    fn paint(
        &mut self,
        renderer: &mut deep_marks_raster::Renderer,
        mut drawn: deep_marks_raster::Drawn,
        px: [u16; 2],
        previous: Option<&[u8]>,
        plain: bool,
    ) -> Vec<u8> {
        let cacheable = plain
            && drawn.status.legend.is_empty()
            && drawn.status.marks.is_empty()
            && drawn
                .frame
                .layers
                .iter()
                .flat_map(|l| &l.marks)
                .all(|d| !matches!(d.mark, deep_canvas_marks::scene::Mark::Image { .. }));
        let band = previous
            .filter(|_| cacheable)
            .and_then(|bytes| self.changed(&drawn, px).map(|rows| (bytes, rows)));
        self.previous = cacheable.then(|| (px, drawn.frame.clone()));
        let Some((previous, (top, bottom))) = band else {
            return self.raster(renderer, &drawn, px);
        };
        let scale = drawn.scale(px);
        for layer in &mut drawn.frame.layers {
            layer.marks = layer
                .marks
                .iter()
                .filter(|m| {
                    text_rows(&m.mark, scale)
                        .is_none_or(|(lo, hi)| lo < f64::from(bottom) && hi > f64::from(top))
                })
                .cloned()
                .collect();
        }
        let size = [px[0], bottom - top];
        drawn.frame.size = size.map(|n| f64::from(n) / scale);
        drawn.view = Some(
            drawn
                .view
                .unwrap_or_default()
                .then_translate((0., -f64::from(top) / scale).into()),
        );
        let band = self.raster(renderer, &drawn, size);
        let mut pixels = previous.to_vec();
        let offset = usize::from(top) * usize::from(px[0]) * 4;
        pixels[offset..offset + band.len()].copy_from_slice(&band);
        pixels
    }
}

fn draw_items(
    page: &mut Page,
    renderer: &mut deep_marks_raster::Renderer,
    kept: &mut Option<(u64, Arc<RenderImage>)>,
    (flat, program, look, read_assemblies): Shown<'_>,
    (t, size): (i64, [u32; 2]),
    evidence: &std::path::Path,
) -> Result<Option<Arc<RenderImage>>, Reason> {
    let Some(flat) = flat else {
        *kept = None;
        return Ok(None);
    };
    let mut state = program.state();
    program.evaluate(t, Validity::Full, &mut state);
    let items = deep_canvas_motion::eval::items(flat, program, &state);
    let mut shown = deep_canvas_motion::eval::shown_values(flat, program, &state);
    if let Some(turns) = shown.get_mut("assemblies").and_then(Value::as_object_mut) {
        turns.retain(|id, _| read_assemblies.contains(id));
    }
    let plain = items
        .values()
        .all(|item| item.pointer("/params/paint/fill/noise").is_none());
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    (
        Value::from(items),
        &shown["assemblies"],
        &shown["controls"],
        size,
    )
        .hash(&mut hasher);
    let key = hasher.finish();
    if let Some((_, image)) = kept.as_ref().filter(|(k, _)| *k == key) {
        return Ok(Some(image.clone()));
    }
    let drawn = renderer
        .prepare_typed(
            flat,
            t,
            (&look.look.roles, &look.ty),
            look.status.as_ref(),
            &Record::default(),
            evidence,
        )
        .map_err(|u| format!("{}: {}", u.code, u.path))?;
    let px = size.map(|side| u16::try_from(side).unwrap_or(u16::MAX));
    let previous = kept.as_ref().and_then(|(_, image)| image.as_bytes(0));
    let bgra = page.paint(renderer, drawn, px, previous, plain);
    let picture = image::RgbaImage::from_raw(size[0], size[1], bgra)
        .ok_or("out_of_range: the 2D items' picture")?;
    let image = Arc::new(RenderImage::new([image::shell::frame(picture)]));
    *kept = Some((key, image.clone()));
    Ok(Some(image))
}

#[derive(Default)]
struct Painter {
    page: Page,
    renderer: deep_marks_raster::Renderer,
    drawer: deep_marks_raster::Renderer,
    pictures: std::collections::BTreeMap<String, Arc<Texels>>,
    items: Option<(u64, Arc<RenderImage>)>,
}

impl Painter {
    fn paint(
        &mut self,
        held: &Held,
        scene: &mut Scene,
        at: (i64, [u32; 2]),
        evidence: &std::path::Path,
    ) -> Result<Option<Arc<RenderImage>>, Reason> {
        let Painter {
            page,
            renderer,
            drawer,
            pictures,
            items,
        } = self;
        let Held {
            program,
            look,
            items: flat,
            read_assemblies,
            ..
        } = held;
        let shown = (flat, program, look, read_assemblies);
        std::thread::scope(|threads| {
            let drawn =
                threads.spawn(move || draw_items(page, renderer, items, shown, at, evidence));
            let pictured = draw_pictures(drawer, pictures, held, scene, evidence);
            let drawn = drawn
                .join()
                .unwrap_or_else(|_| Err("the 2D items' drawing stopped".into()));
            pictured.and(drawn)
        })
    }

    #[cfg(test)]
    fn items(
        &mut self,
        held: &Held,
        t: i64,
        size: [u32; 2],
        evidence: &std::path::Path,
    ) -> Result<Option<Arc<RenderImage>>, Reason> {
        let shown = (
            &held.items,
            &held.program,
            &held.look,
            &held.read_assemblies,
        );
        draw_items(
            &mut self.page,
            &mut self.renderer,
            &mut self.items,
            shown,
            (t, size),
            evidence,
        )
    }
}

/// The render thread: the view, its renderer and each frame's evaluation, off the UI thread, until the panel lets
/// the view go.
fn render(
    evidence: PathBuf,
    gpu: Option<Arc<Gpu>>,
    asks: mpsc::Receiver<Ask>,
    told: Arc<Mutex<Told>>,
) {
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
    let mut frame = 0;
    #[cfg(feature = "canvas-fixture")]
    let mut slots: Vec<(u64, usize, [u32; 2])> = Vec::new();
    for ask in asks {
        let (t, room, offsets) = match ask {
            Ask::Scene(sha) => {
                let doc = read(&sha).and_then(|b| serde_json::from_slice(&b).ok());
                scene = doc
                    .ok_or_else(|| Reason::from("asset_missing: the revision's document"))
                    .and_then(|doc| load(doc, &read));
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
            let (mut frame_at, drawn, posed) =
                evaluated(held, t, px, &offsets, &mut labels, &read)?;
            let items = painter.paint(held, &mut frame_at.scene, (t, size), &evidence)?;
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
                told.times.push((d.frame, t));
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
            let mut state = held.program.state();
            held.program.evaluate(t, Validity::Full, &mut state);
            // A frame whose effects move with t is due again as soon as it shows.
            let until = if moves { Some(t) } else { state.valid_until };
            Ok((drawn.map(|d| (d.frame, d.size)), until, items))
        });
        let mut told = lock(&told);
        told.answered += 1;
        told.took = started.elapsed();
        match drawn {
            Ok((drawn, valid_until, items)) => {
                if let Some((frame, size)) = drawn {
                    (told.drawn, told.size, told.t) = (frame, size, Some(t));
                    told.items = items;
                }
                told.valid_until = valid_until;
            }
            Err(why) => (told.reason, told.valid_until) = (Some(why), None),
        }
    }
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
        ];
        for more in drawn {
            assert_eq!(said(more.clone()), None, "{more}");
        }
        let physics = json!({"scene3d": "^1", "physics": "^1"});
        let cases = [
            (
                json!({"requires": {"modules": physics}}),
                "module_missing: physics",
            ),
            (
                json!({"items": {"set": {"kind": "arrange@1"}}}),
                "feature_absent: arrange@1",
            ),
            (
                json!({"items": {"inset": {"kind": "overlay.view@1"}}}),
                "feature_absent: overlay.view@1",
            ),
            (
                json!({"items": {"tag": {"kind": "overlay.frame@1"}}}),
                "feature_absent: overlay.frame@1",
            ),
        ];
        for (more, why) in cases {
            assert_eq!(said(more).as_deref(), Some(why));
        }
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
            view.show(&sha);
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
        view.show(&sha);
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
        let held = super::load(doc, &|_| None).unwrap_or_else(|why| panic!("{why:?}"));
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
        let held = super::load(doc, &|_| None).unwrap_or_else(|why| panic!("{why:?}"));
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
        let held = super::load(doc, &|_| None).unwrap_or_else(|why| panic!("{why:?}"));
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
        let held =
            super::load(turning_leaf("Energy"), &|_| None).unwrap_or_else(|why| panic!("{why:?}"));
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
        let held = super::load(turning_leaf("{assemblies/leaf/value}"), &|_| None)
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
    fn a_document_with_shots_and_2d_items_loads() {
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
        let held = super::load(doc, &|_| None).unwrap_or_else(|why| panic!("{why:?}"));
        assert!(held.items.is_some(), "the 2D items are left out");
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
        view.show(&sha);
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
        view.show(&sha);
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
