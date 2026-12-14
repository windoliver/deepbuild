use deep_shell::ui::*;

use super::Card;
use crate::chrome::sizes;

impl Card {
    pub(crate) fn frame_drawn(&mut self, window: &Window, cx: &mut Context<Self>) {
        let drawn = std::mem::take(&mut *self.pictures.borrow_mut());
        let Some(controller) = self.controller.as_mut() else {
            return;
        };
        let listed = controller.listed();
        let ratio = window.scale_factor();
        let size = window.viewport_size();
        let shown = Bounds::new(point(px(0.), px(0.)), size);
        let shown = match self.view.get() {
            Some(view) if !crate::plain::planted("zero-column-arms") => view.intersect(&shown),
            _ => shown,
        };
        let mut best: std::collections::HashMap<String, crate::pictures::Drawn> =
            Default::default();
        for (hash, bounds) in drawn {
            let Some(picture) = listed.iter().find(|p| p.hash == hash) else {
                continue;
            };
            let slack = sizes().hairline / 2.;
            let inside = |b: &Bounds<Pixels>| {
                b.left() >= shown.left() - slack
                    && b.top() >= shown.top() - slack
                    && b.right() <= shown.right() + slack
                    && b.bottom() <= shown.bottom() + slack
            };
            let d = crate::pictures::Drawn {
                scale: f64::from(f32::from(bounds.size.width) * ratio) / f64::from(picture.size[0]),
                whole: window.is_visible() && inside(&bounds),
            };
            let better = best
                .get(&hash)
                .is_none_or(|b| (d.whole, d.scale) > (b.whole, b.scale));
            if better {
                best.insert(hash, d);
            }
        }
        if controller.drawn(&best, crate::views::now()) {
            let card = cx.entity().downgrade();
            cx.defer(move |cx| {
                card.update(cx, |_, cx| cx.notify()).ok();
            });
        }
    }
}
