// Copyright 2024 - 2026 Longbridge <https://longbridge.com>
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0
use std::any::Any;
use std::collections::HashMap;
use std::sync::Arc;

use super::app::{App, Context, Entity, EntityId, EventEmitter, Global, WeakEntity};
use super::element::{AnyView, Render};
use super::window::{FocusHandle, Focusable, Window};

pub struct DockArea;

pub enum PanelEvent {
    ZoomIn,
    ZoomOut,
    LayoutChanged,
}

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug, PartialOrd, Ord)]
pub struct PanelId(u64);

impl PanelId {
    pub fn as_u64(self) -> u64 {
        self.0
    }
}

impl From<EntityId> for PanelId {
    fn from(id: EntityId) -> Self {
        Self(id.as_u64())
    }
}

#[derive(Debug, Clone, PartialEq)]
pub enum PanelInfo {
    Panel(serde_json::Value),
}

impl PanelInfo {
    pub fn panel(info: serde_json::Value) -> Self {
        Self::Panel(info)
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct PanelState {
    pub panel_name: String,
    pub children: Vec<PanelState>,
    pub info: PanelInfo,
}

impl Default for PanelState {
    fn default() -> Self {
        Self {
            panel_name: String::new(),
            children: Vec::new(),
            info: PanelInfo::Panel(serde_json::Value::Null),
        }
    }
}

impl PanelState {
    pub fn new(panel_name: impl Into<String>) -> Self {
        Self {
            panel_name: panel_name.into(),
            ..Default::default()
        }
    }
}

#[allow(unused_variables)]
pub trait Panel: EventEmitter<PanelEvent> + Render + Focusable {
    fn panel_name(&self) -> &'static str;

    fn visible(&self, cx: &App) -> bool {
        true
    }

    fn set_active(&mut self, active: bool, window: &mut Window, cx: &mut Context<Self>) {}

    fn dump(&self, cx: &App) -> PanelState {
        PanelState::new(self.panel_name())
    }
}

pub trait PanelView: 'static + Send + Sync {
    fn panel_name(&self, cx: &App) -> &'static str;
    fn panel_id(&self, cx: &App) -> PanelId;
    fn visible(&self, cx: &App) -> bool;
    fn set_active(&self, active: bool, window: &mut Window, cx: &mut App);
    fn view(&self) -> AnyView;
    fn focus_handle(&self, cx: &App) -> FocusHandle;
    fn as_any(&self) -> &dyn Any;
}

impl<T: Panel> PanelView for Entity<T> {
    fn panel_name(&self, cx: &App) -> &'static str {
        self.read(cx).panel_name()
    }

    fn panel_id(&self, _: &App) -> PanelId {
        PanelId::from(self.entity_id())
    }

    fn visible(&self, cx: &App) -> bool {
        self.read(cx).visible(cx)
    }

    fn set_active(&self, active: bool, window: &mut Window, cx: &mut App) {
        self.update(cx, |this, cx| {
            this.set_active(active, window, cx);
        })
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

pub struct PanelBuildContext<'a> {
    state: &'a PanelState,
}

impl<'a> PanelBuildContext<'a> {
    pub fn new(_: WeakEntity<DockArea>, state: &'a PanelState, _: &'a PanelInfo) -> Self {
        Self { state }
    }

    pub fn state(&self) -> &PanelState {
        self.state
    }
}

type PanelBuilder = Arc<dyn Fn(PanelBuildContext, &mut Window, &mut App) -> Arc<dyn PanelView>>;

#[derive(Default)]
pub struct PanelRegistry {
    items: HashMap<String, PanelBuilder>,
}

impl PanelRegistry {
    pub fn build_panel(
        panel_name: &str,
        context: PanelBuildContext,
        window: &mut Window,
        cx: &mut App,
    ) -> Option<Arc<dyn PanelView>> {
        let build = cx.try_global::<Self>()?.items.get(panel_name).cloned()?;
        Some(build(context, window, cx))
    }
}

impl Global for PanelRegistry {}

pub fn register_panel<F>(cx: &mut App, panel_name: &str, deserialize: F)
where
    F: Fn(PanelBuildContext, &mut Window, &mut App) -> Arc<dyn PanelView> + 'static,
{
    cx.default_global::<PanelRegistry>()
        .items
        .insert(panel_name.to_string(), Arc::new(deserialize));
}
