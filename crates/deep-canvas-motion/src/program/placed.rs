use super::*;

impl Program {
    pub(super) fn mark_placed(
        &mut self,
        slot: usize,
        channel: &doc::Channel,
        clip: &str,
    ) -> Result<(), Refused> {
        self.mark_type(slot, channel.ty);
        if let (Some(p), Some(f)) = (
            &channel.path,
            self.fields.iter_mut().find(|f| f.slot == slot),
        ) {
            if f.shape.as_ref().is_some_and(|s| *s != p.structure) {
                return Err(Refused {
                    code: "bad_type",
                    path: format!("clips/{clip}/channels/{}/keys", channel.id),
                    detail: None,
                });
            }
            f.shape = Some(p.structure.clone());
        }
        self.mark_written(slot);
        Ok(())
    }

    pub(super) fn widest_write(&self) -> usize {
        let widest = self.placements.iter().flatten().map(|w| w.width);
        let widest = widest.chain(self.mixes.iter().map(|m| m.width)).max();
        widest.unwrap_or(0)
    }
}

impl Write {
    pub(super) fn slots(&self) -> std::ops::Range<usize> {
        self.slot..self.slot + self.width
    }
}
