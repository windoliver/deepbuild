//! The meter and the degrade ladder (issue #379; canvas primitives: Meter and degrade ladder). A
//! frame's GPU time is the time its passes cover, each pass charged only the part of its interval
//! after every earlier pass's ends; each writer layer keeps a 120-frame ring of its charges and a
//! ladder that steps it, and only it, down after 30 consecutive frames over its class's frame
//! limit and back up 120 frames after the view changes. The app keeps one more ring and count
//! (issue #777): every window's frames summed against one budget, which steps down only the
//! writer that cost the most while the app was over it. Nothing here allocates per frame.

use deep_canvas::budget::Limits;

/// The ladder, top to bottom: the climb rungs above the class's base (the last listed is climbed
/// first), the base, then the run-time rungs in the order they're taken.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Rung {
    Shadows2x,
    FullResEffects,
    Samples4Moving,
    Scale1Moving,
    Base,
    EffectsOff,
    LodDown,
    InternalScaleDown,
    Hz30,
    Freeze,
    Placeholder,
}

pub const LADDER: [Rung; 11] = [
    Rung::Shadows2x,
    Rung::FullResEffects,
    Rung::Samples4Moving,
    Rung::Scale1Moving,
    Rung::Base,
    Rung::EffectsOff,
    Rung::LodDown,
    Rung::InternalScaleDown,
    Rung::Hz30,
    Rung::Freeze,
    Rung::Placeholder,
];

pub fn placeholder_picture(size: [u32; 2]) -> Vec<u8> {
    let (w, h) = (size[0] as usize, size[1] as usize);
    let mut bgra = vec![0; w * h * 4];
    for (i, px) in bgra.as_chunks_mut::<4>().0.iter_mut().enumerate() {
        let (x, y) = (i % w, i / w);
        let grey = if (x + y) / 16 % 2 == 0 { 96 } else { 148 };
        px.copy_from_slice(&[grey, grey, grey, 255]);
    }
    bgra
}

impl Rung {
    pub fn name(self) -> &'static str {
        match self {
            Rung::Shadows2x => "shadows_2x",
            Rung::FullResEffects => "full_res_effects",
            Rung::Samples4Moving => "samples_4_moving",
            Rung::Scale1Moving => "scale_1_moving",
            Rung::Base => "base",
            Rung::EffectsOff => "effects_off",
            Rung::LodDown => "lod_down",
            Rung::InternalScaleDown => "internal_scale_down",
            Rung::Hz30 => "30hz",
            Rung::Freeze => "freeze",
            Rung::Placeholder => "placeholder",
        }
    }

    pub fn parse(name: &str) -> Option<Rung> {
        LADDER.into_iter().find(|r| r.name() == name)
    }

    fn index(self) -> usize {
        self as usize
    }

    /// One rung down, or none past the last.
    fn down(self) -> Option<Rung> {
        LADDER.get(self.index() + 1).copied()
    }

    /// One rung up, or none past the top of the climb.
    fn up(self) -> Option<Rung> {
        self.index().checked_sub(1).map(|i| LADDER[i])
    }

    pub fn effects(self) -> bool {
        self < Rung::EffectsOff
    }

    pub fn lod_down(self) -> bool {
        self >= Rung::LodDown
    }

    /// The internal scale at this rung over the class's base scale, never below 0.5: the climb
    /// draws at 1 while moving, and from its 4-samples rung up at 2, four samples a pixel (#425).
    pub fn scale(self, base: f64) -> f64 {
        if self <= Rung::Samples4Moving {
            2.0
        } else if self < Rung::Base {
            1.0
        } else if self >= Rung::InternalScaleDown {
            (base * 0.5).max(SCALE_FLOOR)
        } else {
            base
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Reason {
    Initial,
    Headroom,
    FrameHealth,
    Battery,
    You,
    /// A build failed for memory, or the device is lost and won't come back (#1413); and the
    /// view's return once it does.
    OutOfMemory,
    DeviceLost,
    Reopened,
}

impl Reason {
    pub fn name(self) -> &'static str {
        match self {
            Reason::Initial => "initial",
            Reason::Headroom => "headroom",
            Reason::FrameHealth => "frame_health",
            Reason::Battery => "battery",
            Reason::You => "you",
            Reason::OutOfMemory => "out_of_memory",
            Reason::DeviceLost => "device_lost",
            Reason::Reopened => "reopened",
        }
    }
}

/// Consecutive presented frames over the limit that step a layer down.
pub const DOWN_AFTER: u32 = 30;
/// Consecutive frames under it, once climbing is allowed, that step it up.
pub const UP_AFTER: u32 = 120;
/// Below this battery level, discharging, the ladder steps down once and stops climbing.
pub const LOW_BATTERY: f64 = 30.0;
pub const RING: usize = 120;
/// The most passes one frame's meter reads.
pub const MAX_PASSES: usize = 64;

/// One ladder change: from (none for the first), to, and why.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Step {
    pub from: Option<Rung>,
    pub to: Rung,
    pub reason: Reason,
}

/// The wrong ladders, each reachable only through a binary's `--planted`.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Planted {
    /// Steps on the first slow frame.
    pub steps_on_first_slow_frame: bool,
    /// Steps two rungs at a time.
    pub skips_a_rung: bool,
    /// Budgets each window alone: the app is over only when one window's frame is.
    pub budgets_each_window: bool,
    /// Steps down the main window's costliest writer, whichever window the costly one is in.
    pub steps_main_window: bool,
    /// #425: a climbed rung is kept whatever the frames after it charge.
    pub climb_never_steps_down: bool,
    /// #425: a frame-health drop climbs again after 120 frames of headroom, view changed or not.
    pub reclimbs_without_view_change: bool,
}

/// One writer layer's ladder: the degrade level, a transition table stepped frame by frame.
#[derive(Clone, Debug)]
pub struct Ladder {
    rung: Rung,
    /// The climb rungs that apply to this layer (#425): one whose memory wouldn't fit its class's
    /// cap is skipped.
    skips: [bool; LADDER.len()],
    reason: Reason,
    over: u32,
    under: u32,
    /// The last frame-health drop's rung: nothing above it climbs until the view changes or you do.
    held: Option<Rung>,
    battery_low: bool,
    planted: Planted,
}

impl Ladder {
    /// A layer's ladder at its class's base, and its first change.
    pub fn new(planted: Planted) -> (Ladder, Step) {
        let ladder = Ladder {
            rung: Rung::Base,
            skips: [false; LADDER.len()],
            reason: Reason::Initial,
            over: 0,
            under: 0,
            held: None,
            battery_low: false,
            planted,
        };
        let step = Step {
            from: None,
            to: Rung::Base,
            reason: Reason::Initial,
        };
        (ladder, step)
    }

    pub fn rung(&self) -> Rung {
        self.rung
    }

    /// The rungs that don't apply to this layer, which the ladder steps over both ways.
    pub fn skip(&mut self, rungs: &[Rung]) {
        self.skips = [false; LADDER.len()];
        for r in rungs.iter().filter(|r| **r != Rung::Base) {
            self.skips[r.index()] = true;
        }
    }

    /// The next rung up that applies, or none past the top of the climb.
    fn up(&self) -> Option<Rung> {
        let mut at = self.rung.up()?;
        while self.skips[at.index()] {
            at = at.up()?;
        }
        Some(at)
    }

    pub fn reason(&self) -> Reason {
        self.reason
    }

    fn go(&mut self, to: Rung, reason: Reason) -> Option<Step> {
        if to == self.rung {
            return None;
        }
        let step = Step {
            from: Some(self.rung),
            to,
            reason,
        };
        self.rung = to;
        self.reason = reason;
        self.over = 0;
        self.under = 0;
        Some(step)
    }

    fn below(&self, rungs: usize) -> Option<Rung> {
        let mut at = self.rung;
        for _ in 0..rungs {
            at = at.down()?;
            // A climb rung that doesn't apply is stepped over going down too.
            while self.skips[at.index()] {
                at = at.down()?;
            }
        }
        Some(at)
    }

    /// One presented frame's charges against the layer's share, its class's frame limits: a
    /// step down after 30 consecutive frames over, a climb after 120 under once allowed; above
    /// the class's base only frames with headroom, at most half of each limit, count toward the
    /// climb (#425), and only while the app's whole frame has that headroom too (`app_room`):
    /// the machine's, not one writer's. While the app is over its budget (`app_over`) nothing
    /// climbs.
    pub fn frame(
        &mut self,
        gpu_ms: f64,
        cpu_ms: f64,
        limits: &Limits,
        app_over: bool,
        app_room: bool,
    ) -> Option<Step> {
        let over =
            limits.gpu_ms.is_some_and(|l| gpu_ms > l) || limits.cpu_ms.is_some_and(|l| cpu_ms > l);
        if over {
            self.over += 1;
            self.under = 0;
            let after = if self.planted.steps_on_first_slow_frame {
                1
            } else {
                DOWN_AFTER
            };
            if self.over >= after {
                return self.health_step();
            }
            return None;
        }
        self.over = 0;
        let headroom = app_room
            && limits.gpu_ms.is_some_and(|l| gpu_ms <= l / 2.0)
            && limits.cpu_ms.is_none_or(|l| cpu_ms <= l / 2.0);
        if app_over || (self.rung <= Rung::Base && !headroom) {
            self.under = 0;
            return None;
        }
        if self.climbs() {
            self.under += 1;
            if self.under >= UP_AFTER {
                let to = self.up()?;
                return self.go(to, Reason::Headroom);
            }
        }
        None
    }

    /// A step down for frame health: one rung (two on the planted ladder), held until the view
    /// changes. The app budget takes it for its costly writer.
    pub fn health_step(&mut self) -> Option<Step> {
        if self.planted.climb_never_steps_down && self.rung < Rung::Base {
            return None;
        }
        let rungs = if self.planted.skips_a_rung { 2 } else { 1 };
        let to = self.below(rungs).or_else(|| self.below(1))?;
        let step = self.go(to, Reason::FrameHealth);
        self.held = Some(self.rung);
        step
    }

    /// Whether the rung may be climbed now: not on a low battery, not held by you, and never past a
    /// frame-health drop's rung until the view changes; a battery drop climbs back on a still view.
    fn climbs(&self) -> bool {
        let held = self
            .held
            .filter(|_| !self.planted.reclimbs_without_view_change);
        self.up().is_some_and(|to| held.is_none_or(|h| to >= h))
            && !self.battery_low
            && !matches!(
                self.reason,
                Reason::You | Reason::OutOfMemory | Reason::DeviceLost
            )
    }

    /// The view changed during this frame: climbing may start, counted from the next frame.
    pub fn view_changed(&mut self) {
        self.held = None;
        self.under = 0;
    }

    /// A battery reading: falling below 30% while discharging steps one rung down and stops
    /// climbing until it's back.
    pub fn battery(&mut self, percent: f64, discharging: bool) -> Option<Step> {
        let low = discharging && percent < LOW_BATTERY;
        let was = std::mem::replace(&mut self.battery_low, low);
        if low && !was {
            let to = self.below(1)?;
            return self.go(to, Reason::Battery);
        }
        None
    }

    /// A failure sets the rung (#1413): the placeholder for a build out of memory or a device
    /// that won't come back, held and never climbed; the class's base once the device is back.
    pub fn fail(&mut self, to: Rung, reason: Reason) -> Option<Step> {
        self.held = None;
        self.go(to, reason)
    }

    /// You set the rung.
    pub fn set(&mut self, to: Rung) -> Option<Step> {
        self.held = None;
        self.go(to, Reason::You)
    }

    /// One rung down for `reason`, whatever this layer's own frames say: the planted ladder that
    /// steps every writer when one steps.
    pub fn step_down(&mut self, reason: Reason) -> Option<Step> {
        let to = self.below(1)?;
        self.go(to, reason)
    }
}

/// A frame's GPU time: the length of the union of its passes' intervals.
pub fn covered(intervals: &[[f64; 2]]) -> f64 {
    let mut total = 0.0;
    let mut few = [[0.0f64; 2]; MAX_PASSES];
    let mut many = Vec::new();
    let s = match few.get_mut(..intervals.len()) {
        Some(s) => s,
        None => {
            many.resize(intervals.len(), [0.0; 2]);
            &mut many[..]
        }
    };
    s.copy_from_slice(intervals);
    // Unstable: the stable sort allocates.
    s.sort_unstable_by(|a, b| a[0].total_cmp(&b[0]));
    let (mut start, mut end) = (f64::NEG_INFINITY, f64::NEG_INFINITY);
    for &[a, b] in s.iter().filter(|[a, b]| b > a) {
        if a > end {
            if end > start {
                total += end - start;
            }
            start = a;
            end = b;
        } else {
            end = end.max(b);
        }
    }
    if end > start {
        total += end - start;
    }
    total
}

/// Each pass's charge, in submission order: the part of its interval after every earlier pass's
/// interval ends.
pub fn charges(intervals: &[[f64; 2]], out: &mut [f64]) {
    let mut latest = f64::NEG_INFINITY;
    for (i, &[a, b]) in intervals.iter().enumerate() {
        out[i] = (b - a.max(latest)).max(0.0);
        latest = latest.max(b);
    }
}

/// The newest 120 frames' charged GPU ms, oldest first when read.
#[derive(Clone, Debug)]
pub struct Ring {
    values: [f64; RING],
    next: usize,
    len: usize,
}

impl Default for Ring {
    fn default() -> Self {
        Ring {
            values: [0.0; RING],
            next: 0,
            len: 0,
        }
    }
}

impl Ring {
    pub fn push(&mut self, ms: f64) {
        self.values[self.next] = ms;
        self.next = (self.next + 1) % RING;
        self.len = (self.len + 1).min(RING);
    }

    pub fn oldest_first(&self) -> impl Iterator<Item = f64> + '_ {
        let start = (self.next + RING - self.len) % RING;
        (0..self.len).map(move |i| self.values[(start + i) % RING])
    }
}

/// The app's one GPU budget across every window, on any display: each frame's GPU time is every
/// window's views' charges summed, and after 30 consecutive frames over the limit the writer whose
/// charges were the most over those frames is the one to step down. No window has a budget of its
/// own.
#[derive(Clone, Debug)]
pub struct AppMeter {
    pub ring: Ring,
    over: u32,
    /// Each session's charges over the current run of frames over the limit, by session index.
    costs: Vec<f64>,
    /// The last frame's limit, and whether it was over.
    pub limit: Option<f64>,
    pub last_over: bool,
    /// Whether the last frame's total was at most half the limit: headroom to climb (#425).
    pub last_room: bool,
    planted: Planted,
}

impl AppMeter {
    pub fn new(planted: Planted) -> AppMeter {
        AppMeter {
            ring: Ring::default(),
            over: 0,
            costs: Vec::new(),
            limit: None,
            last_over: false,
            last_room: false,
            planted,
        }
    }

    /// A session opens: the next index.
    pub fn open(&mut self) {
        self.costs.push(0.0);
    }

    /// A session closes: what it cost leaves the count, so it can't be the one stepped.
    pub fn close(&mut self, session: usize) {
        if let Some(c) = self.costs.get_mut(session) {
            *c = 0.0;
        }
    }

    /// One app frame: `views` are each drawn view's (session, window, charged GPU ms) in every
    /// window, the main window 0. The session to step down, once 30 consecutive frames went over
    /// `limit`.
    pub fn frame<I>(&mut self, views: I, limit: Option<f64>) -> Option<usize>
    where
        I: Iterator<Item = (usize, usize, f64)> + Clone,
    {
        let total: f64 = views.clone().map(|(_, _, ms)| ms).sum();
        self.ring.push(total);
        self.limit = limit;
        let over = limit.is_some_and(|l| {
            if self.planted.budgets_each_window {
                views.clone().any(|(_, w, _)| {
                    let each: f64 = views.clone().filter(|v| v.1 == w).map(|v| v.2).sum();
                    each > l
                })
            } else {
                total > l
            }
        });
        self.last_over = over;
        self.last_room = limit.is_some_and(|l| total <= l / 2.0);
        if !over {
            self.restart();
            return None;
        }
        self.over += 1;
        for (s, w, ms) in views {
            if let Some(c) = self
                .costs
                .get_mut(s)
                .filter(|_| !(self.planted.steps_main_window && w != 0))
            {
                *c += ms;
            }
        }
        if self.over < DOWN_AFTER {
            return None;
        }
        let costly = self
            .costs
            .iter()
            .enumerate()
            .filter(|(_, c)| **c > 0.0)
            .max_by(|a, b| a.1.total_cmp(b.1))
            .map(|(s, _)| s);
        self.restart();
        costly
    }

    /// The count restarts after a rung change.
    pub fn restart(&mut self) {
        self.over = 0;
        self.costs.iter_mut().for_each(|c| *c = 0.0);
    }
}

/// A live 3D view's GPU memory estimated from its formats before it shows (GPU surface: "the
/// check's memory estimate counts the slots, the HDR slots and frame history"), in bytes: what
/// the view allocates, each part from the formats it's made in (#2189).
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Estimate {
    pub scale: f64,
    /// Frames in the history window, 0 without history.
    pub history: u32,
    pub slot_count: u32,
    pub slots: u64,
    pub hdr_slots: u64,
    /// The copy path's read-back buffer of each slot.
    pub read_back: u64,
    /// The renderer's targets at the internal scale, [`Shape::per_px`] each pixel.
    pub targets: u64,
    /// Below scale 1: the internal-size output and the full-size target between the upscale's
    /// two passes.
    pub upscale: u64,
    pub frame_history: u64,
    /// Effect targets at the internal scale.
    pub effects: u64,
    /// What the renderer holds whatever the internal scale, [`Shape::fixed`].
    pub scene: u64,
}

impl Estimate {
    pub fn bytes(&self) -> u64 {
        self.slots
            + self.hdr_slots
            + self.read_back
            + self.targets
            + self.upscale.max(self.frame_history)
            + self.effects
            + self.scene
    }
}

/// What a view's estimate is made of.
#[derive(Clone, Copy, Debug)]
pub struct Shape {
    pub size: [u32; 2],
    pub slots: u32,
    /// HDR output's slots (an XDR display); headless, none.
    pub hdr: bool,
    pub effects: bool,
    /// The copy path: each slot is read back through a buffer of its own.
    pub read_back: bool,
    /// The renderer's bytes for each pixel at the internal size: its targets, their stored
    /// samples and the cull's prepass depth and pyramid, and a mirror's own renderer's at half
    /// that size.
    pub per_px: f64,
    /// The renderer's bytes whatever the internal size: its glyph atlas, shadow maps and env
    /// cubes, and a mirror's own renderer's.
    pub fixed: u64,
    pub below_full: Below,
    pub at_the_floor: Below,
    pub display_depth: bool,
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Below {
    pub per_px: f64,
    pub fixed: u64,
}

/// The lowest internal scale and history window a live view may take.
pub const SCALE_FLOOR: f64 = 0.5;
pub const HISTORY_FLOOR: u32 = 2;
pub const SLOTS_FLOOR: u32 = 2;
const HISTORY_PX: u64 = 12;
const DEPTH_PX: u64 = 4;
/// The share of the cap a fit may estimate: the rest is left for buffers, pipelines and padding
/// the estimate doesn't itemize.
const FIT_SHARE: f64 = 0.95;

pub fn estimate(view: &Shape, scale: f64, history: u32) -> Estimate {
    let full = u64::from(view.size[0]) * u64::from(view.size[1]);
    let internal = (f64::from(view.size[0]) * scale).round().max(1.0) as u64
        * (f64::from(view.size[1]) * scale).round().max(1.0) as u64;
    let Below { per_px, fixed } = match scale {
        s if s <= SCALE_FLOOR => view.at_the_floor,
        s if s < 1.0 => view.below_full,
        _ => Below {
            per_px: view.per_px,
            fixed: view.fixed,
        },
    };
    let display_depth = u64::from(view.display_depth && history > 0) * full * DEPTH_PX;
    Estimate {
        scale,
        history,
        slot_count: view.slots,
        slots: u64::from(view.slots) * full * 4,
        hdr_slots: if view.hdr {
            u64::from(view.slots) * full * 8
        } else {
            0
        },
        read_back: if view.read_back {
            u64::from(view.slots)
                * u64::from(crate::surface::padded_row(view.size[0]))
                * u64::from(view.size[1])
        } else {
            0
        },
        targets: (internal as f64 * per_px).round() as u64,
        upscale: if scale != 1.0 {
            internal * 4 + full * 4
        } else {
            0
        },
        frame_history: u64::from(history) * internal * HISTORY_PX + display_depth,
        effects: if view.effects { internal * 8 } else { 0 },
        scene: fixed,
    }
}

/// The climb rungs that don't apply to a view whose base fit is `fit` (#425): the 4-samples rung
/// when its targets at scale 2 pass the class's cap, and shadow maps at twice their size when
/// the `shadow_extra` bytes they add do; per-writer memory caps are hard, so the climb steps
/// over them.
pub fn climb_skips(view: &Shape, fit: &Estimate, cap: u64, shadow_extra: u64) -> Vec<Rung> {
    let room = (cap as f64 * FIT_SHARE) as u64;
    let view = &Shape {
        slots: fit.slot_count,
        ..*view
    };
    let mut skips = Vec::new();
    if estimate(view, 2.0, fit.history).bytes() > room {
        skips.push(Rung::Samples4Moving);
    }
    if fit.bytes() + shadow_extra > room {
        skips.push(Rung::Shadows2x);
    }
    skips
}

/// The internal scale and history window that fit `cap`: the class's base scale first, then
/// shorter windows, then lower scales down to 0.5 with a 2-frame window, then 2 slots; past that,
/// the floor's estimate as the refusal.
pub fn fit(view: &Shape, base_scale: f64, history: u32, cap: u64) -> Result<Estimate, Estimate> {
    let windows: Vec<u32> = if history == 0 {
        vec![0]
    } else {
        (HISTORY_FLOOR.min(history)..=history).rev().collect()
    };
    let scales = [base_scale, 0.75, SCALE_FLOOR];
    let room = (cap as f64 * FIT_SHARE) as u64;
    for scale in scales.into_iter().filter(|s| *s <= base_scale) {
        for &w in &windows {
            let e = estimate(view, scale, w);
            if e.bytes() <= room {
                return Ok(e);
            }
        }
    }
    let fewest = Shape {
        slots: view.slots.min(SLOTS_FLOOR),
        ..*view
    };
    let floor = estimate(
        &fewest,
        SCALE_FLOOR.min(base_scale),
        *windows.last().expect("one window"),
    );
    match floor.bytes() <= room {
        true => Ok(floor),
        false => Err(floor),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use deep_canvas::budget::Class;

    const LIGHT: Below = Below {
        per_px: 16.0,
        fixed: 0,
    };

    #[test]
    fn a_full_screen_showpiece_fits_by_its_window_and_one_that_cant_is_refused() {
        let view = |size| Shape {
            size,
            slots: 3,
            hdr: false,
            effects: false,
            read_back: false,
            per_px: 16.0,
            fixed: 0,
            below_full: LIGHT,
            at_the_floor: LIGHT,
            display_depth: false,
        };
        let cap = Class::Showpiece.limits().gpu_bytes;
        // A 5K display: at 512 MB the reference Mac's 3456 × 2234 keeps an 8-frame window (#2234).
        let e = fit(&view([5120, 2880]), 0.5, 8, cap).unwrap();
        assert!(e.history >= 2 && e.history < 8 && e.bytes() < cap, "{e:?}");
        let refused = fit(&view([8192, 8192]), 0.5, 8, cap).unwrap_err();
        assert_eq!((refused.scale, refused.history), (0.5, 2));
        assert!(refused.slots > cap);
        let heavy = Shape {
            below_full: Below {
                per_px: 180.0,
                fixed: cap,
            },
            at_the_floor: Below {
                per_px: 180.0,
                fixed: 0,
            },
            ..view([3472, 2266])
        };
        let least = fit(&heavy, 0.75, 8, cap).expect("two slots leave room for what three do not");
        assert_eq!(
            (least.scale, least.slot_count, least.history),
            (0.5, 2, 2),
            "what it holds at the lowest scale decides, not what it holds above"
        );
    }

    fn run(
        ladder: &mut Ladder,
        frames: std::ops::RangeInclusive<u32>,
        ms: f64,
    ) -> Vec<(u32, Step)> {
        let l = Class::WorkProduct.limits();
        frames
            .filter_map(|f| ladder.frame(ms, 0.0, &l, false, false).map(|s| (f, s)))
            .collect()
    }

    #[test]
    fn thirty_frames_over_step_down_one_rung_and_the_count_restarts() {
        let (mut l, _) = Ladder::new(Planted::default());
        let steps = run(&mut l, 1..=75, 3.0);
        let at: Vec<(u32, Rung)> = steps.iter().map(|(f, s)| (*f, s.to)).collect();
        assert_eq!(at, vec![(30, Rung::EffectsOff), (60, Rung::LodDown)]);
        assert!(
            run(&mut l, 76..=700, 1.0).is_empty(),
            "no climb while the view is still"
        );
        l.view_changed();
        let up = run(&mut l, 701..=900, 1.0);
        assert_eq!(
            up.first().map(|(f, s)| (*f, s.to, s.reason)),
            Some((820, Rung::EffectsOff, Reason::Headroom))
        );
    }

    #[test]
    fn the_climb_steps_over_a_rung_that_does_not_fit_and_back_down_over_it() {
        let (mut l, _) = Ladder::new(Planted::default());
        l.skip(&[Rung::Samples4Moving]);
        let limits = Class::Showpiece.limits();
        let mut climbed = Vec::new();
        for f in 1..=240 {
            if let Some(s) = l.frame(5.0, 0.0, &limits, false, true) {
                climbed.push((f, s.to));
            }
        }
        assert_eq!(
            climbed,
            vec![(120, Rung::Scale1Moving), (240, Rung::FullResEffects)]
        );
        assert_eq!(l.health_step().map(|s| s.to), Some(Rung::Scale1Moving));
    }

    #[test]
    fn a_run_time_rung_that_does_not_apply_is_stepped_over_down_and_up() {
        let (mut l, _) = Ladder::new(Planted::default());
        l.skip(&[Rung::EffectsOff, Rung::LodDown]);
        let down: Vec<Rung> = run(&mut l, 1..=60, 3.0).iter().map(|s| s.1.to).collect();
        assert_eq!(down, vec![Rung::InternalScaleDown, Rung::Hz30]);
        l.view_changed();
        let up: Vec<Rung> = run(&mut l, 61..=400, 1.0).iter().map(|s| s.1.to).collect();
        assert_eq!(up, vec![Rung::InternalScaleDown, Rung::Base]);
    }

    #[test]
    fn one_slow_frame_moves_nothing() {
        let (mut l, _) = Ladder::new(Planted::default());
        assert!(run(&mut l, 1..=149, 1.0).is_empty());
        assert!(run(&mut l, 150..=150, 3.0).is_empty());
        assert!(run(&mut l, 151..=300, 1.0).is_empty());
    }

    #[test]
    fn a_low_battery_steps_down_once_and_stops_the_climb() {
        let (mut l, _) = Ladder::new(Planted::default());
        run(&mut l, 1..=45, 3.0);
        assert_eq!(
            l.battery(25.0, true).map(|s| (s.to, s.reason)),
            Some((Rung::LodDown, Reason::Battery))
        );
        assert!(l.battery(25.0, true).is_none());
        l.view_changed();
        assert!(run(&mut l, 46..=700, 1.0).is_empty());
    }

    #[test]
    fn a_battery_drop_climbs_back_on_a_still_view_but_not_past_a_frame_health_drop() {
        let (mut l, _) = Ladder::new(Planted::default());
        run(&mut l, 1..=30, 3.0);
        assert_eq!(l.battery(25.0, true).map(|s| s.to), Some(Rung::LodDown));
        assert!(run(&mut l, 31..=300, 1.0).is_empty());
        assert!(l.battery(25.0, false).is_none());
        let back: Vec<(u32, Rung, Reason)> = run(&mut l, 301..=700, 1.0)
            .into_iter()
            .map(|(f, s)| (f, s.to, s.reason))
            .collect();
        assert_eq!(back, vec![(420, Rung::EffectsOff, Reason::Headroom)]);
        l.view_changed();
        let up = run(&mut l, 701..=820, 1.0);
        assert_eq!(up.last().map(|(f, s)| (*f, s.to)), Some((820, Rung::Base)));
    }

    #[test]
    fn covered_time_is_the_union_and_charges_follow_earlier_ends() {
        let iv = [[0.0, 2.0], [1.0, 3.0], [3.5, 4.0]];
        assert_eq!(covered(&iv), 3.5);
        let mut c = [0.0; 3];
        charges(&iv, &mut c);
        assert_eq!(c, [2.0, 1.0, 0.5]);
    }

    #[test]
    fn a_frame_of_more_passes_than_its_timer_holds_counts_every_one() {
        let apart: Vec<[f64; 2]> = (0..MAX_PASSES + 6)
            .map(|k| [2.0 * k as f64, 2.0 * k as f64 + 1.0])
            .collect();
        assert_eq!(covered(&apart), apart.len() as f64);
    }

    #[test]
    fn the_ring_keeps_the_newest_120() {
        let mut r = Ring::default();
        for i in 0..300 {
            r.push(f64::from(i));
        }
        let v: Vec<f64> = r.oldest_first().collect();
        assert_eq!((v.len(), v[0], v[119]), (120, 180.0, 299.0));
    }

    fn meter_of(sessions: usize, planted: Planted) -> AppMeter {
        let mut app = AppMeter::new(planted);
        (0..sessions).for_each(|_| app.open());
        app
    }

    /// Two windows, each a frame under 2 ms: the main one's two writers at 0.5 and 0.4 ms, the
    /// other's one at `pop` ms.
    fn two_windows(app: &mut AppMeter, frames: u32, pop: f64) -> Vec<(u32, usize)> {
        (1..=frames)
            .filter_map(|f| {
                let views = [(0, 0, 0.5), (1, 0, 0.4), (2, 1, pop)];
                app.frame(views.into_iter(), Some(2.0)).map(|s| (f, s))
            })
            .collect()
    }

    #[test]
    fn one_frame_under_or_a_restart_starts_the_count_again() {
        let mut app = meter_of(3, Planted::default());
        assert!(two_windows(&mut app, 29, 1.4).is_empty());
        assert!(two_windows(&mut app, 1, 0.1).is_empty());
        assert!(two_windows(&mut app, 20, 1.4).is_empty());
        app.restart();
        assert_eq!(two_windows(&mut app, 30, 1.4), vec![(30, 2)]);
    }

    #[test]
    fn the_costly_writer_is_the_one_that_cost_most_over_the_run_not_in_the_last_frame() {
        let mut app = meter_of(2, Planted::default());
        for f in 1..=30 {
            let (a, b) = if f == 30 { (0.1, 2.0) } else { (1.5, 1.0) };
            let got = app.frame([(0, 0, a), (1, 1, b)].into_iter(), Some(2.0));
            assert_eq!(got, (f == 30).then_some(0));
        }
    }

    #[test]
    fn nothing_climbs_while_the_app_is_over_its_budget() {
        let (mut l, _) = Ladder::new(Planted::default());
        run(&mut l, 1..=30, 3.0);
        l.view_changed();
        let limits = Class::WorkProduct.limits();
        assert!((1..=300).all(|_| l.frame(1.0, 0.0, &limits, true, false).is_none()));
        assert_eq!(l.rung(), Rung::EffectsOff);
        let up =
            (1..=120).find_map(|f| l.frame(1.0, 0.0, &limits, false, false).map(|s| (f, s.to)));
        assert_eq!(up, Some((120, Rung::Base)));
    }

    #[test]
    fn a_session_that_closes_mid_run_is_never_the_one_stepped() {
        let mut app = meter_of(3, Planted::default());
        assert!(two_windows(&mut app, 20, 1.4).is_empty());
        app.close(2);
        let after = (21..=30).find_map(|f| {
            app.frame([(0, 0, 1.5), (1, 0, 0.6)].into_iter(), Some(2.0))
                .map(|s| (f, s))
        });
        assert_eq!(after, Some((30, 0)));
    }
}
