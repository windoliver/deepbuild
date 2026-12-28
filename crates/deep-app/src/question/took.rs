use serde_json::Value;
use std::sync::atomic::Ordering;

use super::{Controller, Did, Input, PASSED_ONCE};
use crate::{arming::Outcome, confirm};

impl Controller {
    pub fn press(&mut self, input: Input, events: &[Value], now: u64) -> Did {
        self.machine.tick(now);
        let did = self.pressed(input, events, now);
        if matches!(did, Did::NeedsConfirmation(_)) {
            self.open = Some(match self.machine.confirming() {
                Some(waiting) => waiting.prompt,
                None => self.machine.prompt(),
            });
        }
        did
    }

    pub(super) fn took(&mut self, outcome: Outcome, t: u64, events: &[Value], now: u64) -> Did {
        match outcome {
            Outcome::Ignored => Did::Nothing,
            Outcome::Refused { says, .. } => self.refuse(says, now),
            Outcome::Answered { option, .. } => {
                self.send_waiting = None;
                self.answer_option(option, t, events, now);
                Did::Answered
            }
            Outcome::NeedsConfirmation { option, prompt, .. } => {
                self.send_waiting = None;
                if self.faults.reuses_confirmation && PASSED_ONCE.load(Ordering::SeqCst) {
                    let outcome = self.machine.confirmed(prompt, true);
                    return self.took(outcome, t, events, now);
                }
                let label = self
                    .model
                    .options
                    .get(option)
                    .map(|option| option.label.as_str())
                    .unwrap_or_default();
                Did::NeedsConfirmation(confirm::reason(&self.model.question, label))
            }
        }
    }
}
