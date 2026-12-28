use std::borrow::Cow;
use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas::schedule::{
    default_view, written_alike, Scheduler, Session as DocSession, Tokens,
};
use deep_canvas_marks::look::Look;
use deep_canvas_marks::modules::LookValue;
use deep_canvas_marks::scene::{drawn_order, item_areas};
use serde_json::{Map, Value};
use vello_cpu::Pixmap;

use super::{Hub, Planted};
use crate::frames::{drawing_of, Painted};
use crate::played::{changed, with_columns};
use crate::query::{evaluated_item, evaluated_items};
use crate::snapshot::{Drawn, Renderer, Unfit};

pub(super) struct Pictured {
    pub(super) items: Map<String, Value>,
    pub(super) areas: BTreeMap<String, [[f64; 2]; 4]>,
    pub(super) order: Vec<String>,
}

impl<'a> Hub<'a> {
    pub(crate) fn loaded(&self, doc: &Value) -> (Scheduler<'a>, DocSession) {
        self.loaded_held(&Arc::new(doc.clone()))
    }

    pub(crate) fn loaded_held(&self, doc: &Arc<Value>) -> (Scheduler<'a>, DocSession) {
        let mut sched = Scheduler::new(&self.startup.sealed, self.options());
        let mut session = self.new_session(doc);
        session.load_held(&mut sched, Arc::clone(doc));
        (sched, session)
    }

    pub(crate) fn flat_drawn(
        &self,
        shown: Arc<Value>,
        look: &Look,
        t: i64,
        videos: BTreeMap<String, Arc<Pixmap>>,
    ) -> Result<Drawn, Unfit> {
        let mut renderer = self.pictures.renderer.borrow_mut();
        let renderer = renderer.get_or_insert_with(Renderer::new);
        renderer.videos = videos;
        let evidence = &self.scenario.evidence;
        if self.startup.sealed.module("marks2d").is_none() {
            let doc = shown.as_object().expect("a document is an object");
            return renderer.prepare(doc, t, look, &self.record(), evidence);
        }
        let painted = self.painted_in(Arc::clone(&shown), look, t)?;
        let painted = self.boiled(&shown, t, self.reduced_motion, painted);
        let mut drawn = renderer.prepare_drawing(&painted, evidence)?;
        drawn.page = self.page_on(&shown, painted.camera.as_ref(), drawn.frame.size)?;
        Ok(drawn)
    }

    fn painted_in(&self, shown: Arc<Value>, look: &Look, t: i64) -> Result<Painted, Unfit> {
        let shown = changed(shown, |form| with_columns(Cow::Borrowed(form), t, t, None));
        let tokens = self.tokens_in(&shown, look);
        let mut opened = self.pictures.opened.borrow_mut();
        let kept = opened.take().filter(|(_, held)| *held.look() == tokens);
        let (mut sched, mut session) = kept.unwrap_or_else(|| {
            (
                Scheduler::new(&self.startup.sealed, self.options()),
                DocSession::new(self.scenario.epoch_start, tokens),
            )
        });
        self.give_outside(&mut session);
        let held = (session.document())
            .is_some_and(|held| std::ptr::eq(held, &*shown) || written_alike(held, &shown));
        let view = default_view(&shown);
        let refused = match held {
            true => Vec::new(),
            false => session.load_held(&mut sched, shown),
        };
        let undrawn = [deep_logic::module::STATE];
        session.frame_leaving(&mut sched, t, &view, &undrawn);
        if let Some(painted) = drawing_of(&sched, &session).filter(|p| p.drawing.is_some()) {
            *opened = Some((sched, session));
            return Ok(painted);
        }
        let issue = refused.iter().chain(&session.report.issues).next();
        Err(Unfit {
            code: issue.map_or("no_drawing", |i| i.code),
            path: issue.map_or_else(String::new, |i| i.path.clone()),
        })
    }

    fn read_picture<R>(
        &self,
        (shown, look, t): (Arc<Value>, &Look, i64),
        read: impl FnOnce(&Scheduler<'_>, &DocSession) -> R,
    ) -> Option<R> {
        self.startup.sealed.module("marks2d")?;
        self.painted_in(shown, look, t).ok()?;
        let opened = self.pictures.opened.borrow();
        opened.as_ref().map(|(sched, session)| read(sched, session))
    }

    pub(super) fn pictured(&self, shown: Arc<Value>, look: &Look, t: i64) -> Option<Pictured> {
        self.read_picture((shown, look, t), |sched, session| {
            let document = session.document()?.as_object()?;
            let items = evaluated_items(sched, session, document);
            let (look, _) = session.read(sched, "look.palette", None)?;
            let look = look.as_typed::<LookValue>()?;
            Some(Pictured {
                areas: item_areas(document, &items, &look.ty).ok()?,
                order: drawn_order(document, &items),
                items,
            })
        })?
    }

    pub(crate) fn item_pictured(
        &self,
        picture: (Arc<Value>, &Look, i64),
        id: &str,
    ) -> Option<Option<Value>> {
        self.read_picture(picture, |sched, session| evaluated_item(sched, session, id))
    }

    pub(crate) fn new_session(&self, doc: &Value) -> DocSession {
        let mut s = DocSession::new(self.scenario.epoch_start, self.tokens_in(doc, &self.look));
        self.give_outside(&mut s);
        s
    }

    fn tokens_in(&self, doc: &Value, look: &Look) -> Tokens {
        let theme = doc
            .as_object()
            .map_or("light", deep_canvas_marks::look::document_theme);
        let mut tokens = deep_canvas_marks::modules::look_tokens(look, theme);
        if self.scenario.planted == Some(Planted::StatusColorsInDark) {
            tokens.remove(deep_canvas_marks::modules::THEME_TOKEN);
        }
        tokens
    }

    fn give_outside(&self, session: &mut DocSession) {
        session.set_readings(self.readings());
        session.set_decoded(self.media.recordings.clone());
    }
}
