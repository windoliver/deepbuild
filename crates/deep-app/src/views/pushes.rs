use deep_shell::ui::Context;
use serde_json::json;

use super::{Kind, Shipped, TERMINAL_TICK};
use crate::cells;

impl Shipped {
    pub(super) fn read_shown_agents(&mut self, cx: &mut Context<Self>) {
        let shows = crate::open::shows(cx);
        if self.kind != Kind::Agents || self.agents_read_at == Some(shows) || !self.page_shown(cx) {
            return;
        }
        self.agents_read_at = Some(shows);
        self.planted_poll("agents-poll-250ms", cx);
        crate::record::subscribe("agents.subscribe", json!({}));
        cx.spawn(async move |this, cx| this.update(cx, |this, cx| this.read_agents(cx)))
            .detach();
    }

    pub(super) fn read_shown_terminal(&mut self, cx: &mut Context<Self>) {
        let shows = crate::open::shows(cx);
        let shown = self.terminal_shown(cx);
        let Some(tab) = self
            .terminal
            .as_mut()
            .filter(|tab| shown && tab.read_at != Some(shows))
        else {
            return;
        };
        tab.read_at = Some(shows);
        cx.spawn(async move |this, cx| this.update(cx, |this, cx| this.read_terminal(cx)))
            .detach();
    }

    pub(super) fn take_pushed(&mut self) -> bool {
        let at = crate::record::pushed_at();
        if at == self.pushes_seen {
            return false;
        }
        self.pushes_seen = at;
        let mut changed = false;
        if self.kind == Kind::Agents {
            let model = crate::record::pushed_model("agents");
            if model.is_some() && model != self.agents {
                self.agents = model;
                changed = true;
            }
        }
        if let Some(tab) = self.terminal.as_mut() {
            let screen = crate::record::pushed_model(&crate::record::terminal_key(&tab.session))
                .as_ref()
                .and_then(cells::Screen::from_reply);
            let held = tab.screen.as_ref().map(|screen| screen.revision);
            if let Some(screen) = screen.filter(|screen| Some(screen.revision) != held) {
                tab.screen = Some(screen);
                changed = true;
            }
        }
        changed
    }

    pub(super) fn planted_poll(&self, plant: &'static str, cx: &mut Context<Self>) {
        if !crate::plain::planted(plant) {
            return;
        }
        cx.spawn(async move |this, cx| loop {
            cx.background_executor().timer(TERMINAL_TICK).await;
            let polled = this.update(cx, |this, cx| match plant {
                "agents-poll-250ms" if this.page_shown(cx) => this.read_agents(cx),
                "terminal-poll-250ms" if this.terminal_shown(cx) => this.read_terminal(cx),
                _ => {}
            });
            if polled.is_err() {
                return;
            }
        })
        .detach();
    }
}
