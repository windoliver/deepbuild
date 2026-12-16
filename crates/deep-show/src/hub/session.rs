use deep_canvas::schedule::Session as DocSession;
use serde_json::Value;

use super::{Hub, Planted};

impl Hub<'_> {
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

pub(crate) fn planted(name: &str) -> Option<Planted> {
    (name == "status_colors_in_dark").then_some(Planted::StatusColorsInDark)
}
