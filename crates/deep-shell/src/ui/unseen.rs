use std::cell::Cell;
use std::rc::Rc;
use std::time::Duration;

use accesskit::TreeUpdate;

use super::app::App;
use super::window::{Window, WindowId};

const EVERY: Duration = Duration::from_millis(100);

#[derive(Default)]
pub(crate) struct Unseen {
    active: bool,
    activations: u64,
    pending: Rc<Cell<bool>>,
    drawn: bool,
    pub(crate) tree: Option<TreeUpdate>,
}

impl Window {
    pub fn is_a11y_active(&self) -> bool {
        self.unseen.active
    }

    pub(crate) fn set_a11y_active(&mut self, active: bool) {
        if self.unseen.active != active {
            self.unseen.active = active;
            self.refresh();
        }
    }

    pub(crate) fn tell_client(&mut self) {
        if !self.unseen.active {
            return;
        }
        let scale = f64::from(self.scale_factor());
        let tree = super::access::tree(self.title(), self.access_nodes(), scale);
        super::a11y::heard(&tree);
        if !self.is_visible() {
            self.unseen.tree = Some(tree);
        }
    }

    pub(crate) fn draw_seen(&mut self) {
        if self.is_visible() && std::mem::take(&mut self.unseen.drawn) {
            self.refresh();
        }
    }

    fn owed_unseen(&self) -> bool {
        self.unseen.active && !self.is_visible() && self.has_changes()
    }
}

impl App {
    pub(crate) fn draw_unseen(&mut self) {
        let activations = super::a11y::activations();
        let mut ids = std::mem::take(&mut self.unseen_ids);
        ids.clear();
        ids.extend(self.windows.keys().copied());
        for &id in &ids {
            let pending = self
                .update_window(id, |window, cx| {
                    let notified = cx
                        .notified
                        .get_mut(&id)
                        .map(std::mem::take)
                        .unwrap_or_default();
                    window.invalidate(&notified);
                    if window.unseen.activations != activations {
                        window.unseen.activations = activations;
                        window.set_a11y_active(true);
                    }
                    (window.owed_unseen() && !window.unseen.pending.replace(true))
                        .then(|| window.unseen.pending.clone())
                })
                .flatten();
            if let Some(pending) = pending {
                self.spawn(async move |cx| {
                    cx.update(|cx| draw_for_client(id, cx));
                    cx.background_executor().timer(EVERY).await;
                    pending.set(false);
                    cx.update(|cx| cx.draw_unseen());
                })
                .detach();
            }
        }
        self.unseen_ids = ids;
    }
}

fn draw_for_client(id: WindowId, cx: &mut App) {
    let owed = cx
        .update_window(id, |window, _| {
            let owed = window.owed_unseen();
            window.unseen.drawn |= owed;
            owed
        })
        .unwrap_or(false);
    if owed {
        cx.draw_window(id);
    }
}
