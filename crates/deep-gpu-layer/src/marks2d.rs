//! 2D writer layers on the live path (issue #385; tests/acceptance/385/README.md, "deep-gpu run:
//! new calls"). GPUI draws a 2D writer layer when its paths draw it exactly; a layer that needs a
//! Vello GPU feature moves to the GPU layer, where Vello GPU draws it on the app's wgpu device,
//! but only while the spike record shows a second 2D handoff under 1 ms a frame; anything else is
//! the live view's refusal naming the item (Draw path: GPUI or the GPU layer; Decided, The 2D
//! renderer). A writer layer that holds a 3D item is a 3D writer layer: its 2D items composite in
//! linear light over its 3D pixels.
//!
//! `layers` draws each writer layer alone by the renderers a call names; `window2d` shows the
//! document as the app's window does, a GPU-layer layer through a GPU surface of its own; `spike2d`
//! times that surface's handoff frame by frame; `vello_gpu` answers the gate.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use deep_canvas_effects::fx::Named;
use deep_canvas_marks::scene::Drawn;
use deep_gpu::counted::CountedView as _;
use deep_gpu::device::Device;
use deep_gpu::encode::{Job, Pool};
use deep_gpu::render::{Determinism, Pass, RenderModule, Resolution, Target};
use deep_gpu::surface::FORMAT;
use deep_gpu::view::{Config, View};
pub use deep_marks_render::gpu::{Gate, SPIKE};
use deep_marks_render::gpu::{Options, Vello2d};
use deep_scene3d_render::status::Guard;

use crate::drawn::Page;
use crate::groups::{self, Clock, Groups};
use crate::refusal::Refusal;
use crate::{App, Planted};

mod linear;
pub(crate) use linear::over;

/// The GPU layer's drawing options a planted program sets.
pub(crate) fn options_of(planted: Option<Planted>) -> Options {
    Options {
        shifts_fill: planted == Some(Planted::ShiftsFillTwoCodes),
        multiply_as_screen: planted == Some(Planted::GpuLayerMultiplyAsScreen),
        grid_picks_first: planted == Some(Planted::GridRoleBeforeRebuild),
        grid_keeps_previous: planted == Some(Planted::GridKeepsPreviousStep),
        mask_skips_feather: planted == Some(Planted::MaskSkipsFeather),
        mask_luminance_as_alpha: planted == Some(Planted::MaskLuminanceAsAlpha),
        allocates_each_frame: planted == Some(Planted::AllocatesEachFrame),
        knocks_out_each_mark: planted == Some(Planted::KnockoutPassPerMark),
        ..Options::default()
    }
}

/// The marks a 2D surface draws, which the film's frames replace (#417).
pub(crate) type Marks2 = Arc<Mutex<Arc<Frame2>>>;

/// One frame of a 2D surface: each writer layer's marks and what its groups read.
pub(crate) struct Frame2 {
    pub layers: Vec<Vec<Arc<Drawn>>>,
    pub clock: Clock,
    pub roles: Arc<BTreeMap<String, [f64; 3]>>,
    pub guard: Option<Guard>,
    pub packs: Arc<Vec<Named>>,
    /// #149: where the frame's pixels land on its look's paper.
    pub page: Option<Arc<Page>>,
    /// #464: the look's print finish for this frame, when it prints anything.
    pub print: Option<Arc<crate::print2d::Printing>>,
    /// #464: an indexed look's frame, which the index operator draws in place of Vello GPU.
    pub indexed: Option<Arc<crate::indexed::IndexFrame>>,
    /// #462: the other looks this frame mixes with its own, through its shot's look regions.
    pub mix: Option<Arc<Mix2>>,
    /// #2053: the store its images are read from, if the call names one.
    pub store: Option<PathBuf>,
}

/// #462: a 2D frame's look regions: each other look's frame, in the mix's key order after this
/// frame's own, with (#463) the size of the crop it draws at where it isn't the whole frame, and
/// the mix the composite pass reads.
pub(crate) struct Mix2 {
    pub frames: Vec<(Arc<Frame2>, Option<[u32; 2]>)>,
    pub mix: crate::regions::Mix,
}

impl Frame2 {
    fn marks(&self) -> impl Iterator<Item = &Drawn> + Clone {
        self.layers.iter().flatten().map(|m| &**m)
    }
}

/// A 2D writer layer drawn by Vello GPU into a GPU surface's slot, one pass a frame.
struct Module2 {
    marks: Marks2,
    /// What draws the frame's own look, and each other look a frame mixes (#462).
    painter: Painter,
    mixed: Vec<Painter>,
    planted: Option<Planted>,
    vello: Option<Arc<Mutex<Vello2d>>>,
    built: Option<u64>,
    options: Options,
    /// The last frame's refusal, if Vello GPU refused to draw it.
    error: Arc<Mutex<Option<Refusal>>>,
    /// When the film's frame finished encoding Vello GPU's passes (#417).
    encoded: Option<crate::film::Encoded>,
    /// #464: what the call reads back.
    taps: crate::print2d::Taps,
    /// #462: each mixed look's render target, and the composite that mixes them into the slot.
    targets: Vec<(wgpu::Texture, wgpu::TextureView)>,
    composite: Arc<Mutex<crate::regions::Composite>>,
}

/// What draws one look's frame: its composited groups, its print stage and its index operator,
/// kept from frame to frame.
#[derive(Default)]
struct Painter {
    groups: Option<Arc<Mutex<Groups>>>,
    /// `--planted`: frames it drew.
    played: u64,
    /// #464: the textures a printed frame draws through.
    stage: Option<Arc<crate::print2d::Stage>>,
    indexer: Option<Arc<Mutex<crate::indexed::Indexer>>>,
}

/// One look's draw, recorded into an encoder when the frame's job runs.
type Draw = Box<dyn FnOnce(&mut wgpu::CommandEncoder) -> Result<(), Refusal> + Send>;

impl Painter {
    /// Prepares `frame`'s draw into `target` of `size`, in the slot's format; `taps` reads its
    /// linear and index targets back.
    #[allow(clippy::too_many_arguments)]
    fn draw(
        &mut self,
        device: &Device,
        vello: &Arc<Mutex<Vello2d>>,
        frame: Arc<Frame2>,
        target: wgpu::TextureView,
        size: [u32; 2],
        options: Options,
        planted: Option<Planted>,
        taps: crate::print2d::Taps,
    ) -> Draw {
        let vello = vello.clone();
        // #2053: images read from the call's store; with one, a frame ends once it is drawn.
        let store = frame.store.clone();
        let ends = store.is_some();
        vello
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .set_store(store);
        let (dev, queue) = (device.device.clone(), device.queue.clone());
        // A composited group's passes record ahead of the frame, on their own command buffers.
        let on_paper = frame
            .page
            .as_ref()
            .is_some_and(|p| p.sheet.is_some() || p.relief.is_some());
        let inked = frame.print.as_ref().map(|p| p.inked()).unwrap_or_default();
        let groups = (on_paper || groups::composited(frame.marks())).then(|| {
            let mut clock = frame.clock;
            if planted == Some(Planted::DissolveReadsPlayback) {
                clock.t = (self.played * groups::FLICKS as u64 / 60) as i64;
            }
            self.played += 1;
            let uninked: Vec<Vec<Arc<Drawn>>>;
            let layers: Vec<&[Arc<Drawn>]> = if inked.is_empty() {
                frame.layers.iter().map(Vec::as_slice).collect()
            } else {
                let off_ink = |d: &&Arc<Drawn>| !inked.contains(d.mark.item());
                uninked = (frame.layers.iter())
                    .map(|l| l.iter().filter(off_ink).cloned().collect())
                    .collect();
                uninked.iter().map(Vec::as_slice).collect()
            };
            let layer = groups::Layer {
                layers: &layers,
                size,
                options,
                clock,
                roles: &frame.roles,
                packs: &frame.packs,
                canonical: false,
                base: None,
                keep: false,
                planted: planted.and_then(Planted::composed),
                guard: frame.guard.as_ref(),
                other: None,
                page: frame.page.as_deref(),
                ground: true,
            };
            let mut v = vello.lock().unwrap_or_else(|e| e.into_inner());
            let g = self
                .groups
                .get_or_insert_with(|| Arc::new(Mutex::new(Groups::new(&device.device))));
            let done = g
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .compose(device, &mut v, &layer)
                .map(|(done, ..)| done);
            (g.clone(), done)
        });
        // #464: a printed frame draws its base and each ink's coverage into the stage, and the
        // finish prints them into the target.
        let printing = frame.print.clone();
        let wants_linear = taps.wants_linear();
        let stage = printing.as_ref().map(|p| {
            let kept = self.stage.take().and_then(|s| Arc::try_unwrap(s).ok());
            let s = Arc::new(crate::print2d::Stage::ensure(
                kept,
                &device.device,
                FORMAT,
                size,
                p.print.separations.len(),
                wants_linear,
            ));
            self.stage = Some(s.clone());
            s
        });
        let indexer = self
            .indexer
            .get_or_insert_with(|| {
                Arc::new(Mutex::new(crate::indexed::Indexer::new(&device.device)))
            })
            .clone();
        Box::new(move |encoder| {
            let base = stage.as_ref().map_or(&target, |s| &s.source.1);
            // Each ink's coverage first, each Vello GPU draw on its own encoder and submit, since
            // its uploads land before any encoder that shares its buffers runs (#430).
            let mut inks = Ok(());
            let knocks = |item: &str| !inked.contains(item);
            let hidden = planted == Some(Planted::PrintsHiddenCoverage);
            if let (Some(p), Some(s)) = (&printing, &stage) {
                for (k, items) in p.inks.iter().enumerate() {
                    let mut own = dev.create_command_encoder(&Default::default());
                    let mut v = vello.lock().unwrap_or_else(|e| e.into_inner());
                    let (cov, marks) = (&s.covs[k].1, frame.marks());
                    inks = inks.and(if hidden {
                        let marks = marks.filter(|d| items.contains(d.mark.item()));
                        v.draw(&dev, &queue, &mut own, marks, size, cov, options)
                    } else {
                        let marks = marks
                            .filter(|d| items.contains(d.mark.item()) || knocks(d.mark.item()));
                        v.coverage(&dev, &queue, &mut own, marks, &knocks, size, cov, options)
                    });
                    drop(v);
                    queue.submit([own.finish()]);
                }
            }
            let drawn = match (groups, &frame.indexed) {
                // #464: an indexed look draws its marks through the index operator.
                (_, Some(f)) => {
                    let mut ix = indexer.lock().unwrap_or_else(|e| e.into_inner());
                    ix.record(&dev, encoder, f, base, FORMAT, &taps.indices);
                    Ok(())
                }
                (Some((g, done)), None) => done.map(|done| {
                    let mut g = g.lock().unwrap_or_else(|e| e.into_inner());
                    g.finish(&dev, encoder, &done, base, FORMAT, false);
                }),
                (None, None) => vello.lock().unwrap_or_else(|e| e.into_inner()).draw(
                    &dev,
                    &queue,
                    encoder,
                    frame.marks().filter(|d| !inked.contains(d.mark.item())),
                    size,
                    base,
                    options,
                ),
            };
            let drawn = drawn.and(inks).map_err(Refusal::from);
            if let (Ok(()), Some(p), Some(s)) = (&drawn, &printing, &stage) {
                s.record(&dev, encoder, p, &target, FORMAT, wants_linear);
                if let Some((t, _)) = s.linear.as_ref().filter(|_| wants_linear) {
                    *taps.linear.lock().unwrap_or_else(|e| e.into_inner()) =
                        Some((t.clone(), size));
                }
            }
            if ends {
                vello
                    .lock()
                    .unwrap_or_else(|e| e.into_inner())
                    .frame_ended();
            }
            drawn
        })
    }
}

impl RenderModule for Module2 {
    fn name(&self) -> &'static str {
        "marks2d.vello_gpu"
    }

    fn declared(&self) -> Vec<&'static str> {
        vec!["renderer:vello_gpu"]
    }

    fn passes(&self) -> Vec<Pass> {
        vec![Pass {
            name: "vello2d".into(),
            place: "geometry",
            order: 0,
            reads: Vec::new(),
            writes: vec!["slot"],
            keeps: Vec::new(),
            resolution: Resolution::Full,
            ns_per_px: 0.02,
            determinism: Determinism::SameMachine,
        }]
    }

    fn build(&mut self, device: &Device) -> Result<(), String> {
        self.vello = Some(Arc::new(Mutex::new(Vello2d::new(&device.device, FORMAT))));
        self.built = Some(device.epoch);
        Ok(())
    }

    fn built_on(&self) -> Option<u64> {
        self.built
    }

    fn layers(&mut self, device: &Device, target: &Target) -> Vec<(String, Job)> {
        let Some(vello) = self.vello.clone() else {
            return Vec::new();
        };
        let frame = self.marks.lock().unwrap_or_else(|e| e.into_inner()).clone();
        let (options, planted) = (self.options, self.planted);
        let (error, encoded) = (self.error.clone(), self.encoded.clone());
        // #2742: what the looks' groups submit as they compose is timed on the GPU.
        let _timed = encoded.as_ref().map(|e| e.spans.arm());
        let size = target.size;
        // #468: what the frame's draws encode, a composited group's included, from Vello GPU's
        // count before them to its count once the job has drawn.
        let before = vello.lock().unwrap_or_else(|e| e.into_inner()).fills();
        let fills = {
            let vello = vello.clone();
            move || vello.lock().unwrap_or_else(|e| e.into_inner()).fills() - before
        };
        // #269: a film's grid images timed as it asks, and what they did handed over.
        if let Some(enc) = &encoded {
            let mut v = vello.lock().unwrap_or_else(|e| e.into_inner());
            v.time_grids(&device.device, &device.queue, enc.grid_timings);
        }
        let grids = vello.clone();
        let Some(mix) = frame.mix.clone() else {
            let draw = self.painter.draw(
                device,
                &vello,
                frame,
                target.view.clone(),
                size,
                options,
                planted,
                self.taps.clone(),
            );
            let job: Job = Box::new(move |encoder| {
                let drawn = draw(encoder);
                if let Some(enc) = &encoded {
                    *enc.at.lock().unwrap_or_else(|e| e.into_inner()) =
                        Some((Instant::now(), fills()));
                    let did = grids.lock().unwrap_or_else(|e| e.into_inner()).grid_frame();
                    *enc.grids.lock().unwrap_or_else(|e| e.into_inner()) = Some(did);
                }
                *error.lock().unwrap_or_else(|e| e.into_inner()) = drawn.err();
            });
            return vec![("vello2d".into(), job)];
        };
        // #462: each look the frame mixes draws whole into its own target, then the composite
        // mixes them into the slot.
        let looks = 1 + mix.frames.len();
        // Each look's target at the size it draws at: the frame's, or (#463) its crop's.
        let sizes: Vec<[u32; 2]> = std::iter::once(size)
            .chain(mix.frames.iter().map(|(_, c)| c.unwrap_or(size)))
            .collect();
        self.targets.truncate(looks);
        for (j, at) in sizes.iter().enumerate() {
            let fits = self
                .targets
                .get(j)
                .is_some_and(|(t, _)| t.width() == at[0] && t.height() == at[1]);
            if !fits {
                let t = crate::regions::scratch(&device.device, *at, "look.regions render");
                let v = t.counted_view(&Default::default());
                if j < self.targets.len() {
                    self.targets[j] = (t, v);
                } else {
                    self.targets.push((t, v));
                }
            }
        }
        self.mixed.resize_with(mix.frames.len(), Painter::default);
        let mut draws = vec![self.painter.draw(
            device,
            &vello,
            frame,
            self.targets[0].1.clone(),
            size,
            options,
            planted,
            self.taps.clone(),
        )];
        for (j, (f, _)) in mix.frames.iter().enumerate() {
            draws.push(self.mixed[j].draw(
                device,
                &vello,
                f.clone(),
                self.targets[j + 1].1.clone(),
                sizes[j + 1],
                options,
                planted,
                crate::print2d::Taps::default(),
            ));
        }
        let views: Vec<wgpu::TextureView> = self.targets[..looks]
            .iter()
            .map(|(_, v)| v.clone())
            .collect();
        let (dev, queue) = (device.device.clone(), device.queue.clone());
        let composite = self.composite.clone();
        let slot = target.view.clone();
        let job: Job = Box::new(move |encoder| {
            // #463: the frame's GPU time runs from its first look's submit, so the looks drawn
            // and submitted here count in it, not the composite alone.
            let begun = Instant::now();
            // Each look on its own encoder and submit: their draws share Vello GPU's buffers.
            let mut drawn = Ok(());
            for d in draws {
                let mut own = dev.create_command_encoder(&Default::default());
                drawn = drawn.and(d(&mut own));
                queue.submit([own.finish()]);
            }
            let refs: Vec<&wgpu::TextureView> = views.iter().collect();
            composite.lock().unwrap_or_else(|e| e.into_inner()).record(
                &dev,
                encoder,
                &mix.mix,
                &refs,
                crate::regions::Depth::None,
                &slot,
                None,
            );
            if let Some(enc) = &encoded {
                *enc.at.lock().unwrap_or_else(|e| e.into_inner()) = Some((begun, fills()));
            }
            *error.lock().unwrap_or_else(|e| e.into_inner()) = drawn.err();
        });
        vec![("vello2d".into(), job)]
    }
}

/// Where a 2D surface's last frame leaves Vello GPU's refusal, if it refused.
pub(crate) type LastRefusal = Arc<Mutex<Option<Refusal>>>;

/// A 2D layer's GPU surface: a view of [`Module2`] on the render thread, its UI side watched for
/// GPUI's surface reports; with `encoded`, when each frame's Vello GPU passes were encoded (#417).
pub(crate) fn open2(
    app: &App,
    marks: Marks2,
    size: [u32; 2],
    encoded: Option<crate::film::Encoded>,
    taps: crate::print2d::Taps,
) -> Result<(deep_gpu::view::Ui, LastRefusal), Refusal> {
    let error = Arc::new(Mutex::new(None));
    let module = Module2 {
        marks,
        painter: Painter::default(),
        mixed: Vec::new(),
        planted: app.planted,
        vello: None,
        built: None,
        options: options_of(app.planted),
        error: error.clone(),
        encoded,
        taps,
        targets: Vec::new(),
        composite: Default::default(),
    };
    let path = app.decision.path;
    let ui = app
        .worker
        .run(move |state| -> Result<deep_gpu::view::Ui, String> {
            let config = Config {
                path,
                slots: 3,
                size,
                upload_bytes_per_frame: 64 << 20,
            };
            let view = View::new(state.gpu.clone(), config, Box::new(module), Pool::new(1))?;
            let ui = view.ui();
            state.view2d = Some(view);
            Ok(ui)
        })
        .map_err(|e| Refusal::new("no_session", e))?;
    crate::window::watch(&ui);
    Ok((ui, error))
}

/// One frame of the 2D surface rendered, waited for off the UI thread: its slot and the render
/// side's part of the handoff.
pub(crate) fn render2(app: &App, n: u64) -> Result<(usize, Duration), Refusal> {
    app.worker
        .run(move |state| -> Result<(usize, Duration), String> {
            let view = state.view2d.as_mut().ok_or("no 2D surface")?;
            let mut waits = 0;
            let drawn = loop {
                if let Some(d) = view.render(n)? {
                    break d;
                }
                view.wait_free(&mut waits)?;
            };
            view.wait_done(drawn.slot);
            let handoff = view
                .times(drawn.slot)
                .map_or(Duration::ZERO, |t| t.handoff());
            Ok((drawn.slot, handoff))
        })
        .map_err(|e| Refusal::new("render_failed", e))
}

pub(crate) fn close2(app: &mut App, ui: &deep_gpu::view::Ui) {
    crate::window::unwatch(ui);
    if let Some(win) = app.window.as_ref() {
        let mut p = win.paint.borrow_mut();
        p.ui = None;
        p.pictures = Default::default();
        p.card = None;
    }
    app.worker.run(|state| state.view2d = None);
}

/// The window shows the frame `n` the 2D surface rendered, presenting until it does.
pub(crate) fn show(app: &mut App, n: u64) -> Result<(), Refusal> {
    let started = Instant::now();
    loop {
        let win = app.window.as_ref().expect("opened");
        win.present(&mut app.cx);
        if win.paint.borrow().shown == Some(n) {
            return Ok(());
        }
        if started.elapsed() > Duration::from_secs(10) {
            return Err(Refusal::new(
                "not_shown",
                "the window never showed the 2D surface",
            ));
        }
        std::thread::sleep(Duration::from_millis(2));
    }
}
