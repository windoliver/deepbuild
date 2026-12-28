use super::Card;

impl Card {
    pub(super) fn catch_up(&mut self) -> bool {
        let Some(controller) = self.controller.as_mut() else {
            return false;
        };
        let at = crate::record::with_view(|view| view.log_pos).unwrap_or(self.moved_at);
        if at == self.moved_at || crate::plain::planted("reads-record-once") {
            return false;
        }
        self.moved_at = at;
        let was = (
            controller.state_name(),
            controller.seq(),
            controller.lines(),
        );
        let now = crate::views::now();
        crate::record::with_history(|events| controller.follow(events, now));
        was != (
            controller.state_name(),
            controller.seq(),
            controller.lines(),
        )
    }
}
