// Copyright 2024 - 2026 Longbridge <https://longbridge.com>
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0
use std::any::Any;
use std::collections::HashMap;
use std::sync::Arc;

use super::app::{App, Entity, Global};
use super::element::{AnyView, Render};
use super::window::{FocusHandle, Focusable, Window};

#[allow(unused_variables)]
pub trait Panel: Render + Focusable {
    fn panel_name(&self) -> &'static str;

    fn visible(&self, cx: &App) -> bool {
        true
    }
}

pub trait PanelView: 'static + Send + Sync {
    fn panel_name(&self, cx: &App) -> &'static str;
    fn visible(&self, cx: &App) -> bool;
    fn view(&self) -> AnyView;
    fn focus_handle(&self, cx: &App) -> FocusHandle;
    fn as_any(&self) -> &dyn Any;
}

impl<T: Panel> PanelView for Entity<T> {
    fn panel_name(&self, cx: &App) -> &'static str {
        self.read(cx).panel_name()
    }

    fn visible(&self, cx: &App) -> bool {
        self.read(cx).visible(cx)
    }

    fn view(&self) -> AnyView {
        self.clone().into()
    }

    fn focus_handle(&self, cx: &App) -> FocusHandle {
        self.read(cx).focus_handle(cx)
    }

    fn as_any(&self) -> &dyn Any {
        self
    }
}

type PanelBuilder = Arc<dyn Fn(&mut Window, &mut App) -> Arc<dyn PanelView>>;

#[derive(Default)]
pub struct PanelRegistry {
    items: HashMap<String, PanelBuilder>,
}

impl PanelRegistry {
    pub fn build_panel(
        panel_name: &str,
        window: &mut Window,
        cx: &mut App,
    ) -> Option<Arc<dyn PanelView>> {
        let build = cx.try_global::<Self>()?.items.get(panel_name).cloned()?;
        Some(build(window, cx))
    }
}

impl Global for PanelRegistry {}

pub fn register_panel<F>(cx: &mut App, panel_name: &str, deserialize: F)
where
    F: Fn(&mut Window, &mut App) -> Arc<dyn PanelView> + 'static,
{
    cx.default_global::<PanelRegistry>()
        .items
        .insert(panel_name.to_string(), Arc::new(deserialize));
}
