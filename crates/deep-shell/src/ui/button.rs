// Copyright 2024 - 2026 Longbridge <https://longbridge.com>
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0
use std::rc::Rc;

use accesskit::Role;

use super::app::App;
use super::div::{div, Div, InteractiveElement, Stateful, StatefulInteractiveElement};
use super::element::{
    AnyElement, Component, ElementId, FluentBuilder, IntoElement, ParentElement, RenderOnce,
    SharedString,
};
use super::events::{ClickEvent, MouseButton};
use super::geometry::relative;
use super::style::{Style, Styled};
use super::test_support::{ObservedElement, TestSupportExt};
use super::window::Window;

type ClickHandler = Rc<dyn Fn(&ClickEvent, &mut Window, &mut App)>;

pub struct Button {
    id: ElementId,
    base: ObservedElement<Stateful<Div>>,
    disabled: bool,
    children: Vec<AnyElement>,
    on_click: Option<ClickHandler>,
    accessibility_label: Option<SharedString>,
}

impl Button {
    pub fn new(id: impl Into<ElementId>) -> Self {
        let id = id.into();
        Self {
            base: div()
                .id(id.clone())
                .test_support()
                .flex()
                .items_center()
                .justify_center()
                .line_height(relative(1.)),
            id,
            disabled: false,
            children: Vec::new(),
            on_click: None,
            accessibility_label: None,
        }
    }

    pub fn disabled(mut self, disabled: bool) -> Self {
        self.disabled = disabled;
        self
    }

    pub fn accessibility_label(mut self, label: impl Into<SharedString>) -> Self {
        self.accessibility_label = Some(label.into());
        self
    }

    pub fn on_click(
        mut self,
        handler: impl Fn(&ClickEvent, &mut Window, &mut App) + 'static,
    ) -> Self {
        self.on_click = Some(Rc::new(handler));
        self
    }
}

impl Styled for Button {
    fn style(&mut self) -> &mut Style {
        self.base.style()
    }
}

impl ParentElement for Button {
    fn extend(&mut self, elements: impl IntoIterator<Item = AnyElement>) {
        self.children.extend(elements);
    }
}

impl RenderOnce for Button {
    fn render(self, window: &mut Window, cx: &mut App) -> impl IntoElement {
        let focus_handle = window
            .use_keyed_state(self.id.clone(), cx, |window, _| window.focus_handle())
            .read(cx)
            .clone();
        let disabled = self.disabled;
        self.base
            .role(Role::Button)
            .when_some(self.accessibility_label, |this, label| {
                this.aria_label(label)
            })
            .when(!disabled || focus_handle.is_focused(window), |this| {
                this.track_focus(&focus_handle.tab_index(0).tab_stop(!disabled))
            })
            .when(disabled, |this| {
                this.on_mouse_down(MouseButton::Left, |_, _, cx| {
                    cx.stop_propagation();
                })
            })
            .when_some(
                (!disabled).then_some(self.on_click).flatten(),
                |this, on_click| {
                    this.on_click(move |event, window, cx| {
                        on_click(event, window, cx);
                    })
                },
            )
            .children(self.children)
            .aria_disabled(disabled)
    }
}

impl IntoElement for Button {
    type Element = Component<Button>;
    fn into_element(self) -> Component<Button> {
        Component::new(self)
    }
}
