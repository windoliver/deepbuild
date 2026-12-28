//! Issue #882: a script panel reads its colors as `color.*` from gpui-base's semantic theme, so the app fills
//! that theme from the look's roles in the window's appearance. gpui's test window can't be set to dark from
//! outside gpui, so dark is the replica's way in, `chrome::force_dark`.

use std::sync::Arc;
use std::time::{Duration, Instant};

use deep_app::chrome;
use deep_app::show::{CanvasPanel, Presented};
use deep_shell::ui::{div, App, Bounds, Dispatcher, Hsla, Paint, Pixels, Primitive};
use deep_shell::ui::{Render, TestAppContext, WindowOptions};
use deep_shell::ui::{Theme, ThemeAppearance};
use serde_json::json;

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

fn colored(painted: &Primitive) -> Option<(Bounds<Pixels>, [Hsla; 2])> {
    let colors = match &painted.paint {
        Paint::Quad {
            background,
            border_color,
            ..
        } => [*background, *border_color],
        Paint::Glyph { color, .. } | Paint::Path { color, .. } => [*color; 2],
        _ => return None,
    };
    Some((painted.bounds, colors))
}

fn painted_over_a_refused_scene(dark: bool) -> Vec<(Bounds<Pixels>, [Hsla; 2])> {
    chrome::force_dark(Some(dark));
    let layer = json!({"layer": "main", "owner": {"writer": "agent-a"}, "band": "agent",
        "outline": true, "name": "Agent A", "scene": "0".repeat(64)});
    let page = json!({"doc": "a", "rev": 1, "rect": [0, 0, 320, 240], "layers": [layer]});
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let panel = cx.new(|cx| {
        let mut panel = CanvasPanel::new(std::env::temp_dir());
        panel.present(Presented::from_json(&page).expect("the page reads"), cx);
        panel
    });
    let window = cx.open_window(WindowOptions::default(), |_, _| panel.clone());
    let id = window.expect("a window").window_id();
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(20) {
        let refused = !panel.read(cx).refused().is_empty();
        cx.update_window(id, |window, _| window.refresh());
        cx.draw_window(id).expect("a frame");
        let painted = cx.update_window(id, |window, _| {
            let marked = |p: &Primitive| matches!(p.paint, Paint::Path { .. });
            let shown = refused && window.scene().iter().any(marked);
            shown.then(|| window.scene().iter().filter_map(colored).collect())
        });
        if let Some(painted) = painted.expect("the window is open") {
            chrome::force_dark(None);
            return painted;
        }
        // deadline: the reason comes from the view's own thread; this paces the look for it
        std::thread::sleep(Duration::from_millis(5));
    }
    panic!("the reason and the markers never show");
}

#[test]
fn a_page_in_a_dark_window_lies_on_a_light_sheet_and_the_app_draws_over_it_as_in_a_light_one() {
    deep_app::hub::set_local(Some(Arc::new(|_, _| {
        let marker = |axis: &str, x: i64| json!({"axis": axis, "pos": [x, 40], "focused": true});
        let axes = json!({"markers": [marker("+x", 280), marker("-x", 200)]});
        Ok(json!({"state": {"camera": {}, "axes": axes}}))
    })));
    let light = painted_over_a_refused_scene(false);
    let dark = painted_over_a_refused_scene(true);
    let sheet = chrome::chrome(false).ground;
    assert_eq!((dark[0].1[0], &dark[1..]), (sheet, &light[..]));
}
