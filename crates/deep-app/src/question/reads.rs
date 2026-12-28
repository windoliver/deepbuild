use super::Controller;
use crate::arming::Slot;
use crate::kinds::Model;

impl Controller {
    pub fn model(&self) -> &Model {
        &self.model
    }

    pub fn seq(&self) -> u64 {
        self.machine.seq()
    }

    pub fn slot(&self) -> Slot {
        self.slot
    }

    pub fn focused(&self) -> Option<usize> {
        self.focused
    }

    pub fn undo_live(&self) -> bool {
        self.undoable()
    }

    pub fn answered_here(&self) -> bool {
        self.receipt
            .as_ref()
            .is_some_and(|receipt| receipt.closed.is_none())
    }
}
