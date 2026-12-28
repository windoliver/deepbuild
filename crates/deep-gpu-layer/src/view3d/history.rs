//! Frame history in `view3d` (#173; tests/acceptance/173/README.md: Assumed surfaces): the
//! call's frame cap, stalls, scrubs and your hand's orbit; and, per frame, the window's plan, its
//! grid frames drawn through the session (each at its own step, jittered by it, into its layer;
//! the frame at t resolving the window into the slot) and the frame's report.

use std::sync::Arc;

use deep_canvas_scene3d::history::{
    self as rules, Entry, Grid, History, Mode, Move, Plan, Schedule,
};
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::Scene;
use deep_scene3d_render::history::Frame;
use deep_scene3d_render::surface::Surface;

use crate::refusal::Refusal;
use crate::session3::{self, Drawn, Opened};
use crate::view3d_args::Inputs;
use crate::view3d_reply::Shows;
use crate::{App, Planted};

/// The scene at a grid step's time, as the session evaluates it.
pub(super) type FrameAt<'a> = dyn FnMut(&mut App, i64) -> Result<Arc<Scene>, Refusal> + 'a;

/// How a frame was reached.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Reach {
    Open,
    Next,
    Seek,
    Scrub,
    Release,
}

/// The report of a frame drawn without history: at its own t.
pub(super) fn plain(t: i64) -> Shows {
    Shows {
        mode: "none",
        shows: t,
        window: Vec::new(),
        rendered: Vec::new(),
    }
}

/// A frame's 128-bit pixel hash on the GPU (#1897's), as 32 hex digits, of its BGRA `bytes`.
pub(super) fn hash128(app: &mut App, bgra: &[u8], size: [u32; 2]) -> Result<String, Refusal> {
    use deep_gpu::pixel_hash::{Format, PixelHash};
    let rgba: Vec<u8> = bgra
        .as_chunks::<4>()
        .0
        .iter()
        .flat_map(|p| [p[2], p[1], p[0], p[3]])
        .collect();
    let sums = app
        .worker
        .call(move |state| {
            let d = state.gpu.device();
            PixelHash::new(&d.device, Default::default()).sums(
                &d.device,
                &d.queue,
                &rgba,
                size,
                Format::Rgba8,
            )
        })
        .map_err(|e| Refusal::new("render_thread", e))?;
    Ok(sums.iter().map(|b| format!("{b:02x}")).collect())
}

/// The frames a call draws, in order, with how each was reached: `frames` of them from `from`,
/// counting the display frames a stall misses (drawn by no one) and a scrub's; each seek jumps
/// once; after a scrub's frames, the one let go on draws and play goes on from it.
pub(super) fn order(
    from: u64,
    frames: u64,
    seeks: &[(u64, u64)],
    inputs: &Inputs,
    fps: u64,
) -> Vec<(u64, Reach)> {
    let mut seeks = seeks.to_vec();
    let mut scrubs = inputs.scrubs.clone();
    let mut budget = frames;
    let mut out = Vec::with_capacity(frames as usize);
    let mut next = (from, Reach::Open);
    while budget > 0 {
        out.push(next);
        budget -= 1;
        let mut last = next.0;
        if let Some(k) = scrubs.iter().position(|s| s.0 == last) {
            let (_, through, release) = scrubs.remove(k);
            for f in through {
                if budget == 0 {
                    return out;
                }
                out.push((f, Reach::Scrub));
                budget -= 1;
            }
            if budget == 0 {
                return out;
            }
            out.push((release, Reach::Release));
            budget -= 1;
            last = release;
        }
        next = match seeks.first().filter(|s| s.0 == last) {
            Some(_) => (seeks.remove(0).1, Reach::Seek),
            None => {
                // The display frames n + k with 1000 k < ms × fps are missed.
                let missed = inputs
                    .stalls
                    .iter()
                    .find(|s| s.0 == last)
                    .map_or(0, |s| {
                        (1..).take_while(|k| 1000 * k < s.1 * fps).count() as u64
                    })
                    .min(budget);
                budget -= missed;
                (last + 1 + missed, Reach::Next)
            }
        };
    }
    out
}

/// Your hand's turn at frame `n`: its entry for `n`, or, at the open, its last before it.
pub(super) fn hand(inputs: &Inputs, n: u64, from: u64, now: f64) -> f64 {
    inputs
        .cameras
        .iter()
        .rfind(|(f, _)| *f == n || (n == from && *f < n))
        .map_or(now, |(_, a)| *a)
}

/// A view's frame history over one call.
pub(super) struct Run {
    look: History,
    grid: Grid,
    schedule: Schedule,
    /// Your hand's turn as the last frame drew.
    hand: Option<f64>,
    /// The frame shown, for a display refresh that shows its grid step again.
    last: Option<Drawn>,
    /// The render scale its window's frames drew at, while one has.
    pub drew: Option<f64>,
    rests: bool,
}

impl Run {
    /// The view's history under `look`, on the grid at its frame `cap` (the display's refresh
    /// under the planted `grid_at_refresh`); `None` when the look keeps none.
    pub fn of(
        look: &Look3,
        cap: Option<u64>,
        fps: u64,
        planted: Option<Planted>,
    ) -> Result<Option<Run>, Refusal> {
        if !look.history.on() {
            return Ok(None);
        }
        let cap = match planted {
            Some(Planted::GridAtRefresh) => fps,
            _ => cap.unwrap_or(fps),
        };
        let grid = Grid::of(&look.history, cap as u32, None, 0)
            .map_err(|e| Refusal::new("bad_input", e))?;
        let past = u32::from(planted == Some(Planted::KeepsFramePastWindow));
        Ok(Some(Run {
            look: look.history.clone(),
            grid,
            schedule: Schedule::new(look.history.window, past),
            hand: None,
            last: None,
            drew: None,
            rests: planted != Some(Planted::Named(session3::KEEPS_WINDOW_AT_REST)),
        }))
    }

    /// The grid step `k` that shows at `t`, and how the frame there is drawn after `reach`, your
    /// hand at `azimuth`: at rest (`still` says whether the scene at a step draws as the one a
    /// step before does) history drops.
    pub fn plan(
        &mut self,
        t: i64,
        reach: Reach,
        azimuth: f64,
        still: &mut dyn FnMut(i64, i64) -> Result<bool, Refusal>,
    ) -> Result<(i64, Plan), Refusal> {
        let k = self.grid.index(t);
        let how = match reach {
            Reach::Scrub => Move::Scrub,
            Reach::Open | Reach::Seek | Reach::Release => Move::Jump,
            Reach::Next if self.hand.is_some_and(|h| h != azimuth) => Move::Hand,
            Reach::Next if self.rests && still(self.grid.at(k), self.grid.step)? => Move::Rest,
            Reach::Next => Move::Play,
        };
        self.hand = Some(azimuth);
        Ok((k, self.schedule.next(k, how)))
    }

    /// The frame's report: what drew it, the grid time it shows, the window's grid times it
    /// resolved and those it rendered.
    pub fn report(&self, t: i64, k: i64, plan: &Plan) -> Shows {
        let at = |es: &mut dyn Iterator<Item = &Entry>| -> Vec<i64> {
            es.map(|e| self.grid.at(e.k)).collect()
        };
        let mode = match self.look.mode {
            Mode::Upscale => "upscale",
            _ => "antialias",
        };
        match plan {
            Plan::Plain => plain(t),
            Plan::Same => Shows {
                mode,
                shows: self.grid.at(k),
                window: at(&mut self.schedule.entries()),
                rendered: Vec::new(),
            },
            Plan::Window { render, resolve } => Shows {
                mode,
                shows: self.grid.at(k),
                window: at(&mut resolve.iter()),
                rendered: at(&mut render.iter()),
            },
        }
    }

    /// Draws a plan that draws through the window: its grid frames in order, each `frame_at`
    /// its own step, the last resolving the window into the slot; the same step again shows
    /// the frame drawn last.
    #[allow(clippy::too_many_arguments)]
    pub fn draw(
        &mut self,
        app: &mut App,
        opened: &Opened,
        look: &Look3,
        n: u64,
        plan: &Plan,
        base: Surface,
        frame_at: &mut FrameAt,
        read: (bool, bool),
    ) -> Result<Drawn, Refusal> {
        let (render, resolve) = match plan {
            Plan::Window { render, resolve } => (render, resolve),
            _ => {
                return self
                    .last
                    .clone()
                    .ok_or_else(|| Refusal::new("render_failed", "no frame drawn to show again"));
            }
        };
        let scale = match self.look.mode {
            Mode::Upscale => self.look.scale,
            _ => base.scale,
        };
        let surface = Surface { scale, ..base };
        let mut drawn = None;
        for (i, e) in render.iter().enumerate() {
            let last = i + 1 == render.len();
            let scene = frame_at(app, self.grid.at(e.k))?;
            let frame = Frame {
                layer: e.layer,
                layers: self.schedule.layers(),
                step: e.k,
                jitter: rules::jitter(e.k),
                resolve: last.then(|| (self.look.clone(), resolve.clone())),
            };
            session3::history(app, Some(frame), surface, scene.size)?;
            let d = session3::draw(
                app,
                opened,
                scene,
                look.clone(),
                n,
                0,
                last && read.0,
                last && read.1,
            )?;
            if last {
                drawn = Some(d);
            } else {
                // Passed over, so its slot frees for the next.
                let _ = opened.ui.latch();
            }
        }
        session3::history(app, None, base, [0, 0])?;
        let d = drawn
            .ok_or_else(|| Refusal::new("render_failed", "a window plan renders its frame"))?;
        self.drew = Some(scale);
        self.last = Some(d.clone());
        Ok(d)
    }

    /// The upscale its window's frames drew through, `None` while none has: temporal below
    /// scale 1.
    pub fn surface(&self) -> Option<(f64, &'static str)> {
        self.drew
            .map(|s| (s, if s < 1.0 { "temporal" } else { "none" }))
    }
}
