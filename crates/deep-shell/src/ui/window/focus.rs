use super::super::app::App;
use super::{FocusHandle, FocusId, Window};

impl Window {
    fn tab_order(&self) -> Vec<FocusId> {
        let mut stops: Vec<(isize, FocusId)> = self
            .rendered
            .dispatch
            .iter()
            .filter_map(|n| Some((n.tab?, n.focus?)))
            .collect();
        stops.sort_by_key(|(index, _)| *index);
        stops.into_iter().map(|(_, focus)| focus).collect()
    }

    pub(super) fn focus_step(&mut self, forward: bool, cx: &mut App) {
        let order = self.tab_order();
        if order.is_empty() {
            return;
        }
        let at = self.focus.and_then(|f| order.iter().position(|o| *o == f));
        let next = match (at, forward) {
            (None, true) => 0,
            (None, false) => order.len() - 1,
            (Some(at), true) => (at + 1) % order.len(),
            (Some(at), false) => (at + order.len() - 1) % order.len(),
        };
        if let Some(handle) = FocusHandle::for_id(order[next], &self.focus_counts) {
            self.focus(&handle, cx);
        }
    }

    pub fn focus_next(&mut self, cx: &mut App) {
        self.focus_step(true, cx);
    }

    pub fn focus_prev(&mut self, cx: &mut App) {
        self.focus_step(false, cx);
    }

    pub fn focus_handle(&self) -> FocusHandle {
        FocusHandle::new(&self.focus_counts)
    }

    pub fn focus_id(&mut self, id: FocusId) {
        if self.focus != Some(id) {
            self.focus = Some(id);
            self.pending_keys.clear();
            self.refresh();
        }
    }

    pub fn focus(&mut self, handle: &FocusHandle, _: &mut App) {
        if self.focus != Some(handle.id) {
            self.focus = Some(handle.id);
            self.pending_keys.clear();
            self.refresh();
        }
    }

    pub fn blur(&mut self, _: &mut App) {
        self.pending_keys.clear();
        if self.focus.take().is_some() {
            self.refresh();
        }
    }

    pub fn focused(&self, _: &App) -> Option<FocusHandle> {
        self.focus
            .and_then(|id| FocusHandle::for_id(id, &self.focus_counts))
    }

    pub fn focused_id(&self) -> Option<FocusId> {
        self.focus
    }

    pub(super) fn focus_path(&self) -> Vec<FocusId> {
        match self.focus.and_then(|f| self.node_of(f)) {
            Some(node) => self
                .path_from(Some(node))
                .into_iter()
                .filter_map(|n| self.rendered.dispatch[n].focus)
                .collect(),
            None => Vec::new(),
        }
    }

    pub(super) fn focus_path_of(&self, focus: FocusId) -> Vec<FocusId> {
        let Some(start) = self.node_of(focus) else {
            return Vec::new();
        };
        let mut below = Vec::new();
        for (index, node) in self.rendered.dispatch.iter().enumerate() {
            let mut at = Some(index);
            while let Some(n) = at {
                if n == start {
                    below.extend(node.focus);
                    break;
                }
                at = self.rendered.dispatch[n].parent;
            }
        }
        below
    }
}
