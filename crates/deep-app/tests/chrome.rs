//! Issue #882: a script panel reads its colors as `color.*` from gpui-base's semantic theme, so the app fills
//! that theme from the look's roles in the window's appearance. gpui's test window can't be set to dark from
//! outside gpui, so dark is the replica's way in, `chrome::force_dark`.

use deep_app::chrome;
use deep_shell::ui::{div, Render, TestAppContext, WindowOptions};
use deep_shell::ui::{Theme, ThemeAppearance};

struct Empty;

impl Render for Empty {
    fn render(
        &mut self,
        _: &mut deep_shell::ui::Window,
        _: &mut deep_shell::ui::Context<Self>,
    ) -> impl deep_shell::ui::IntoElement {
        div()
    }
}

fn theme_in(cx: &mut TestAppContext, dark: Option<bool>) -> Theme {
    cx.update(|cx| {
        deep_app::init(cx);
    });
    chrome::force_dark(dark);
    cx.update(|cx| {
        deep_shell::ui::open_window(WindowOptions::default(), cx, |window, cx| {
            chrome::follow(window, cx);
            cx.new(|_| Empty)
        })
        .expect("open window");
        Theme::global(cx)
    })
}

#[test]
fn a_script_panels_theme_is_the_looks_light_roles() {
    let cx = &mut TestAppContext::single();
    let theme = theme_in(cx, None);
    let (colors, light) = (theme.tokens.colors, chrome::chrome(false));
    assert_eq!(theme.appearance, ThemeAppearance::Light);
    assert_eq!(colors.background, light.ground);
    assert_eq!(colors.foreground, light.ink_primary);
    assert_eq!(colors.surface, light.raised);
    assert_eq!(colors.border, light.divider);
    assert_eq!(colors.primary, light.accent);
}

#[test]
fn with_macos_in_dark_a_script_panels_theme_is_the_looks_dark_roles() {
    let cx = &mut TestAppContext::single();
    let theme = theme_in(cx, Some(true));
    chrome::force_dark(None);
    let (colors, dark) = (theme.tokens.colors, chrome::chrome(true));
    assert_eq!(theme.appearance, ThemeAppearance::Dark);
    assert_eq!(colors.background, dark.ground);
    assert_eq!(colors.foreground, dark.ink_primary);
    assert_eq!(colors.surface, dark.raised);
    assert_eq!(colors.border, dark.divider);
    // An alpha role goes in opaque, as it shows over the ground: a script's colors carry no alpha.
    assert_eq!(colors.muted.a, 1.);
    assert_ne!(colors.muted, dark.ground);
}
