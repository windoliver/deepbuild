use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use super::super::app::App;
use super::Window;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct FocusId(u64);

#[derive(Default)]
pub(crate) struct FocusCounts {
    counts: Mutex<HashMap<FocusId, usize>>,
}

pub struct FocusHandle {
    pub id: FocusId,
    counts: Arc<FocusCounts>,
    pub tab_index: isize,
    pub tab_stop: bool,
}

impl Clone for FocusHandle {
    fn clone(&self) -> Self {
        *self
            .counts
            .counts
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .entry(self.id)
            .or_default() += 1;
        FocusHandle {
            id: self.id,
            counts: self.counts.clone(),
            tab_index: self.tab_index,
            tab_stop: self.tab_stop,
        }
    }
}

impl Drop for FocusHandle {
    fn drop(&mut self) {
        let mut counts = self.counts.counts.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(n) = counts.get_mut(&self.id) {
            *n -= 1;
            if *n == 0 {
                counts.remove(&self.id);
            }
        }
    }
}

impl PartialEq for FocusHandle {
    fn eq(&self, o: &Self) -> bool {
        self.id == o.id
    }
}

impl Eq for FocusHandle {}

impl std::fmt::Debug for FocusHandle {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "FocusHandle({})", self.id.0)
    }
}

static NEXT_FOCUS: AtomicU64 = AtomicU64::new(1);

impl FocusHandle {
    pub(crate) fn for_id(id: FocusId, counts: &Arc<FocusCounts>) -> Option<FocusHandle> {
        let mut held = counts.counts.lock().unwrap_or_else(|e| e.into_inner());
        let n = held.get_mut(&id)?;
        *n += 1;
        Some(FocusHandle {
            id,
            counts: counts.clone(),
            tab_index: 0,
            tab_stop: false,
        })
    }

    pub(crate) fn new(counts: &Arc<FocusCounts>) -> FocusHandle {
        let id = FocusId(NEXT_FOCUS.fetch_add(1, Ordering::Relaxed));
        counts
            .counts
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(id, 1);
        FocusHandle {
            id,
            counts: counts.clone(),
            tab_index: 0,
            tab_stop: false,
        }
    }

    pub fn tab_index(mut self, index: isize) -> Self {
        self.tab_index = index;
        self
    }

    pub fn tab_stop(mut self, stop: bool) -> Self {
        self.tab_stop = stop;
        self
    }

    pub fn focus(&self, window: &mut Window, cx: &mut App) {
        window.focus(self, cx);
    }

    pub fn is_focused(&self, window: &Window) -> bool {
        window.focus == Some(self.id)
    }

    pub fn contains_focused(&self, window: &Window, _: &App) -> bool {
        window.focus_path().contains(&self.id)
    }

    pub fn within_focused(&self, window: &Window, _: &App) -> bool {
        match window.focus {
            Some(focused) => window.focus_path_of(self.id).contains(&focused),
            None => false,
        }
    }
}

pub trait Focusable: 'static {
    fn focus_handle(&self, cx: &App) -> FocusHandle;
}

impl Window {
    pub(crate) fn set_tab_stop(&mut self, index: isize) {
        if let Some(&node) = self.dispatch_stack.last() {
            self.next.dispatch[node].tab = Some(index);
        }
    }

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

    pub(super) fn node_of(&self, focus: FocusId) -> Option<usize> {
        self.rendered
            .dispatch
            .iter()
            .rposition(|n| n.focus == Some(focus))
    }

    pub(super) fn path_from(&self, node: Option<usize>) -> Vec<usize> {
        let mut path = Vec::new();
        let mut at = node;
        while let Some(n) = at {
            path.push(n);
            at = self.rendered.dispatch[n].parent;
        }
        path.reverse();
        path
    }

    fn focus_path(&self) -> Vec<FocusId> {
        match self.focus.and_then(|f| self.node_of(f)) {
            Some(node) => self
                .path_from(Some(node))
                .into_iter()
                .filter_map(|n| self.rendered.dispatch[n].focus)
                .collect(),
            None => Vec::new(),
        }
    }

    fn focus_path_of(&self, focus: FocusId) -> Vec<FocusId> {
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
