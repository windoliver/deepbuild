// Copyright 2024 - 2026 Longbridge <https://longbridge.com>
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use crate::ui::app::App;
use crate::ui::element::ElementId;
use crate::ui::events::{
    KeyDownEvent, KeyUpEvent, ModifiersChangedEvent, MouseButton, MouseDownEvent, MouseMoveEvent,
    MouseUpEvent, PlatformInput, ScrollDelta, ScrollEvent, Shifts,
};
use crate::ui::geometry::{Bounds, Pixels, Point};
use crate::ui::keys::{Keystroke, Modifiers};
use crate::ui::window::Window;

use super::draw_now;

#[derive(Clone, Debug)]
pub struct ElementSnapshot {
    bounds: Bounds<Pixels>,
    visible: bool,
    label: Option<String>,
}

impl ElementSnapshot {
    pub fn bounds(&self) -> Bounds<Pixels> {
        self.bounds
    }

    pub fn visible(&self) -> bool {
        self.visible
    }

    pub fn label(&self) -> Option<&str> {
        self.label.as_deref()
    }
}

pub trait TestWindowExt {
    fn find(&self, id: impl Into<ElementId>) -> ElementSnapshot;
    fn try_find(&self, id: impl Into<ElementId>) -> Option<ElementSnapshot>;
    fn render_frame(&mut self, cx: &mut App);
    fn click(&mut self, id: impl Into<ElementId>, cx: &mut App);
    fn scroll(&mut self, id: impl Into<ElementId>, delta: ScrollDelta, cx: &mut App);
    fn press(&mut self, key: &str, cx: &mut App);
    fn input(&mut self, text: &str, cx: &mut App);
}

fn snapshot(window: &Window, id: &ElementId) -> Option<ElementSnapshot> {
    let selector = id.to_string();
    let bounds = window.debug_bounds(&selector)?;
    let label = window
        .access_nodes()
        .iter()
        .find(|node| {
            node.bounds == bounds
                && node
                    .id
                    .as_deref()
                    .is_some_and(|path| path.rsplit('/').next() == Some(selector.as_str()))
        })
        .and_then(|node| node.label.clone())
        .or_else(|| window.debug_label(&selector).map(str::to_owned));
    Some(ElementSnapshot {
        bounds,
        visible: bounds.intersects(&window.bounds()),
        label,
    })
}

fn require(window: &Window, id: &ElementId) -> ElementSnapshot {
    snapshot(window, id).unwrap_or_else(|| {
        panic!("missing ElementId {id:?}: observe it with .test_support() and draw a frame first")
    })
}

fn target_position(window: &Window, id: &ElementId) -> Point<Pixels> {
    let target = require(window, id);
    assert!(target.visible(), "ElementId {id:?} is not visible");
    target.bounds().center()
}

fn send(window: &mut Window, event: impl Into<PlatformInput>, cx: &mut App) {
    window.dispatch_event(event.into(), cx);
    draw_now(window, cx);
}

fn move_pointer(window: &mut Window, position: Point<Pixels>, cx: &mut App) {
    let modifiers = window.modifiers();
    send(
        window,
        MouseMoveEvent {
            position,
            pressed_button: None,
            modifiers,
        },
        cx,
    );
}

fn key(window: &mut Window, keystroke: Keystroke, cx: &mut App) {
    window.dispatch_event(
        KeyDownEvent {
            keystroke: keystroke.clone(),
            is_held: false,
            prefer_character_input: false,
        }
        .into(),
        cx,
    );
    send(window, KeyUpEvent { keystroke }, cx);
}

impl TestWindowExt for Window {
    fn find(&self, id: impl Into<ElementId>) -> ElementSnapshot {
        require(self, &id.into())
    }

    fn try_find(&self, id: impl Into<ElementId>) -> Option<ElementSnapshot> {
        snapshot(self, &id.into())
    }

    fn render_frame(&mut self, cx: &mut App) {
        draw_now(self, cx);
    }

    fn click(&mut self, id: impl Into<ElementId>, cx: &mut App) {
        self.render_frame(cx);
        let position = target_position(self, &id.into());
        move_pointer(self, position, cx);
        let modifiers: Modifiers = self.modifiers();
        send(
            self,
            MouseDownEvent {
                button: MouseButton::Left,
                position,
                modifiers,
                click_count: 1,
                first_mouse: false,
            },
            cx,
        );
        send(
            self,
            MouseUpEvent {
                button: MouseButton::Left,
                position,
                modifiers,
                click_count: 1,
            },
            cx,
        );
    }

    fn scroll(&mut self, id: impl Into<ElementId>, delta: ScrollDelta, cx: &mut App) {
        self.render_frame(cx);
        let position = target_position(self, &id.into());
        move_pointer(self, position, cx);
        let modifiers = self.modifiers();
        send(
            self,
            ScrollEvent {
                position,
                delta,
                modifiers,
                ..Default::default()
            },
            cx,
        );
    }

    fn press(&mut self, keystroke: &str, cx: &mut App) {
        let keystroke = Keystroke::parse(keystroke)
            .unwrap_or_else(|error| panic!("invalid test keystroke: {error:?}"));
        self.render_frame(cx);
        let shift = keystroke.modifiers.shift;
        let held = |left: bool| ModifiersChangedEvent {
            modifiers: Modifiers {
                shift: left,
                ..keystroke.modifiers
            },
            shifts: Shifts { left, right: false },
            ..Default::default()
        };
        if shift {
            self.dispatch_event(held(true).into(), cx);
        }
        key(self, keystroke.clone(), cx);
        if shift {
            self.dispatch_event(held(false).into(), cx);
        }
    }

    fn input(&mut self, text: &str, cx: &mut App) {
        self.render_frame(cx);
        for character in text.chars() {
            let typed = character.to_string();
            key(
                self,
                Keystroke {
                    modifiers: Modifiers::default(),
                    key: typed.to_lowercase(),
                    key_char: Some(typed),
                },
                cx,
            );
        }
    }
}
