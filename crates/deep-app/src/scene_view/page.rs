use std::borrow::Cow;

use deep_canvas::document::variants::{picks_at, shown_at, toggles_at};
use deep_canvas::schedule::{default_view, Scheduler, REDUCED_MOTION};
use deep_canvas::scope::{roams, turned_flat};
use deep_canvas_marks::data::geo;
use deep_canvas_marks::look::document_theme;
use deep_canvas_marks::modules::{clean, look_tokens};
use deep_canvas_marks::scene::object_or_empty;
use deep_canvas_motion::doc::{Extend, Placement};
use deep_canvas_motion::shots::camera_in;
use deep_marks_raster::Renderer;
use deep_play::drawing::{changes_next, drawing_of, program_of};

use super::painter::Overlay;
use super::*;

struct Page {
    form: Arc<Value>,
    untoured: Arc<Value>,
    sched: Scheduler<'static>,
    session: deep_canvas::schedule::Session,
    hand: Option<Hand>,
    look: deep_canvas_marks::look::Look,
    loaded: Option<Loaded>,
}

type Loaded = (bool, BTreeMap<String, bool>, BTreeMap<String, String>);

struct Drawn {
    t: i64,
    until: Option<i64>,
    items: Overlay,
}

fn untoured(form: &Value) -> Option<Value> {
    let writer = form.pointer("/track/0/writer")?;
    let mut form = form.as_object().filter(|_| writer == "tour")?.clone();
    form.remove("track");
    Some(Value::Object(form))
}

fn short_of_its_end(program: &Program) -> i64 {
    let motion = &program.motion;
    let end = motion
        .transport
        .span
        .map(|span| motion.transport.start + span);
    let lets_go = |p: &Placement| {
        let last = p.start + p.active_span(motion);
        p.after == Extend::None && p.bindings.iter().any(|b| Some(last + b.delay) == end)
    };
    i64::from(motion.placements.iter().any(lets_go))
}

impl Page {
    fn open(played: &Played, read: Assets<'_>) -> Result<Page, Reason> {
        let stored = |sha: &str| serde_json::from_slice::<Value>(&read(sha)?).ok();
        let missing = |what: &str| refused("views.asset_missing", what);
        let form = stored(&played.form).ok_or_else(|| missing("the revision's document"))?;
        let sealed = held()?;
        if let Some(why) = lacks(&form, sealed) {
            return Err(why);
        }
        let look = match played.look.as_deref() {
            Some(sha) => (stored(sha).and_then(|def| session_look(&def)))
                .ok_or_else(|| missing("the session's look"))?,
            None => clean(),
        };
        let items = form["items"].as_object();
        items
            .map_or(Ok(()), |items| geo::load(items, read))
            .map_err(|r| format!("{}: {}", r.code, r.path))?;
        let theme = form.as_object().map_or("light", document_theme);
        let mut session = deep_canvas::schedule::Session::new(0, look_tokens(&look, theme));
        session.set_readings(played.readings.clone());
        let named = form.pointer(ASSET).and(look.drawing.as_deref());
        let hand = named.and_then(|def| hand_of(def, &form));
        let form = with_named_defaults(Cow::Owned(form), sealed.kinds_ref());
        let form = Arc::new(form.into_owned());
        Ok(Page {
            untoured: untoured(&form).map_or_else(|| Arc::clone(&form), Arc::new),
            form,
            sched: Scheduler::new(sealed, Default::default()),
            session,
            hand,
            look,
            loaded: None,
        })
    }

    fn load(&mut self, t: i64, still: bool) -> Vec<deep_canvas::schedule::OpIssue> {
        let form = if still { &self.untoured } else { &self.form };
        let chosen = Some((still, toggles_at(form, t), picks_at(form, t)));
        if self.loaded == chosen {
            return Vec::new();
        }
        let shown = match shown_at(form, t) {
            Cow::Borrowed(_) => Arc::clone(form),
            Cow::Owned(shown) => Arc::new(shown),
        };
        self.loaded = chosen;
        self.session.load_held(&mut self.sched, shown)
    }

    fn program(&self) -> Option<Arc<Program>> {
        program_of(&self.sched, &self.session)
    }

    fn frame(&mut self, t: i64, still: bool) -> (i64, bool, Vec<deep_canvas::schedule::OpIssue>) {
        let mut refused = self.load(t, still);
        let stood = self
            .program()
            .map(|program| stands(&program, (t, still), short_of_its_end(&program)));
        let (at, rests) = stood.unwrap_or((t, false));
        if at != t {
            refused.extend(self.load(at, still));
        }
        let mut view = default_view(self.session.document().unwrap_or(&self.form));
        view[REDUCED_MOTION] = json!(still && !rests);
        self.session.frame(&mut self.sched, at, &view);
        (at, rests, refused)
    }

    fn drawn(
        &mut self,
        (t, still): (i64, bool),
        room: [u32; 2],
        offsets: &Offsets,
        renderer: &mut Renderer,
        evidence: &std::path::Path,
    ) -> Result<Drawn, Reason> {
        let (t, rests, refused) = self.frame(t, still);
        let drawing = drawing_of(&self.sched, &self.session, &program_of);
        let Some(mut painted) = drawing.filter(|p| p.drawing.is_some()) else {
            let issue = refused.iter().chain(&self.session.report.issues).next();
            let why = issue.map(|i| format!("{}: {}", i.code, i.path));
            return Err(why.unwrap_or_else(|| "no_drawing".into()).into());
        };
        let program = self.program();
        let shown = self.session.document().unwrap_or(&self.form);
        if let (Some((look, _)), Some(d)) = (&self.hand, painted.drawing.as_mut()) {
            let boil = drawing_at(self.hand.as_ref(), (t, still));
            *d = Arc::new(hand::still(d, look, shown, boil));
        }
        let mut drawn = (renderer.prepare_drawing(&painted, evidence))
            .map_err(|u| format!("{}: {}", u.code, u.path))?;
        if *offsets != Offsets::default() {
            let at = (t, still && !rests);
            let camera = program.as_ref().and_then(|p| camera_in(shown, at, p));
            let panel = [0.0, 0.0, f64::from(room[0]), f64::from(room[1])];
            if let Some(pose) = turned_flat(shown, panel, camera.as_ref(), offsets) {
                let [x, y, _] = pose.target;
                drawn.turn([x, y], pose.view_width);
            }
        }
        if roams(shown) {
            drawn.widen(room.map(f64::from));
        }
        let (form, camera) = (object_or_empty(Some(&self.form)), drawn.camera());
        let page = hand::page(&self.look, form, camera.as_ref(), drawn.frame.size);
        drawn.page = page.map_err(|r| format!("{}: {}", r.code, r.path))?;
        drawn.lay_on_page();
        let px = room.map(|side| u16::try_from(side).unwrap_or(u16::MAX));
        let mut bgra = renderer.raster(&drawn, px, None);
        for p in bgra.as_chunks_mut::<4>().0 {
            p.swap(0, 2);
        }
        let ends = |next: &i64| match &program {
            Some(program) => {
                within_the_transport(program, *next, short_of_its_end(program)) == *next
            }
            None => true,
        };
        let next = changes_next(&self.sched, &self.session, t).filter(ends);
        Ok(Drawn {
            t,
            until: (next.filter(|_| !rests))
                .map(|next| boiling(self.hand.as_ref(), (t, still), next)),
            items: Overlay::of(bgra, px.map(u32::from)),
        })
    }
}

pub(super) fn render(evidence: PathBuf, asks: mpsc::Receiver<Ask>, told: Arc<Mutex<Told>>) {
    let read = |sha: &str| std::fs::read(evidence.join(sha.get(..2)?).join(sha.get(2..)?)).ok();
    let mut page: Result<Page, Reason> = Err(String::new().into());
    let mut renderer = Renderer::new();
    let mut frame = 0;
    while let Ok(ask) = asks.recv() {
        let (t, room, offsets, still) = match ask {
            Ask::Scene(played) => {
                page = Page::open(&played, &read);
                lock(&told).reason = page.as_ref().err().cloned();
                continue;
            }
            Ask::Frame {
                t,
                room,
                offsets,
                still,
            } => (t, room, offsets, still),
            _ => continue,
        };
        frame += 1;
        let started = Instant::now();
        let drawn = page
            .as_mut()
            .map_err(|why| why.clone())
            .and_then(|page| page.drawn((t, still), room, &offsets, &mut renderer, &evidence));
        let mut told = lock(&told);
        told.answered += 1;
        told.took = started.elapsed();
        match drawn {
            Ok(drawn) => {
                (told.drawn, told.size, told.items) = (frame, room, Some(drawn.items));
                (told.t, told.asked_t) = (Some(drawn.t), Some(t));
                told.valid_until = drawn.until;
            }
            Err(why) => (told.reason, told.valid_until) = (Some(why), None),
        }
    }
}
