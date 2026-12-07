// The bar's drag and double click follow gpui-component's TitleBar (longbridge/gpui-kit e97fe43,
// crates/component/src/title_bar.rs). Copyright 2024 - 2026 Longbridge. SPDX-License-Identifier: Apache-2.0

use deep_shell::ui::{prelude::FluentBuilder as _, *};

use crate::{brand, chrome, views::observed};

pub fn window_options() -> WindowOptions {
    WindowOptions {
        titlebar: Some(TitlebarOptions {
            title: None,
            appears_transparent: true,
            traffic_light_position: Some(point(px(9.), px(9.))), // size-literal-exception: where macOS's traffic lights sit in the bar (#4375); review 2027-04-30
        }),
        app_owns_titlebar_drag: true,
        ..Default::default()
    }
}

pub fn bar(window: &Window) -> TitleBar {
    let dark = chrome::is_dark(window);
    let chrome = chrome::of(window);
    let ink = if dark {
        chrome.ink_primary
    } else {
        rgb(brand::INK).into()
    };
    TitleBar {
        ground: chrome.raised,
        mark: observed("title-bar-mark").flex().items_center().child(
            svg()
                .data(brand::TITLE_BAR_MARK)
                .size(px(brand::TITLE_BAR_MARK_PX)) // size-literal-exception: the kit's artwork at brand/surfaces.json's size (#79); review 2027-04-30
                .text_color(ink),
        ),
    }
}

pub struct TitleBar {
    ground: Hsla,
    mark: deep_shell::ui::ObservedElement<Stateful<Div>>,
}

impl IntoElement for TitleBar {
    type Element = Component<TitleBar>;

    fn into_element(self) -> Component<TitleBar> {
        Component::new(self)
    }
}

impl RenderOnce for TitleBar {
    fn render(self, window: &mut Window, cx: &mut App) -> impl IntoElement {
        let moving = window.use_state(cx, |_, _| false);
        let (pressed, released, moved) = (moving.clone(), moving.clone(), moving);
        div()
            .id("title-bar")
            .flex()
            .flex_shrink_0()
            .items_center()
            .h(px(34.)) // size-literal-exception: macOS's title bar height, as gpui-component drew it (#4375); review 2027-04-30
            .pl(px(80.)) // size-literal-exception: room for macOS's traffic lights (#4375); review 2027-04-30
            .bg(self.ground)
            .when(cfg!(target_os = "macos"), |bar| {
                bar.on_click(|event, window, _| {
                    if event.click_count() == 2 {
                        window.titlebar_double_click();
                    }
                })
            })
            .on_mouse_down(MouseButton::Left, move |_, window, cx| {
                let start = !window.default_prevented();
                pressed.update(cx, |moving, _| *moving = start);
                deep_shell::ui::GlobalState::suppress_text_selection(cx);
            })
            .on_mouse_up(MouseButton::Left, move |_, _, cx| {
                released.update(cx, |moving, _| *moving = false);
            })
            .on_mouse_move(move |event: &MouseMoveEvent, window, cx| {
                let start = event.pressed_button == Some(MouseButton::Left) && *moved.read(cx);
                moved.update(cx, |moving, _| *moving = false);
                if start {
                    deep_shell::ui::TextSelection::end(window, cx);
                    cx.stop_active_drag(window);
                    window.start_window_move();
                }
            })
            .child(self.mark)
    }
}
