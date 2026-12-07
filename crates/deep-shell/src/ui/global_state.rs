// Copyright 2024 - 2026 Longbridge <https://longbridge.com>
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0
use super::app::{App, Global};

#[derive(Default)]
pub struct GlobalState {
    suppress_text_selection: bool,
}

impl Global for GlobalState {}

impl GlobalState {
    pub fn suppress_text_selection(cx: &mut App) {
        cx.default_global::<Self>().suppress_text_selection = true;
    }

    pub fn reset_text_selection_suppression(cx: &mut App) {
        cx.default_global::<Self>().suppress_text_selection = false;
    }

    pub fn is_text_selection_suppressed(cx: &App) -> bool {
        cx.try_global::<Self>()
            .is_some_and(|state| state.suppress_text_selection)
    }
}
