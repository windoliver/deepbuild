use std::borrow::Cow;
use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas::schedule::{
    default_view, written_alike, Scheduler, Session as DocSession, Tokens,
};
use deep_canvas_marks::look::Look;
use serde_json::Value;
use vello_cpu::Pixmap;

use super::{Hub, Planted};
use crate::frames::{drawing_of, Painted};
use crate::snapshot::{Drawn, Renderer, Unfit};

impl<'a> Hub<'a> {
    pub(crate) fn loaded(&self, doc: &Value) -> (Scheduler<'a>, DocSession) {
        let mut sched = Scheduler::new(&self.startup.sealed, self.options());
        let mut session = self.new_session(doc);
        session.load(&mut sched, doc);
        (sched, session)
    }

    pub(crate) fn drawn_in(
        &self,
        shown: &Value,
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
        renderer.prepare_drawing(&self.painted_in(shown, look, t)?, evidence)
    }

    fn painted_in(&self, shown: &Value, look: &Look, t: i64) -> Result<Painted, Unfit> {
        let shown = crate::played::with_columns(Cow::Borrowed(shown), t, t, None);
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
        let held = (session.document()).is_some_and(|held| written_alike(held, &shown));
        let refused = match held {
            true => Vec::new(),
            false => session.load(&mut sched, &shown),
        };
        let undrawn = [deep_logic::module::STATE];
        session.frame_leaving(&mut sched, t, &default_view(&shown), &undrawn);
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
