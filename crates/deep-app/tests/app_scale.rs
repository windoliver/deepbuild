use deep_app::chrome;
use deep_app::frame::Kept;
use deep_app::views::{Layout, Shell};
use deep_shell::ui::{
    point, px, size, AnyWindowHandle, Bounds, Pixels, TestAppContext, WindowBounds, WindowOptions,
};

fn shell(cx: &mut TestAppContext, kept: Option<Kept>) -> AnyWindowHandle {
    cx.update(|cx| {
        let options = WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(Bounds {
                origin: point(px(0.), px(0.)),
                size: size(px(1512.), px(982.)),
            })),
            ..Default::default()
        };
        cx.open_window(options, |window, cx| {
            cx.new(|cx| {
                let mut shell = Shell::new(&Layout::app(false), window, cx);
                if let Some(kept) = kept {
                    shell.keep(kept, window, cx);
                }
                shell
            })
        })
    })
    .unwrap()
    .into()
}

fn list(window: AnyWindowHandle, cx: &mut TestAppContext) -> Option<Pixels> {
    cx.update_window(window, |root, _, cx| {
        let shell = root.downcast::<Shell>().ok().unwrap();
        shell.read(cx).regions.read(cx).list_width()
    })
    .unwrap()
}

#[test]
fn the_key_grows_the_window_it_is_pressed_in_and_a_kept_list_opens_at_its_share_of_any_scale() {
    let home = std::env::temp_dir().join(format!("da1651-app-scale-{}", std::process::id()));
    std::env::set_var("HOME", &home);
    std::env::set_var("USERPROFILE", &home);
    std::env::set_var("LOCALAPPDATA", home.join("Local"));
    let cx = &mut TestAppContext::single();
    cx.update(|cx| {
        deep_app::init(cx);
    });
    let window = shell(cx, None);
    let opened = list(window, cx);
    cx.update_window(window, |_, _, cx| chrome::keep_scale(150, cx))
        .unwrap();
    let grown = list(window, cx);
    let kept = Kept {
        list: Some(260.),
        ..Default::default()
    };
    let window = shell(cx, Some(kept));
    let reopened = list(window, cx);
    let _ = std::fs::remove_dir_all(&home);
    assert_eq!(
        [opened, grown, reopened],
        [Some(px(260.)), Some(px(390.)), Some(px(390.))]
    );
}
