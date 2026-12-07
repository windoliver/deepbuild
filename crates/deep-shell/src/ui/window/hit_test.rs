use super::super::geometry::{Bounds, Pixels, Point};
use super::super::style::CursorStyle;
use super::{HitTest, Hitbox, HitboxBehavior, HitboxId, Window};

impl Window {
    pub fn hitboxes(&self) -> &[Hitbox] {
        &self.rendered.hitboxes
    }

    pub fn hits_at(&self, position: Point<Pixels>) -> Vec<HitboxId> {
        hit_test(&self.rendered.hitboxes, position).0
    }

    pub(super) fn update_hit_test(&mut self) {
        let HitTest {
            hovered,
            scrollable,
        } = &mut self.hit_test;
        hit_test_into(
            &self.rendered.hitboxes,
            self.mouse_position,
            hovered,
            scrollable,
        );
    }

    pub fn cursor_style(&self) -> CursorStyle {
        self.rendered
            .cursors
            .iter()
            .rev()
            .find(|(id, _)| self.hit_test.hovered.contains(id))
            .map(|(_, style)| *style)
            .unwrap_or_default()
    }

    pub fn insert_hitbox(&mut self, bounds: Bounds<Pixels>, behavior: HitboxBehavior) -> Hitbox {
        let id = HitboxId(self.next_hitbox);
        self.next_hitbox += 1;
        let hitbox = Hitbox {
            id,
            bounds,
            content_mask: self.content_mask(),
            behavior,
            element: (!self.id_stack.is_empty()).then(|| self.global_id()),
        };
        self.next.hitboxes.push(hitbox.clone());
        hitbox
    }

    pub fn set_cursor_style(&mut self, style: CursorStyle, hitbox: &Hitbox) {
        self.next.cursors.push((hitbox.id, style));
    }
}

fn hit_test(hitboxes: &[Hitbox], position: Point<Pixels>) -> (Vec<HitboxId>, Vec<HitboxId>) {
    let mut hovered = Vec::new();
    let mut scrollable = Vec::new();
    hit_test_into(hitboxes, position, &mut hovered, &mut scrollable);
    (hovered, scrollable)
}

fn hit_test_into(
    hitboxes: &[Hitbox],
    position: Point<Pixels>,
    hovered: &mut Vec<HitboxId>,
    scrollable: &mut Vec<HitboxId>,
) {
    hovered.clear();
    scrollable.clear();
    let mut blocked = false;
    for hitbox in hitboxes.iter().rev() {
        let inside =
            hitbox.content_mask.bounds.contains(&position) && hitbox.bounds.contains(&position);
        if !inside {
            continue;
        }
        if !blocked {
            hovered.push(hitbox.id);
        }
        scrollable.push(hitbox.id);
        match hitbox.behavior {
            HitboxBehavior::Normal => {}
            HitboxBehavior::BlockMouseExceptScroll => blocked = true,
            HitboxBehavior::BlockMouse => break,
        }
    }
}
