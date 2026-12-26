// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use super::app::{App, Entity, EventEmitter};
use super::element::Render;
use super::window::{Focusable, Window};

pub struct PromptResponse(pub usize);

impl Window {
    pub fn show_prompt<V: EventEmitter<PromptResponse> + Focusable + Render>(
        &mut self,
        view: Entity<V>,
        cx: &mut App,
    ) {
        let previous = self.focused_id();
        let window = self.window_id();
        let mut open = true;
        cx.subscribe(&view, move |_, _: &PromptResponse, cx| {
            if std::mem::take(&mut open) {
                cx.update_window(window, |window, _| {
                    window.prompt = None;
                    if let Some(previous) = previous {
                        window.focus_id(previous);
                    }
                    window.refresh();
                });
            }
        })
        .detach();
        let focus = view.read(cx).focus_handle(cx);
        self.focus(&focus, cx);
        self.prompt = Some(view.into());
        self.refresh();
    }
}
