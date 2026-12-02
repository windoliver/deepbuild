use super::{Controller, Did, Phase, Row, SwitchWaiting};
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

    pub(super) fn task_rows(&self) -> Option<Vec<Row>> {
        if let Some(doctor) = &self.model.doctor {
            return Some(doctor.rows());
        }
        let steps = self.model.sign_in.as_ref()?;
        let mut rows = Vec::new();
        if !crate::plain::planted("sign-in-line-no-button") {
            rows.push(Row::SignIn);
        }
        let host = self.price_page_host();
        rows.extend(steps.iter().cloned().map(|step| match host {
            Some(host) if step.contains(host) => Row::Page(step),
            _ => Row::Text(step),
        }));
        Some(rows)
    }

    fn price_page_host(&self) -> Option<&str> {
        self.model
            .price_page
            .as_deref()
            .and_then(|page| page.strip_prefix("https://"))
            .and_then(|rest| rest.split('/').next())
    }
}
