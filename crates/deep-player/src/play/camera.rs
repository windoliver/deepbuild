use deep_canvas_motion::program::Program;
use deep_canvas_motion::shots::{camera_at, moves_camera};
use serde_json::{Map, Value};

use super::Played;

impl Played {
    pub(crate) fn camera(&self) -> Option<Map<String, Value>> {
        let shown = self.shown();
        let own = self.baked.is_none() && std::ptr::eq(&*shown, &self.doc);
        if !moves_camera(&shown) {
            return None;
        }
        match self.motion.as_ref().filter(|_| own) {
            Some(program) => camera_at(&shown, self.t(), program),
            None => {
                let program = Program::compile(shown.as_object()?).ok()?;
                camera_at(&shown, self.t(), &program)
            }
        }
    }
}
