use deep_canvas::schedule::{Scheduler, Session as DocSession};
use serde_json::Value;

use super::{Hub, Planted};

impl<'a> Hub<'a> {
    pub(crate) fn loaded(&self, doc: &Value) -> (Scheduler<'a>, DocSession) {
        let mut sched = Scheduler::new(&self.startup.sealed, self.options());
        let mut session = self.new_session(doc);
        session.load(&mut sched, doc);
        (sched, session)
    }

    pub(crate) fn new_session(&self, doc: &Value) -> DocSession {
        let theme = doc
            .as_object()
            .map_or("light", deep_canvas_marks::look::document_theme);
        let mut tokens = deep_canvas_marks::modules::look_tokens(&self.look, theme);
        if self.scenario.planted == Some(Planted::StatusColorsInDark) {
            tokens.remove(deep_canvas_marks::modules::THEME_TOKEN);
        }
        let mut s = DocSession::new(self.scenario.epoch_start, tokens);
        s.set_readings(self.readings());
        s.set_decoded(self.media.recordings.clone());
        s
    }
}
