use deep_canvas_marks::scene::{Layer, Mark};

use super::Session;

pub(super) fn moves(session: &Session, layer: &Layer) -> bool {
    layer.marks.iter().any(|m| match &m.mark {
        Mark::Image { item, .. } => {
            session.players.contains_key(item) || session.anim.asked.contains_key(item)
        }
        Mark::Text { item, .. } => {
            (session.moving).contains(item.split('#').next().unwrap_or(item))
        }
        _ => false,
    })
}
