use serde_json::Value;

use super::{Controller, Receipt};
use crate::{copy, states};

#[derive(Clone, Debug, PartialEq, Eq)]
pub(super) struct Closed {
    pub words: String,
    pub undo: bool,
}

pub fn by_default(events: &[Value], handle: &str) -> bool {
    !states::is_open(events, handle)
        && !events
            .iter()
            .any(|event| crate::handed::away(event, handle))
        && events
            .iter()
            .rev()
            .find(|event| states::closes(event, handle))
            .is_some_and(|end| end["kind"] == "ask.defaulted")
}

fn words(events: &[Value], handle: &str) -> String {
    if let Some(handed) = crate::handed::words(events, handle) {
        return handed;
    }
    let Some([how, answer, at, through, receipt]) = crate::open::how_closed(events, handle) else {
        return copy::text("question.closed_elsewhere").to_owned();
    };
    if crate::plain::planted("closed-card-reads-only-closed") {
        return how;
    }
    copy::fill("question.closed", &[&how, &answer, &at, &through, &receipt])
}

impl Controller {
    pub fn follow(&mut self, events: &[Value], now: u64) {
        self.hold_changed(events, now);
        let open = states::is_open(events, &self.model.ask);
        if !open && (self.ended.is_some() || states::ended(events, &self.model.ask).is_some()) {
            if self.ended.is_none() {
                self.record_changed(events, now);
            }
            return;
        }
        match (&self.receipt, open) {
            (Some(receipt), true) if receipt.closed.is_some() => {
                self.receipt = None;
                self.machine.undo(now);
            }
            (None, false) => {
                self.receipt = Some(Receipt {
                    says: String::new(),
                    also: Vec::new(),
                    held: None,
                    closed: Some(Closed {
                        words: words(events, &self.model.ask),
                        undo: by_default(events, &self.model.ask),
                    }),
                    taken: true,
                });
                self.machine.answered();
                self.send_down = None;
                self.send_waiting = None;
                return;
            }
            (Some(receipt), false) => {
                let said = words(events, &self.model.ask);
                if receipt
                    .closed
                    .as_ref()
                    .is_some_and(|closed| closed.words != said)
                {
                    let undo = by_default(events, &self.model.ask);
                    if let Some(receipt) = self.receipt.as_mut() {
                        receipt.closed = Some(Closed { words: said, undo });
                    }
                }
                return;
            }
            _ => {}
        }
        self.record_changed(events, now);
    }

    pub fn not_sent(&mut self, now: u64) {
        if self.receipt.as_ref().is_some_and(|receipt| !receipt.taken)
            && !crate::plain::planted("refused-keeps-answered")
        {
            self.receipt = None;
            self.machine.undo(now);
        }
    }

    pub fn sent(&mut self) {
        if let Some(receipt) = self.receipt.as_mut() {
            receipt.taken = true;
        }
    }

    pub(super) fn undo_default(&mut self, now: u64) -> bool {
        if crate::plain::planted("undo-resets-card-only") {
            return false;
        }
        let Some(closed) = self
            .receipt
            .as_mut()
            .and_then(|receipt| receipt.closed.as_mut())
        else {
            return false;
        };
        closed.undo = false;
        let params = self.undo_params();
        self.undos.push(params);
        self.record("undone", now);
        true
    }

    pub(super) fn applies_at(&self, deadline: u64, at: &str) -> String {
        if crate::plain::planted("default-in-hours") {
            at.to_owned()
        } else {
            states::moment(deadline, self.now)
        }
    }

    pub(super) fn default_line(&self) -> String {
        copy::fill(
            "question.default_at",
            &[
                &self.model.default,
                &self.applies_at(self.model.deadline, &self.model.applies),
            ],
        )
    }
}
