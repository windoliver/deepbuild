//! Issue #4375: a panel's `DockArea.register_panel` slots as dock panels. Each slot the panel's `init` registered is a
//! panel named `shell:deepbuild-panel/<slot>`, so a layout names it as it did under gpui-shell, and the dock builds it
//! in a guest of its own.

use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, OnceLock};

use gpui_kit::base::dock::{Panel, PanelBuildContext, PanelEvent, PanelState, PanelView};
use gpui_kit::*;

use crate::hosted::{Fallback, FirstCheck, Hosted};

const APPLICATION: &str = "deepbuild-panel";

/// Registers each of `slots` the panel in `dir` names, under its interned dock name.
pub fn register(
    dir: PathBuf,
    slots: &[String],
    first: FirstCheck,
    fallback: Option<Fallback>,
    cx: &mut App,
) {
    for slot in slots {
        let name = panel_name(APPLICATION, slot);
        let (dir, slot, fallback) = (dir.clone(), slot.clone(), fallback.clone());
        gpui_kit::base::dock::register_panel(
            cx,
            name,
            move |context: PanelBuildContext, _, cx| -> Arc<dyn PanelView> {
                match crate::hosted::mount_slot(&slot, &dir, &slot, first, fallback.clone(), cx) {
                    Ok(view) => Arc::new(cx.new(|cx| ScriptPanel::new(name, view, cx))),
                    Err(why) => {
                        eprintln!("deep-app: {name}: {why}");
                        let state = context.state().clone();
                        Arc::new(cx.new(|cx| RetainedPanel::new(name, state, cx)))
                    }
                }
            },
        );
    }
}

// What follows is gpui-kit's `ScriptPanel`, `RetainedPanel`, `panel_name` and `intern` (crates/shell/src/dock.rs at
// the pinned revision), changed to wrap a panel guest's view.
// Copyright 2024 - 2026 Longbridge <https://longbridge.com>. Licensed under the Apache License, Version 2.0; you may
// not use this file except in compliance with the License. You may obtain a copy of the License at
// http://www.apache.org/licenses/LICENSE-2.0. Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND,
// either express or implied. See the License for the specific language governing permissions and limitations under
// the License.

const NAME_PREFIX: &str = "shell:";

/// The interned, process-wide name for one application's panel: `shell:<application>/<panel>`.
pub fn panel_name(application: &str, panel: &str) -> &'static str {
    intern(&format!("{NAME_PREFIX}{application}/{panel}"))
}

/// Leaks `name` once and answers with the same pointer forever after, since a dock panel's name is `&'static str`.
fn intern(name: &str) -> &'static str {
    static NAMES: OnceLock<Mutex<HashSet<&'static str>>> = OnceLock::new();
    let mut names = NAMES
        .get_or_init(|| Mutex::new(HashSet::new()))
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    if let Some(interned) = names.get(name) {
        return interned;
    }
    let interned: &'static str = Box::leak(name.to_owned().into_boxed_str());
    names.insert(interned);
    interned
}

/// A dockable panel whose body is a panel guest's view.
pub struct ScriptPanel {
    name: &'static str,
    view: Entity<Hosted>,
    focus_handle: FocusHandle,
}

impl ScriptPanel {
    pub fn new(name: &'static str, view: Entity<Hosted>, cx: &mut App) -> Self {
        Self {
            name,
            view,
            focus_handle: cx.focus_handle(),
        }
    }

    pub fn view(&self) -> &Entity<Hosted> {
        &self.view
    }
}

impl Panel for ScriptPanel {
    fn panel_name(&self) -> &'static str {
        self.name
    }
}

impl EventEmitter<PanelEvent> for ScriptPanel {}

impl Focusable for ScriptPanel {
    fn focus_handle(&self, _: &App) -> FocusHandle {
        self.focus_handle.clone()
    }
}

impl Render for ScriptPanel {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .track_focus(&self.focus_handle)
            .size_full()
            .child(self.view.clone())
    }
}

/// Stands in for a registered panel whose view would not build: it draws nothing and keeps its place and state.
struct RetainedPanel {
    name: &'static str,
    state: PanelState,
    focus_handle: FocusHandle,
}

impl RetainedPanel {
    fn new(name: &'static str, state: PanelState, cx: &mut Context<Self>) -> Self {
        Self {
            name,
            state,
            focus_handle: cx.focus_handle(),
        }
    }
}

impl Panel for RetainedPanel {
    fn panel_name(&self) -> &'static str {
        self.name
    }

    fn dump(&self, _: &App) -> PanelState {
        self.state.clone()
    }
}

impl EventEmitter<PanelEvent> for RetainedPanel {}

impl Focusable for RetainedPanel {
    fn focus_handle(&self, _: &App) -> FocusHandle {
        self.focus_handle.clone()
    }
}

impl Render for RetainedPanel {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        Empty
    }
}
