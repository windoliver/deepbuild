use std::ops::Range;

use super::super::app::EntityId;
use super::super::geometry::{Bounds, Pixels};
use super::{DebugEntry, Ranges, ViewEntry, Window};

impl Window {
    pub(crate) fn reuse_view(&mut self, id: EntityId, bounds: Bounds<Pixels>) -> bool {
        if !self.reusable.contains(&id) {
            return false;
        }
        let Some(entry) = self.rendered.views.get(&id).cloned() else {
            return false;
        };
        if entry.bounds != bounds {
            return false;
        }
        let mut moved: Vec<(EntityId, ViewEntry)> = self
            .rendered
            .views
            .iter()
            .filter(|(v, _)| self.nested_in(**v, id))
            .map(|(v, e)| (*v, e.clone()))
            .collect();
        let mut root = entry;
        root.parent = self.view_stack.last().copied();
        moved.push((id, root));
        let old = root_hitboxes(&moved, id);
        let base = self.next.hitboxes.len();
        self.next
            .hitboxes
            .extend_from_slice(&self.rendered.hitboxes[old.clone()]);
        for (_, e) in &mut moved {
            let r = &e.ranges.hitboxes;
            e.ranges.hitboxes = r.start - old.start + base..r.end - old.start + base;
            for key in &e.states {
                if let Some(state) = self.rendered.states.remove(key) {
                    self.next.states.insert(key.clone(), state);
                }
            }
        }
        self.reused.insert(
            id,
            moved
                .iter()
                .find(|(v, _)| *v == id)
                .map(|(_, e)| e.ranges.clone())
                .unwrap_or_default(),
        );
        self.next.views.extend(moved);
        true
    }

    pub(crate) fn reuse_view_paint(&mut self, id: EntityId) {
        let Some(old) = self.reused.remove(&id) else {
            return;
        };
        let start = self.mark();
        let (prev, next) = (&self.rendered, &mut self.next);
        next.scene.extend_from_slice(&prev.scene[old.scene.clone()]);
        next.mouse.extend_from_slice(&prev.mouse[old.mouse.clone()]);
        next.cursors
            .extend_from_slice(&prev.cursors[old.cursors.clone()]);
        let dispatch_parent = self.dispatch_stack.last().copied();
        for node in &prev.dispatch[old.dispatch.clone()] {
            let mut node = node.clone();
            node.parent = match node.parent {
                Some(p) if old.dispatch.contains(&p) => {
                    Some(p - old.dispatch.start + start.dispatch.start)
                }
                _ => dispatch_parent,
            };
            next.dispatch.push(node);
        }
        let plain = super::super::test::frame_counts::reuses_plainly();
        let access_parent = self.access_stack.last().copied();
        let kept = if plain {
            &prev.access[..0]
        } else {
            &prev.access[old.access.clone()]
        };
        for node in kept {
            let mut node = node.clone();
            node.parent = match node.parent {
                Some(p) if old.access.contains(&p) => {
                    Some(p - old.access.start + start.access.start)
                }
                _ => access_parent,
            };
            next.access.push(node);
        }
        let inside: Vec<EntityId> = self
            .next
            .views
            .keys()
            .filter(|v| **v == id || self.nested_in_next(**v, id))
            .copied()
            .collect();
        let debug: Vec<(String, DebugEntry)> = self
            .rendered
            .debug
            .iter()
            .filter(|(_, (_, view, _))| view.is_some_and(|v| inside.contains(&v)))
            .map(|(selector, entry)| (selector.clone(), entry.clone()))
            .collect();
        self.next.debug.extend(debug);
        for v in inside {
            if let Some(e) = self.next.views.get_mut(&v) {
                if let Some(placed) = &e.placed {
                    let at =
                        |parent: Option<usize>, from: &Range<usize>, to: &Range<usize>, outer| {
                            match parent {
                                Some(p) if from.contains(&p) => Some(p - from.start + to.start),
                                _ => outer,
                            }
                        };
                    placed.dispatch_parent.set(at(
                        placed.dispatch_parent.get(),
                        &old.dispatch,
                        &start.dispatch,
                        dispatch_parent,
                    ));
                    placed.access_parent.set(at(
                        placed.access_parent.get(),
                        &old.access,
                        &start.access,
                        access_parent,
                    ));
                }
                shift_paint(&mut e.ranges, &old, &start);
                if plain {
                    e.ranges.access = start.access.clone();
                }
            }
        }
    }

    fn nested_in_next(&self, view: EntityId, ancestor: EntityId) -> bool {
        let mut at = self.next.views.get(&view).and_then(|e| e.parent);
        while let Some(v) = at {
            if v == ancestor {
                return true;
            }
            at = self.next.views.get(&v).and_then(|e| e.parent);
        }
        false
    }
}

fn root_hitboxes(views: &[(EntityId, ViewEntry)], root: EntityId) -> Range<usize> {
    views
        .iter()
        .find(|(v, _)| *v == root)
        .map(|(_, e)| e.ranges.hitboxes.clone())
        .unwrap_or_default()
}

fn shift_paint(ranges: &mut Ranges, from: &Ranges, to: &Ranges) {
    fn by(r: &mut Range<usize>, from: &Range<usize>, to: &Range<usize>) {
        let start = r.start - from.start + to.start;
        let end = r.end - from.start + to.start;
        *r = start..end;
    }
    by(&mut ranges.scene, &from.scene, &to.scene);
    by(&mut ranges.mouse, &from.mouse, &to.mouse);
    by(&mut ranges.dispatch, &from.dispatch, &to.dispatch);
    by(&mut ranges.cursors, &from.cursors, &to.cursors);
    by(&mut ranges.access, &from.access, &to.access);
}
