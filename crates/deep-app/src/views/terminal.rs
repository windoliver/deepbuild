use gpui_kit::{Context, Window};
use serde_json::json;

use super::{Shipped, TERMINAL_TICK};

impl Shipped {
    pub(super) fn toggle_terminal(
        &mut self,
        session: String,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if self
            .terminal
            .as_ref()
            .is_none_or(|tab| tab.session != session)
        {
            self.open_terminal(session, cx);
            if let Some(tab) = &self.terminal {
                window.focus(&tab.focus, cx);
            }
            return;
        }
        self.terminal = None;
        if crate::plain::planted("terminal-poll-outlives-view") {
            cx.spawn(async move |_, cx| loop {
                let call =
                    json!({"call": {"call": "cells", "session": session, "tab": "terminal"}});
                crate::record::call("canvas.user", call);
                cx.background_executor().timer(TERMINAL_TICK).await;
            })
            .detach();
        }
        cx.notify();
    }
}
