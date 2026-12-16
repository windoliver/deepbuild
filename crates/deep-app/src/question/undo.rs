use super::{Controller, Did};

impl Controller {
    pub(super) fn undo_params(&self) -> serde_json::Value {
        let mut params = serde_json::json!({ "ask": self.model.ask });
        if let Some(view) = crate::record::with_view(|view| view.log_pos) {
            params["view"] = view.into();
        }
        params
    }

    pub(super) fn undoable(&self) -> bool {
        self.receipt.as_ref().is_some_and(|receipt| {
            receipt.taken
                && match (&receipt.closed, &receipt.held) {
                    (Some(closed), _) => closed.undo,
                    (None, Some(held)) => !held.ran || crate::plain::planted("receipt-keeps-undo"),
                    (None, None) => crate::plain::planted("undo-presents-closed-ask"),
                }
        })
    }

    pub(super) fn undo_answer(&mut self, t: u64, now: u64) -> Did {
        if self.undo_default(now) {
            return Did::Undone;
        }
        if self
            .receipt
            .as_ref()
            .is_some_and(|receipt| receipt.held.is_some())
            && !crate::plain::planted("undo-clears-receipt-only")
        {
            self.undos.push(self.undo_params());
        }
        self.receipt = None;
        self.send_waiting = None;
        self.machine.undo(t);
        self.record("undone", now);
        Did::Undone
    }
}
