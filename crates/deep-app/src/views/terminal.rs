use deep_shell::ui::{
    div, AnyElement, Context, InteractiveElement as _, IntoElement as _, ParentElement as _,
    Styled as _, Window,
};
use serde_json::json;

use super::{label, Shipped, TerminalTab, SESSION_PAGE, TERMINAL_KEYS, TERMINAL_TICK};
use crate::{cells, chrome, copy};

fn appearance(dark: bool) -> &'static str {
    if dark {
        "dark"
    } else {
        "light"
    }
}

fn no_terminal(session: &str) -> String {
    let folder = crate::record::with_history(|events| {
        events
            .iter()
            .rev()
            .filter(|event| event["session"] == session && event["kind"] == "session.start")
            .find_map(|start| {
                start["data"]["worktree"]
                    .as_str()
                    .map(crate::agents::home_path)
            })
    });
    folder.map_or_else(
        || copy::text("views.no_terminal").to_owned(),
        |folder| copy::fill("views.no_terminal_in", &[&folder]),
    )
}

impl Shipped {
    fn open_terminal(&mut self, session: String, dark: bool, cx: &mut Context<Self>) {
        let call = |call| crate::record::call("canvas.user", json!({ "call": call }));
        let page = call(json!({"call": "session_page", "session": session, "panel": SESSION_PAGE}));
        let tab = call(json!({"call": "tab", "session": session, "tab": "terminal"}));
        let words = tab
            .as_ref()
            .and_then(|tab| tab["drawn"][0]["text"].as_str())
            .filter(|_| page.is_some())
            .map_or_else(|| no_terminal(&session), str::to_owned);
        let focus = cx.focus_handle();
        TERMINAL_KEYS.with(|keys| *keys.borrow_mut() = Some(focus.clone()));
        self.terminal = Some(TerminalTab {
            session,
            focus,
            screen: None,
            words,
            outline: Vec::new(),
            pressing: false,
            read_at: Some(crate::open::shows(cx)),
            dark,
        });
        self.read_terminal(cx);
        self.planted_poll("terminal-poll-250ms", cx);
    }

    pub(super) fn follow_appearance(&mut self, window: &Window, cx: &mut Context<Self>) {
        let dark = chrome::is_dark(window);
        if let Some(tab) = self.terminal.as_mut().filter(|tab| tab.dark != dark) {
            tab.dark = dark;
            self.read_terminal(cx);
        }
        self.read_shown_terminal(cx);
    }

    pub(super) fn read_terminal(&mut self, cx: &mut Context<Self>) {
        let Some((session, dark)) = self
            .terminal
            .as_ref()
            .map(|tab| (tab.session.clone(), tab.dark))
        else {
            return;
        };
        crate::record::subscribe(
            "terminal.subscribe",
            json!({ "session": session, "tab": "terminal", "appearance": appearance(dark) }),
        );
        let call = json!({"call": {"call": "cells", "session": session, "tab": "terminal", "appearance": appearance(dark)}});
        crate::record::call_off(self, "canvas.user", call, cx, move |this, reply, cx| {
            let tab = this
                .terminal
                .as_mut()
                .filter(|tab| tab.session == session && tab.dark == dark);
            let screen = reply.as_ref().and_then(cells::Screen::from_reply);
            if let Some(tab) = tab.filter(|tab| screen != tab.screen) {
                tab.screen = screen;
                cx.notify();
            }
        });
    }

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
            self.open_terminal(session, chrome::is_dark(window), cx);
            if let Some(tab) = &self.terminal {
                window.focus(&tab.focus, cx);
            }
            return;
        }
        self.terminal = None;
        crate::record::subscribe("terminal.subscribe", json!({ "session": null }));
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

thread_local! {
    // cache: entries one per row of the terminal screen last drawn, bytes each row's text
    static DRAWN: std::cell::RefCell<Vec<String>> = const { std::cell::RefCell::new(Vec::new()) };
}

pub fn drawn_terminal() -> Vec<String> {
    DRAWN.with(|drawn| drawn.borrow().clone())
}

pub(super) fn terminal_view(tab: &TerminalTab, chrome: &chrome::Chrome) -> AnyElement {
    let rows = tab.screen.iter().flat_map(|screen| &screen.rows);
    DRAWN.with(|drawn| *drawn.borrow_mut() = rows.map(|row| row.text.clone()).collect());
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
