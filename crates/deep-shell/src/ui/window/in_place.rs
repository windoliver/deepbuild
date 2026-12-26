use std::collections::HashSet;
use std::ops::Range;

use super::super::app::{App, EntityId};
use super::{DebugEntry, DrawnFrame, Ranges, StateKey, ViewEntry, Window};

#[derive(Clone, Copy, PartialEq)]
enum Edge {
    Start,
    End,
}

fn moved(at: usize, edge: Edge, shifts: &[(Range<usize>, Range<usize>)], holds: &[bool]) -> usize {
    let mut delta = 0isize;
    for ((old, new), holds) in shifts.iter().zip(holds) {
        let shifted = match (edge, *holds) {
            (Edge::Start, true) => false,
            (Edge::End, true) => true,
            (Edge::Start, false) => at >= old.end,
            (Edge::End, false) => at >= old.end && at > old.start,
        };
        if shifted {
            delta += new.len() as isize - old.len() as isize;
        }
    }
    (at as isize + delta) as usize
}

impl Window {
    pub(super) fn placed_targets(&self) -> Option<Vec<EntityId>> {
        if self.dirty
            || super::super::test::frame_counts::reuses_plainly()
            || self.refreshing
            || self.touched.is_empty()
            || self.rendered.tooltip.is_some()
        {
            return None;
        }
        let mut placed = Vec::new();
        for t in &self.touched {
            let mut at = *t;
            while self.rendered.views.get(&at)?.placed.is_none() {
                at = self.rendered.views.get(&at)?.parent?;
            }
            if !placed.contains(&at) {
                placed.push(at);
            }
        }
        let targets: Vec<EntityId> = (placed.iter())
            .filter(|t| !(placed.iter()).any(|o| o != *t && self.rendered.nested_in(**t, *o)))
            .copied()
            .collect();
        let covered = |v: &EntityId| {
            (targets.iter()).any(|t| {
                t == v || self.rendered.nested_in(*v, *t) || self.rendered.nested_in(*t, *v)
            })
        };
        if !self.dirty_views.iter().all(covered) {
            return None;
        }
        let ranges = |t: &EntityId| &self.rendered.views[t].ranges;
        let mut targets = targets;
        targets.sort_by_key(|t| ranges(t).scene.start);
        let picks: [fn(&Ranges) -> usize; 5] = [
            |r| r.hitboxes.start,
            |r| r.mouse.start,
            |r| r.dispatch.start,
            |r| r.cursors.start,
            |r| r.access.start,
        ];
        for pick in picks {
            let mut order = targets.clone();
            order.sort_by_key(|t| pick(ranges(t)));
            if order != targets {
                return None;
            }
        }
        Some(targets)
    }

    pub(super) fn draw_in_place(
        &mut self,
        targets: &[EntityId],
        cx: &mut App,
    ) -> Option<DrawnFrame> {
        self.touched.clear();
        super::super::test::frame_counts::begin_frame(self.id, false);
        let holds =
            |v: EntityId| (targets.iter()).any(|t| *t == v || self.rendered.nested_in(*t, v));
        let mut carried: Vec<(usize, EntityId)> = (self.rendered.views.iter())
            .filter(|(v, entry)| entry.placed.is_some() && !holds(**v))
            .filter(|(v, _)| !(targets.iter()).any(|t| self.rendered.nested_in(**v, *t)))
            .filter(|(_, entry)| entry.parent.is_none_or(holds))
            .map(|(v, entry)| (entry.ranges.scene.start, *v))
            .collect();
        carried.sort();
        for (_, view) in carried {
            super::super::test::frame_counts::note_reused(view);
        }
        self.drawing = true;
        cx.drawing = Some(self.id);
        self.reusable.clear();
        let reusable: Vec<EntityId> = (self.rendered.views.keys())
            .filter(|v| !self.dirty_views.contains(v))
            .copied()
            .collect();
        self.reusable.extend(reusable);
        self.next = std::mem::take(&mut self.spare);
        self.open_views.clear();
        self.reused.clear();
        self.view_states.clear();
        self.pending_access.clear();
        self.layout.clear();
        self.rendered_this_frame.clear();
        let inside: HashSet<EntityId> = (self.rendered.views.keys())
            .filter(|v| (targets.iter()).any(|t| *t == **v || self.rendered.nested_in(**v, *t)))
            .copied()
            .collect();
        let owned: HashSet<StateKey> = (inside.iter())
            .flat_map(|v| self.rendered.views[v].states.iter().cloned())
            .collect();
        let kept: Vec<StateKey> = (self.rendered.states.keys())
            .filter(|key| !owned.contains(*key))
            .cloned()
            .collect();
        for key in kept {
            if let Some(state) = self.rendered.states.remove(&key) {
                self.next.states.insert(key, state);
            }
        }
        let mut shifts: Vec<(Ranges, Ranges)> = Vec::new();
        let mut copied = Ranges::default();
        for t in targets {
            let entry = self.rendered.views[t].clone();
            let placed = entry.placed.clone()?;
            self.copy_frame(&mut copied, Some(&entry.ranges), &shifts);
            let start = self.mark();
            let stacks = std::mem::replace(&mut self.stacks, placed.prepaint.clone());
            let views = std::mem::replace(&mut self.view_stack, placed.view_stack.clone());
            let mut element = placed.view.prepaint_placed(entry.bounds, self, cx);
            self.stacks = placed.paint.clone();
            let none = vec![false; shifts.len()];
            let node = |parent: Option<usize>, pick: fn(&Ranges) -> &Range<usize>| {
                parent.map(|p| moved(p, Edge::Start, &along(&shifts, pick), &none))
            };
            let dispatch = node(placed.dispatch_parent.get(), |r| &r.dispatch);
            let access = node(placed.access_parent.get(), |r| &r.access);
            let dispatch =
                std::mem::replace(&mut self.dispatch_stack, dispatch.into_iter().collect());
            let access = std::mem::replace(&mut self.access_stack, access.into_iter().collect());
            placed.view.paint_placed(&mut element, self, cx);
            self.stacks = stacks;
            self.view_stack = views;
            self.dispatch_stack = dispatch;
            self.access_stack = access;
            let end = self.mark();
            shifts.push((entry.ranges.clone(), span(&start, &end)));
            copied = entry.ranges.clone();
        }
        self.copy_frame(&mut copied, None, &shifts);
        let entries: Vec<(EntityId, ViewEntry)> = (self.rendered.views.iter())
            .filter(|(v, _)| !inside.contains(v))
            .map(|(v, e)| (*v, e.clone()))
            .collect();
        let none = vec![false; shifts.len()];
        for (v, mut e) in entries {
            let holds: Vec<bool> = targets
                .iter()
                .map(|t| self.rendered.nested_in(*t, v))
                .collect();
            let fit = |r: &Range<usize>, pick: fn(&Ranges) -> &Range<usize>| {
                let along = along(&shifts, pick);
                moved(r.start, Edge::Start, &along, &holds)..moved(r.end, Edge::End, &along, &holds)
            };
            e.ranges = Ranges {
                scene: fit(&e.ranges.scene, |r| &r.scene),
                hitboxes: fit(&e.ranges.hitboxes, |r| &r.hitboxes),
                mouse: fit(&e.ranges.mouse, |r| &r.mouse),
                dispatch: fit(&e.ranges.dispatch, |r| &r.dispatch),
                cursors: fit(&e.ranges.cursors, |r| &r.cursors),
                access: fit(&e.ranges.access, |r| &r.access),
            };
            if let Some(placed) = &e.placed {
                let node = |parent: Option<usize>, pick: fn(&Ranges) -> &Range<usize>| {
                    parent.map(|p| moved(p, Edge::Start, &along(&shifts, pick), &none))
                };
                placed
                    .dispatch_parent
                    .set(node(placed.dispatch_parent.get(), |r| &r.dispatch));
                placed
                    .access_parent
                    .set(node(placed.access_parent.get(), |r| &r.access));
            }
            self.next.views.entry(v).or_insert(e);
        }
        let debug: Vec<(String, DebugEntry)> = (self.rendered.debug.iter())
            .filter(|(_, (_, view, _))| !view.is_some_and(|v| inside.contains(&v)))
            .map(|(selector, entry)| (selector.clone(), entry.clone()))
            .collect();
        for (selector, entry) in debug {
            self.next.debug.entry(selector).or_insert(entry);
        }
        let late = !self.deferred_draws.is_empty() || self.next.tooltip.is_some();
        self.deferred_draws.clear();
        self.next.tooltip = None;
        let frame = self.finish_frame(cx);
        self.dirty |= late;
        frame
    }

    fn copy_frame(
        &mut self,
        copied: &mut Ranges,
        upto: Option<&Ranges>,
        shifts: &[(Ranges, Ranges)],
    ) {
        let (from, to) = (&self.rendered, &mut self.next);
        let until =
            |pick: fn(&Ranges) -> &Range<usize>, len: usize| upto.map_or(len, |u| pick(u).start);
        let none = vec![false; shifts.len()];
        let scene = until(|r| &r.scene, from.scene.len());
        to.scene
            .extend_from_slice(&from.scene[copied.scene.end..scene]);
        let hitboxes = until(|r| &r.hitboxes, from.hitboxes.len());
        to.hitboxes
            .extend_from_slice(&from.hitboxes[copied.hitboxes.end..hitboxes]);
        let mouse = until(|r| &r.mouse, from.mouse.len());
        to.mouse
            .extend_from_slice(&from.mouse[copied.mouse.end..mouse]);
        let cursors = until(|r| &r.cursors, from.cursors.len());
        to.cursors
            .extend_from_slice(&from.cursors[copied.cursors.end..cursors]);
        let dispatch = until(|r| &r.dispatch, from.dispatch.len());
        let along_dispatch = along(shifts, |r| &r.dispatch);
        for node in &from.dispatch[copied.dispatch.end..dispatch] {
            let mut node = node.clone();
            node.parent = node
                .parent
                .map(|p| moved(p, Edge::Start, &along_dispatch, &none));
            to.dispatch.push(node);
        }
        let access = until(|r| &r.access, from.access.len());
        let along_access = along(shifts, |r| &r.access);
        for node in &from.access[copied.access.end..access] {
            let mut node = node.clone();
            node.parent = node
                .parent
                .map(|p| moved(p, Edge::Start, &along_access, &none));
            to.access.push(node);
        }
        *copied = Ranges {
            scene: 0..scene,
            hitboxes: 0..hitboxes,
            mouse: 0..mouse,
            dispatch: 0..dispatch,
            cursors: 0..cursors,
            access: 0..access,
        };
    }
}

fn along(
    shifts: &[(Ranges, Ranges)],
    pick: fn(&Ranges) -> &Range<usize>,
) -> Vec<(Range<usize>, Range<usize>)> {
    (shifts.iter())
        .map(|(old, new)| (pick(old).clone(), pick(new).clone()))
        .collect()
}

pub(super) fn span(start: &Ranges, end: &Ranges) -> Ranges {
    Ranges {
        scene: start.scene.start..end.scene.end,
        hitboxes: start.hitboxes.start..end.hitboxes.end,
        mouse: start.mouse.start..end.mouse.end,
        dispatch: start.dispatch.start..end.dispatch.end,
        cursors: start.cursors.start..end.cursors.end,
        access: start.access.start..end.access.end,
    }
}
