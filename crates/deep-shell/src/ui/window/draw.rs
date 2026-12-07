use std::collections::HashSet;

use crate::bands::Band;

use super::super::app::{App, EntityId};
use super::super::element::IntoElement;
use super::super::geometry::{px, Point};
use super::super::layout::AvailableSpace;
use super::super::planted;
use super::super::scene::damage;
use super::super::test::frame_counts;
use super::super::text_selection;
use super::{DrawnFrame, TooltipRequest, Window};

impl Window {
    pub(crate) fn invalidate(&mut self, notified: &HashSet<EntityId>) {
        let hit: Vec<EntityId> = self
            .rendered
            .views
            .iter()
            .filter(|(view, entry)| {
                notified.contains(view) || !entry.accessed.is_disjoint(notified)
            })
            .map(|(view, _)| *view)
            .collect();
        for view in hit {
            self.mark_view_dirty(view);
        }
        if let Some(root) = self.root_entity_id() {
            if notified.contains(&root) {
                self.dirty = true;
            }
        }
    }

    pub(super) fn mark_view_dirty(&mut self, view: EntityId) {
        let mut at = Some(view);
        while let Some(view) = at {
            if !self.dirty_views.insert(view) {
                break;
            }
            at = self.rendered.views.get(&view).and_then(|e| e.parent);
        }
    }

    pub fn draw(&mut self, cx: &mut App) -> Option<DrawnFrame> {
        if !self.is_dirty() {
            return None;
        }
        for callback in std::mem::take(&mut self.next_frame) {
            callback(self, cx);
        }
        self.animating = false;
        let root = self.root.clone()?;
        let refreshing = std::mem::take(&mut self.refreshing);
        frame_counts::begin_frame(self.id, refreshing);
        self.drawing = true;
        std::mem::swap(&mut self.global_ids, &mut self.last_global_ids);
        self.global_ids.clear();
        let access_ids = self.access_ids.get_mut();
        std::mem::swap(&mut access_ids.now, &mut access_ids.last);
        access_ids.now.clear();
        self.reusable.clear();
        if !refreshing {
            self.reusable.extend(
                self.rendered
                    .views
                    .keys()
                    .filter(|v| !self.dirty_views.contains(v))
                    .copied(),
            );
        }
        self.next = std::mem::take(&mut self.spare);
        self.open_views.clear();
        self.reused.clear();
        self.view_states.clear();
        self.pending_access.clear();
        self.layout.clear();
        self.rendered_this_frame.clear();
        text_selection::listen(self, cx);
        let mut element = root.into_any_element();
        let available = self.viewport.map(AvailableSpace::Definite);
        self.bands.push(Band::Canvas);
        element.prepaint_as_root(Point::default(), available, self, cx);
        let mut deferred = std::mem::take(&mut self.deferred_draws);
        deferred.sort_by_key(|(priority, _, _)| *priority);
        for (_, origin, child) in &mut deferred {
            self.with_absolute_element_offset(*origin, |window| child.prepaint(window, cx));
        }
        element.paint(self, cx);
        let over_card = planted("panel-over-card-band");
        if !over_card {
            for (_, _, child) in &mut deferred {
                child.paint(self, cx);
            }
        }
        self.bands.pop();
        if let Some(prompt) = self.prompt.clone() {
            let mut prompt = prompt.into_any_element();
            self.bands.push(Band::Card);
            prompt.prepaint_as_root(Point::default(), available, self, cx);
            prompt.paint(self, cx);
            self.bands.pop();
        }
        if over_card {
            self.bands.push(Band::Card);
            for (_, _, child) in &mut deferred {
                child.paint(self, cx);
            }
            self.bands.pop();
        }
        let tooltip = self.next.tooltip.take().filter(|_| self.prompt.is_none());
        if let Some(request) = tooltip {
            self.bands.push(Band::Overlay);
            self.paint_tooltip(request, cx);
            self.bands.pop();
        }
        let damage = damage(
            &self.rendered.scene,
            &self.next.scene,
            &mut self.damage_keys,
        );
        let mut spare = std::mem::replace(&mut self.rendered, std::mem::take(&mut self.next));
        spare.clear();
        self.spare = spare;
        self.dirty_views.clear();
        self.dirty = false;
        self.drawing = false;
        self.update_hit_test();
        if self.pointer_inside {
            let position = self.mouse_position;
            self.simulate_mouse_move(position, cx);
        }
        self.counts.frames += 1;
        self.counts.views_rendered += self.rendered_this_frame.len() as u64;
        self.counts
            .views_painted
            .clone_from(&self.rendered_this_frame);
        self.counts.damage.clone_from(&damage);
        frame_counts::end_frame(&self.rendered_this_frame, self.layout.node_count() as u64);
        self.tell_client();
        Some(DrawnFrame {
            damage,
            views_rendered: self.rendered_this_frame.clone(),
        })
    }

    pub(crate) fn request_tooltip(&mut self, request: TooltipRequest) {
        self.next.tooltip = Some(request);
    }

    fn paint_tooltip(&mut self, request: TooltipRequest, cx: &mut App) {
        let mut element = request.view.into_any_element();
        let size = element.layout_as_root(AvailableSpace::min_size(), self, cx);
        let at = request.mouse_position;
        let viewport = self.viewport_size();
        let mut origin = at
            + Point {
                x: px(1.),
                y: px(1.),
            };
        if origin.x + size.width > viewport.width {
            origin.x = (at.x - size.width - px(1.)).max(px(0.));
        }
        if origin.y + size.height > viewport.height {
            origin.y = (at.y - size.height - px(1.)).max(px(0.));
        }
        element.prepaint_at(origin, self, cx);
        element.paint(self, cx);
    }
}
