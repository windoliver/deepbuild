//! #466's films in time on the canonical 2D path: the look's boil on each frame's stroked lines,
//! the flicker check's `reseed` rule, and an exposure under the look's quantize and motion blur
//! (canvas primitives: Look `look@1`; Motion blur; Flicker check).

use std::cell::Cell;
use std::sync::Arc;

use deep_canvas::document::frame_rate_of;
use deep_canvas::film_audit::luminances;
use deep_canvas::grammar::FLICKS_PER_SECOND;
use deep_canvas::schedule::{Scheduler, Session as DocSession};
use deep_canvas_marks::boil::Boil;
use deep_canvas_marks::hand::{self, Look};
use deep_canvas_motion::program::Program;
use deep_canvas_motion::shutter;
use deep_canvas_scene3d::samples::{self, Blur};
use serde_json::Value;

use crate::frames::Painted;
use crate::hub::Hub;
use crate::over3d::Class;
use crate::snapshot::Unfit;

/// #466's wrong programs that live in deep-show: a scenario names one in `planted`.
pub const BOIL_IGNORES_CYCLE: &str = "boil_ignores_cycle";
pub const BOIL_FOLLOWS_PLAYBACK: &str = "boil_seed_follows_playback";
pub const BLUR_QUANTIZES_SAMPLES: &str = "blur_quantizes_samples";
pub const REVEAL_AT_UNIT_START: &str = "reveal_emits_at_unit_start";
pub const PLANTED: [&str; 4] = [
    BOIL_IGNORES_CYCLE,
    BOIL_FOLLOWS_PLAYBACK,
    BLUR_QUANTIZES_SAMPLES,
    REVEAL_AT_UNIT_START,
];

thread_local! {
    /// The planted boil's count of frames drawn since the process began playing.
    static DRAWN: Cell<u32> = const { Cell::new(0) };
}

pub(crate) struct Reel {
    pub(crate) form: Arc<Value>,
    in_3d: bool,
    rests_at: Option<i64>,
    px: [u16; 2],
}

/// A frame's exposure: the look's quantize and its motion blur's shutter and samples.
struct Exposure {
    quantize: Option<(u32, u32)>,
    blur: Option<Blur>,
}

pub(crate) fn add_lists(form: &mut Value, lists: serde_json::Map<String, Value>) {
    if let Some(doc) = form.as_object_mut() {
        let occ = doc
            .entry("occurrences")
            .or_insert_with(|| Value::Object(serde_json::Map::new()));
        if let Some(occ) = occ.as_object_mut() {
            occ.extend(lists);
        }
    }
}

impl Hub<'_> {
    fn planted_named(&self, name: &str) -> bool {
        self.scenario.module_planted.as_deref() == Some(name)
    }

    /// The occurrence lists `doc`'s revealed texts and built paths emit (`<item>.reveal`,
    /// `<item>.build`), compiled from its motion; none when it has no motion to compile.
    pub(crate) fn reveal_lists(&self, doc: &Value) -> serde_json::Map<String, Value> {
        let Some(map) = doc.as_object() else {
            return serde_json::Map::new();
        };
        let emits = map
            .get("items")
            .and_then(Value::as_object)
            .is_some_and(|i| {
                i.values().any(|i| {
                    i.pointer("/params/reveal/emits") == Some(&Value::Bool(true))
                        || i.pointer("/params/build/emits") == Some(&Value::Bool(true))
                })
            });
        if !emits {
            return serde_json::Map::new();
        }
        let Ok(program) = deep_canvas_motion::program::Program::compile(map) else {
            return serde_json::Map::new();
        };
        let at_start = self.planted_named(REVEAL_AT_UNIT_START);
        let mut lists = deep_canvas_motion::emits::reveal_lists(map, &program, at_start);
        lists.extend(deep_canvas_motion::emits::build_lists(map, &program));
        lists
    }

    /// #155: the `markers.<kind>` lists `doc`'s markers compile, when a spawn reads one; none
    /// when it has no motion to compile.
    fn marker_lists(&self, doc: &Value) -> serde_json::Map<String, Value> {
        let Some(map) = doc.as_object() else {
            return serde_json::Map::new();
        };
        let read = map
            .get("spawns")
            .and_then(Value::as_object)
            .is_some_and(|s| {
                s.values().any(|sp| {
                    sp.pointer("/on/list")
                        .and_then(Value::as_str)
                        .is_some_and(|l| l.starts_with("markers."))
                })
            });
        if !read {
            return serde_json::Map::new();
        }
        deep_canvas_motion::program::Program::compile(map)
            .map(|p| deep_canvas_motion::emits::marker_lists(&p))
            .unwrap_or_default()
    }

    /// `form` with its revealed texts' lists and its markers' lists baked into `occurrences`, as
    /// Spawn reads a list.
    pub(crate) fn inline_reveals(&self, form: &mut Value) {
        let mut lists = self.reveal_lists(form);
        lists.extend(self.marker_lists(form));
        if lists.is_empty() {
            return;
        }
        add_lists(form, lists);
    }

    pub(crate) fn drawn_look_of(&self, doc: &Value) -> Option<Arc<Look>> {
        let size = [0, 1].map(|i| doc["size"][i].as_f64().unwrap_or(0.0));
        let look = deep_canvas_marks::drawn::read_look(&self.look_def_of(doc)?, size);
        look.ok().flatten()
    }

    /// The look's boil for `doc`, when its look defines one.
    fn boil_of(&self, look: &Look, doc: &Value) -> Option<Boil> {
        let seed = deep_canvas::document::seed(doc);
        let mut b = hand::boil_of(look, seed)?;
        if self.planted_named(BOIL_IGNORES_CYCLE) {
            b.cycle = 0;
        }
        Some(b)
    }

    /// Whether `doc`'s look boils.
    pub(crate) fn has_boil(&self, doc: &Value) -> bool {
        self.drawn_look_of(doc)
            .is_some_and(|look| self.boil_of(&look, doc).is_some())
    }

    /// `painted` at `t` with its strokes drawn by the look's hand and boil: drawing ⌊t × hz⌋ mod
    /// cycle, held under reduced motion.
    pub(crate) fn boiled(
        &self,
        doc: &Value,
        t: i64,
        reduced: bool,
        mut painted: Painted,
    ) -> Painted {
        let Some(look) = self.drawn_look_of(doc) else {
            return painted;
        };
        let boil = self.boil_of(&look, doc);
        if look.hands.is_empty() && boil.is_none() {
            return painted;
        }
        let drawing = |boil: Boil| match self.planted_named(BOIL_FOLLOWS_PLAYBACK) {
            true => DRAWN.with(|d| d.replace(d.get() + 1)),
            false => boil.drawing(t, reduced),
        };
        if let Some(d) = painted.drawing.as_mut() {
            let boil = boil.map(|boil| (boil, drawing(boil)));
            *d = Arc::new(hand::still(d, &look, doc, boil));
        }
        painted
    }

    pub(crate) fn reel(&self, form: Value, px: [u16; 2]) -> Result<Reel, Unfit> {
        let baked = self.baked_or_refused(&self.arranged_anew(form));
        let mut form = baked.map_err(|issue| Unfit {
            code: issue.code,
            path: issue.path,
        })?;
        let _ = self.column_view(&mut form, 0);
        crate::tour::inline(&mut form);
        let program = form.as_object().and_then(|doc| Program::compile(doc).ok());
        let transport = program.map(|program| program.motion.transport);
        Ok(Reel {
            in_3d: self.draws_3d(&form),
            rests_at: transport.filter(|t| t.holds).map(|t| t.start),
            form: Arc::new(form),
            px,
        })
    }

    pub(crate) fn reel_frame(
        &mut self,
        reel: &Reel,
        (sched, session): (&mut Scheduler<'_>, &mut DocSession),
        (t, reduced): (i64, bool),
    ) -> Result<Vec<u8>, Unfit> {
        let t = reel.rests_at.filter(|_| reduced).unwrap_or(t);
        let painted = self.export_evaluated(sched, session, &reel.form, (t, reduced))?;
        let refused = session.report.issues.first();
        if let (None, Some(issue)) = (&painted.drawing, refused) {
            return Err(Unfit {
                code: issue.code,
                path: issue.path.clone(),
            });
        }
        let shown = session.document_held();
        let shown = shown.as_ref().unwrap_or(&reel.form);
        if reel.in_3d {
            let drawn = self.rgba3d(shown, (t, reduced), &painted, Some(reel.px), Class::Live);
            return drawn.map(|(rgba, _)| rgba);
        }
        let program = crate::film::program_of(sched, session);
        let sides = program.and_then(|p| crate::film::sides(&p, shown, t, reduced));
        let drawn = self.shown_rgba(&painted, Some(reel.px), sides.as_ref(), shown);
        drawn.map(|(rgba, ..)| rgba)
    }

    /// The flicker check's `reseed` rule (Flicker check): the frames `sample` of `reel`, drawn
    /// again cold after it played; the first whose luminance differs from its played frame's, or
    /// `None`. A boil, paper or fill seeded by time and IDs draws the same.
    pub(crate) fn reseeded(
        &mut self,
        reel: &Reel,
        reduced: bool,
        played: &[Vec<f32>],
        times: &[i64],
    ) -> Result<Option<usize>, Unfit> {
        let n = played.len();
        let sample = [n / 3, n / 2, n.saturating_sub(1)];
        for k in sample.into_iter().filter(|&k| k < n) {
            let (mut sched, mut session) = self.loaded_held(&reel.form);
            let sought = self.reel_frame(reel, (&mut sched, &mut session), (times[k], reduced))?;
            if luminances(&sought) != played[k] {
                return Ok(Some(k));
            }
        }
        Ok(None)
    }

    /// The look's quantize and motion blur, for a 2D film that has either.
    fn exposure_of(&self, doc: &Value, rate: (u32, u32)) -> Option<Exposure> {
        let def = self.look_def_of(doc)?;
        let quantize = def
            .as_object()
            .and_then(|d| deep_canvas_motion::doc::feel_of(d, rate).ok())
            .and_then(|f| f.quantize);
        let blur = samples::read_blur(&def).ok().flatten();
        let blur = blur.filter(|b| b.samples > 1);
        (quantize.is_some() || blur.is_some()).then_some(Exposure { quantize, blur })
    }

    pub(crate) fn frame_length(&self, doc: &Value) -> i64 {
        let own = || doc.get("transport").and_then(frame_rate_of);
        let of = |(p, q)| deep_canvas::time::frame_length(p, q).ok();
        let drawn = self.media.frame.or_else(|| own().and_then(of));
        drawn.unwrap_or(FLICKS_PER_SECOND / 60)
    }

    /// #231: whether an export frame of `doc` is its look's exposure of several drawn frames
    /// ([`Hub::export_frame`]), which is drawn whole and never held.
    pub(crate) fn exposes(&self, sched: &Scheduler<'_>, session: &DocSession, doc: &Value) -> bool {
        let rate = crate::film::program_of(sched, session).map(|p| p.motion.frame_rate);
        !deep_canvas_scene3d::scene::has_3d(doc)
            && rate.and_then(|r| self.exposure_of(doc, r)).is_some()
    }

    /// The export frame at `t` under the look's exposure (Motion blur): its samples at the frame's
    /// time after the look's quantize, each with its shutter offset after that quantize, averaged
    /// in linear light; one frame drawn at `t` when the look has neither.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn export_frame(
        &mut self,
        sched: &mut Scheduler<'_>,
        session: &mut DocSession,
        doc: &Value,
        t: i64,
        size: Option<[u16; 2]>,
        opaque: bool,
    ) -> Result<(Vec<u8>, [u16; 2]), Unfit> {
        let program = (crate::film::program_of(sched, session))
            .filter(|_| !crate::geometry::popup::draws_3d(doc));
        let exposure = (program.as_ref()).and_then(|p| self.exposure_of(doc, p.motion.frame_rate));
        let (Some(program), Some(e)) = (program, exposure) else {
            return self.export_instant(sched, session, doc, t, size, opaque);
        };
        let in_hold = samples::held(&program, t);
        let (shutter, samples) = e.blur.filter(|_| !in_hold).map_or((0, 1), |b| {
            let open = b.shutter_angle / 360.0 * self.frame_length(doc) as f64;
            (open.round() as i64, b.samples)
        });
        let requantize = self.planted_named(BLUR_QUANTIZES_SAMPLES);
        let times = shutter::times(t, e.quantize, shutter, samples, requantize);
        let mut frames = Vec::with_capacity(times.len());
        let mut out_size = size.unwrap_or([0, 0]);
        for at in times {
            let (rgba, s) = self.export_instant(sched, session, doc, at.max(0), size, opaque)?;
            out_size = s;
            frames.push(rgba);
        }
        Ok((shutter::average(&frames), out_size))
    }
}
