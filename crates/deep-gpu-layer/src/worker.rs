//! The render thread: it owns the app's GPU and every scene's session (its GPU-layer view, slots
//! and render module), so all GPU work runs off the UI thread. The UI thread hands it closures and
//! waits for their answers only where the virtual clock waits for the GPU.

use std::collections::HashMap;
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::thread;

use deep_gpu::device::{Backend, Gpu};
use deep_gpu::encode::Pool;
use deep_gpu::failed::{plant_check, Check};
use deep_gpu::seam::{Refusal, Startup};
use deep_gpu::surface::Path;
use deep_gpu::view::{Config, View};
use deep_gpu::wait::Render;

use crate::scene::{Installed, Scene, SceneModule};

/// A scene's session: its view, kept from one call to the next.
pub struct Session {
    pub scene: Arc<Scene>,
    pub view: View,
    pub path: Path,
    pub workers: usize,
    /// The module's own pipelines and those its last frame drew (#140).
    pub installed: Arc<std::sync::Mutex<Installed>>,
    /// The planted encode-sleep toggle (#3617).
    pub sleeps_in_encode: Arc<std::sync::atomic::AtomicBool>,
}

/// A `view3d` call's session: a GPU-layer view drawing scene3d (#378), and what its render module
/// shares with the driver.
pub struct Scene3Session {
    pub view: View,
    pub shared: Arc<std::sync::Mutex<deep_scene3d_render::Shared>>,
    /// The stub display's HDR surface, off screen (#177).
    pub hdr: Option<wgpu::Texture>,
    pub last: Option<(
        Arc<deep_canvas_scene3d::scene::Scene>,
        deep_canvas_scene3d::look::Look3,
        usize,
    )>,
}

pub struct State {
    pub gpu: Arc<Gpu>,
    pub sessions: HashMap<String, Session>,
    pub scene3d: Option<Scene3Session>,
    /// The scene the run drew last, which `surface` and `resources` describe.
    pub current: Option<String>,
    pub submits_on_completion: bool,
    pub releases_early: bool,
    /// The test writer's textures, by writer (#379, `test-meter` builds only).
    pub allocations: HashMap<String, Vec<wgpu::Texture>>,
    /// Vello GPU drawing 2D writer layers read back, and a 2D layer's surface (#385).
    pub vello2d: Option<deep_marks_render::gpu::Vello2d>,
    pub groups: Option<crate::groups::Groups>,
    pub view2d: Option<View>,
    /// #462: the look regions' composite, for `view3d`'s read-back renders.
    pub regions: Option<crate::regions::Composite>,
}

/// The slot count every surface takes.
pub const SLOTS: usize = 3;
/// Encode workers when a call names none.
pub const WORKERS: usize = 4;
/// The upload budget of a scene that names no budget class.
const UPLOAD_BYTES: usize = 64 << 20;

impl State {
    /// The scene's session at `path` with `workers`, made (or remade, keeping the scene's name)
    /// when it has none or a different handoff or worker count.
    pub fn session(
        &mut self,
        key: &str,
        scene: Arc<Scene>,
        path: Path,
        workers: usize,
    ) -> Result<&mut Session, String> {
        let fresh = self
            .sessions
            .get(key)
            .is_none_or(|s| s.path != path || s.workers != workers);
        if fresh {
            self.sessions.remove(key);
            let config = Config {
                path,
                slots: SLOTS,
                size: scene.size,
                upload_bytes_per_frame: scene.upload_bytes_per_frame.unwrap_or(UPLOAD_BYTES),
            };
            let mut pool = Pool::new(workers);
            if self.submits_on_completion {
                pool.plant_submit_on_completion();
            }
            let module = SceneModule::new(scene.clone());
            let installed = module.installed();
            let sleeps_in_encode = module.sleeps_in_encode();
            let view = View::new(self.gpu.clone(), config, Box::new(module), pool)?;
            if self.releases_early {
                view.ui().plant_early_release();
            }
            self.sessions.insert(
                key.to_string(),
                Session {
                    scene,
                    view,
                    path,
                    workers,
                    installed,
                    sleeps_in_encode,
                },
            );
        }
        self.current = Some(key.to_string());
        Ok(self.sessions.get_mut(key).expect("made above"))
    }

    pub fn current(&mut self) -> Option<&mut Session> {
        let key = self.current.clone()?;
        self.sessions.get_mut(&key)
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum PlantedCall {
    NeverAnswers,
    Panics,
}

pub const PLANTED: [&str; 3] = [
    "render_call_never_answers",
    "render_call_panics",
    "slot_never_frees",
];

pub trait OrStopped {
    fn stopped(reason: String) -> Self;
}

impl OrStopped for serde_json::Value {
    fn stopped(reason: String) -> Self {
        crate::refused("render_thread", reason)
    }
}

impl<T> OrStopped for Result<T, String> {
    fn stopped(reason: String) -> Self {
        Err(reason)
    }
}

impl<T> OrStopped for Result<T, serde_json::Value> {
    fn stopped(reason: String) -> Self {
        Err(crate::refused("render_thread", reason))
    }
}

impl OrStopped for () {
    fn stopped(_: String) -> Self {}
}

impl<T> OrStopped for Option<T> {
    fn stopped(_: String) -> Self {
        None
    }
}

impl<T> OrStopped for Vec<T> {
    fn stopped(_: String) -> Self {
        Vec::new()
    }
}

impl<K, V> OrStopped for std::collections::BTreeMap<K, V> {
    fn stopped(_: String) -> Self {
        Self::new()
    }
}

impl OrStopped for serde_json::Map<String, serde_json::Value> {
    fn stopped(_: String) -> Self {
        Self::default()
    }
}

impl<A: OrStopped, B: OrStopped> OrStopped for (A, B) {
    fn stopped(reason: String) -> Self {
        (A::stopped(reason.clone()), B::stopped(reason))
    }
}

impl<A: OrStopped, B: OrStopped, C: OrStopped> OrStopped for (A, B, C) {
    fn stopped(reason: String) -> Self {
        (
            A::stopped(reason.clone()),
            B::stopped(reason.clone()),
            C::stopped(reason),
        )
    }
}

pub struct Worker {
    render: Render<State>,
    pub thread: String,
    serving: Mutex<String>,
    planted: Mutex<Option<PlantedCall>>,
}

pub type Answer<R> = mpsc::Receiver<Result<R, String>>;

fn held<T>(lock: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    lock.lock().unwrap_or_else(|e| e.into_inner())
}

impl Worker {
    pub fn start(
        backend: Backend,
        startup: &Startup,
        submits_on_completion: bool,
        releases_early: bool,
    ) -> Result<Worker, Refusal> {
        let gpu = Gpu::start(backend, startup)?;
        let name = "deep-gpu render".to_string();
        let render = Render::start(&name, move || State {
            gpu,
            sessions: HashMap::new(),
            scene3d: None,
            current: None,
            submits_on_completion,
            releases_early,
            allocations: HashMap::new(),
            vello2d: None,
            groups: None,
            view2d: None,
            regions: None,
        })
        .map_err(|e| Refusal::no_device(format!("no render thread: {e}")))?;
        Ok(Worker {
            render,
            thread: name,
            serving: Mutex::new("startup".to_string()),
            planted: Mutex::new(None),
        })
    }

    pub fn serve(&self, call: &str) {
        *held(&self.serving) = call.to_string();
    }

    pub fn plant(&self, planted: &str) {
        deep_canvas_scene3d::gltf::plant(planted);
        deep_physics_rapier::ragdoll::plant(planted);
        match planted {
            "render_call_never_answers" => {
                *held(&self.planted) = Some(PlantedCall::NeverAnswers);
            }
            "render_call_panics" => *held(&self.planted) = Some(PlantedCall::Panics),
            "slot_never_frees" => deep_gpu::wait::plant_slots_never_free(),
            "trusts_work_done" => plant_check(Check::TrustsWorkDone),
            "frees_abandoned_at_once" => plant_check(Check::FreesAbandonedAtOnce),
            "reads_last_buffer_only" => plant_check(Check::LastBufferOnly),
            "reads_fence_only" => plant_check(Check::FenceOnly),
            "poll_stops_at_first_unfinished" => plant_check(Check::StopsAtFirstUnfinished),
            _ => {}
        }
    }

    pub fn dead(&self) -> Option<String> {
        self.render.dead()
    }

    pub fn run<R: OrStopped + Send + 'static>(
        &self,
        f: impl FnOnce(&mut State) -> R + Send + 'static,
    ) -> R {
        self.call(f).unwrap_or_else(R::stopped)
    }

    pub fn call<R: Send + 'static>(
        &self,
        f: impl FnOnce(&mut State) -> R + Send + 'static,
    ) -> Result<R, String> {
        let answer = self.send(f)?;
        self.answer(&answer)
    }

    pub fn send<R: Send + 'static>(
        &self,
        f: impl FnOnce(&mut State) -> R + Send + 'static,
    ) -> Result<Answer<R>, String> {
        let serving = held(&self.serving).clone();
        match held(&self.planted).take() {
            Some(PlantedCall::NeverAnswers) => self.render.send(&serving, |_| -> R {
                loop {
                    thread::park();
                }
            }),
            Some(PlantedCall::Panics) => self.render.send(&serving, |_| -> R {
                panic!("the planted render_call_panics")
            }),
            None => self.render.send(&serving, f),
        }
    }

    pub fn answer<R>(&self, answer: &Answer<R>) -> Result<R, String> {
        self.render.answer(&held(&self.serving), answer)
    }
}
