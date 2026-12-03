use super::Controller;

impl Controller {
    pub fn type_words(&mut self, words: &str) {
        self.words = words.to_owned();
    }

    pub fn toggle_step(&mut self, index: usize) {
        if let Some(step) = self.model.steps.get(index) {
            let on = !step.on;
            self.model.switch(index, on);
        }
    }
}
