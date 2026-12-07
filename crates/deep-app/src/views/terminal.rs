use deep_shell::ui::{
    div, AnyElement, Context, InteractiveElement as _, IntoElement as _, ParentElement as _,
    Styled as _, Window,
};
use serde_json::json;

use super::{label, Shipped, TerminalTab, TERMINAL_TICK};
use crate::{cells, chrome};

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

pub(super) fn terminal_view(tab: &TerminalTab, chrome: &chrome::Chrome) -> AnyElement {
    let Some(screen) = tab.screen.clone() else {
        return label("terminal-words", tab.words.clone()).into_any_element();
    };
    if cfg!(feature = "plant-tab-text") {
        return div()
            .id("terminal-text")
            .text_color(chrome.ink_primary)
            .children(screen.rows.into_iter().map(|row| div().child(row.text)))
            .into_any_element();
    }
    cells::cells(cells::TERMINAL, screen)
        .flex_none()
        .into_any_element()
}
