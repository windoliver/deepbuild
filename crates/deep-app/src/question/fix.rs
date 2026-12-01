use super::{Controller, Did, Phase, SwitchWaiting};
use crate::{arming::Source, confirm, copy};

impl Controller {
    pub(super) fn fix_press(&mut self, phase: Phase, shown: bool, source: Source) -> Did {
        match (self.fix_did(), phase) {
            (Some(did), Phase::Up) if shown && source.trusted() => did,
            (Some(_), Phase::Up) if shown => {
                self.switch_waiting = Some(SwitchWaiting::Fix);
                Did::NeedsConfirmation(confirm::reason(
                    &self.model.question,
                    copy::text("question.fix"),
                ))
            }
            _ => Did::Nothing,
        }
    }

    pub(super) fn fix_did(&self) -> Option<Did> {
        let recipe = self.model.doctor.as_ref()?.recipe.clone()?;
        Some(Did::Fix(self.model.ask.clone(), recipe))
    }
}
