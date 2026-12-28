use deep_canvas_marks::key::{ContentKey, KeyBuilder};
use deep_canvas_marks::look::Look;

use crate::Theme;

pub(super) fn look_key(look: &Look, theme: Theme) -> ContentKey {
    let (palette, alpha, ty) = match theme {
        Theme::Light => (&look.light, &look.light_alpha, &look.light_type),
        Theme::Dark => (&look.dark, &look.dark_alpha, &look.dark_type),
    };
    let mut k = KeyBuilder::new("look@marks2d.1");
    for (role, rgb) in palette {
        k.text(role).bytes(rgb);
    }
    for (role, rgba) in alpha {
        k.text(role).bytes(rgba);
    }
    for (font, family) in &ty.fonts {
        k.text(font).text(family);
    }
    k.int(ty.fallback.len() as i64);
    for family in &ty.fallback {
        k.text(family);
    }
    if let Some(status) = &look.status {
        for (state, rgb) in status.in_theme(theme.name()) {
            k.text(state).bytes(rgb);
        }
    }
    k.finish()
}
