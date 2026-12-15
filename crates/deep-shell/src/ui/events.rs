use std::any::Any;
use std::path::PathBuf;

use super::geometry::{px, Pixels, Point};
use super::keys::{Keystroke, Modifiers};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum MouseButton {
    Left,
    Right,
    Middle,
    Navigate(NavigationDirection),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum NavigationDirection {
    Back,
    Forward,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DispatchPhase {
    Capture,
    Bubble,
}

impl DispatchPhase {
    pub fn bubble(self) -> bool {
        self == DispatchPhase::Bubble
    }

    pub fn capture(self) -> bool {
        self == DispatchPhase::Capture
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum TouchPhase {
    Started,
    #[default]
    Moved,
    Ended,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum ScrollDelta {
    Pixels(Point<Pixels>),
    Lines(Point<f32>),
}

impl Default for ScrollDelta {
    fn default() -> Self {
        ScrollDelta::Lines(Point { x: 0., y: 0. })
    }
}

impl ScrollDelta {
    pub fn precise(&self) -> bool {
        matches!(self, ScrollDelta::Pixels(_))
    }

    pub fn pixel_delta(&self, line_height: Pixels) -> Point<Pixels> {
        match self {
            ScrollDelta::Pixels(p) => *p,
            ScrollDelta::Lines(l) => Point {
                x: px(l.x * line_height.0),
                y: px(l.y * line_height.0),
            },
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct KeyDownEvent {
    pub keystroke: Keystroke,
    pub is_held: bool,
    pub prefer_character_input: bool,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct KeyUpEvent {
    pub keystroke: Keystroke,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Capslock {
    pub on: bool,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct ModifiersChangedEvent {
    pub modifiers: Modifiers,
    pub capslock: Capslock,
}

#[derive(Clone, Debug, PartialEq)]
pub struct MouseDownEvent {
    pub button: MouseButton,
    pub position: Point<Pixels>,
    pub modifiers: Modifiers,
    pub click_count: usize,
    pub first_mouse: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct MouseUpEvent {
    pub button: MouseButton,
    pub position: Point<Pixels>,
    pub modifiers: Modifiers,
    pub click_count: usize,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct MouseMoveEvent {
    pub position: Point<Pixels>,
    pub pressed_button: Option<MouseButton>,
    pub modifiers: Modifiers,
}

impl MouseMoveEvent {
    pub fn dragging(&self) -> bool {
        self.pressed_button == Some(MouseButton::Left)
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct MouseExitEvent {
    pub position: Point<Pixels>,
    pub pressed_button: Option<MouseButton>,
    pub modifiers: Modifiers,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct ScrollEvent {
    pub position: Point<Pixels>,
    pub delta: ScrollDelta,
    pub modifiers: Modifiers,
    pub touch_phase: TouchPhase,
}

pub type ScrollWheelEvent = ScrollEvent;

#[derive(Clone, Debug, PartialEq)]
pub enum FileDropEvent {
    Entered {
        position: Point<Pixels>,
        paths: Vec<PathBuf>,
    },
    Pending {
        position: Point<Pixels>,
    },
    Submit {
        position: Point<Pixels>,
    },
    Exited,
}

#[derive(Clone, Debug, PartialEq)]
pub enum ClickEvent {
    Mouse(MouseClickEvent),
    Keyboard(KeyboardClickEvent),
}

#[derive(Clone, Debug, PartialEq)]
pub struct MouseClickEvent {
    pub down: MouseDownEvent,
    pub up: MouseUpEvent,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct KeyboardClickEvent {
    pub button: KeyboardButton,
    pub bounds: super::geometry::Bounds<Pixels>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub enum KeyboardButton {
    #[default]
    Enter,
    Space,
}

impl ClickEvent {
    pub fn modifiers(&self) -> Modifiers {
        match self {
            ClickEvent::Mouse(m) => m.up.modifiers,
            ClickEvent::Keyboard(_) => Modifiers::default(),
        }
    }

    pub fn position(&self) -> Point<Pixels> {
        match self {
            ClickEvent::Mouse(m) => m.up.position,
            ClickEvent::Keyboard(k) => k.bounds.center(),
        }
    }

    pub fn click_count(&self) -> usize {
        match self {
            ClickEvent::Mouse(m) => m.up.click_count,
            ClickEvent::Keyboard(_) => 1,
        }
    }

    pub fn is_keyboard(&self) -> bool {
        matches!(self, ClickEvent::Keyboard(_))
    }

    pub fn standard_click(&self) -> bool {
        match self {
            ClickEvent::Mouse(m) => m.down.button == MouseButton::Left,
            ClickEvent::Keyboard(_) => true,
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum PlatformInput {
    KeyDown(KeyDownEvent),
    KeyUp(KeyUpEvent),
    ModifiersChanged(ModifiersChangedEvent),
    MouseDown(MouseDownEvent),
    MouseUp(MouseUpEvent),
    MouseMove(MouseMoveEvent),
    MouseExited(MouseExitEvent),
    ScrollWheel(ScrollEvent),
    FileDrop(FileDropEvent),
}

impl PlatformInput {
    pub fn mouse_position(&self) -> Option<Point<Pixels>> {
        match self {
            PlatformInput::MouseDown(e) => Some(e.position),
            PlatformInput::MouseUp(e) => Some(e.position),
            PlatformInput::MouseMove(e) => Some(e.position),
            PlatformInput::MouseExited(e) => Some(e.position),
            PlatformInput::ScrollWheel(e) => Some(e.position),
            _ => None,
        }
    }

    pub fn mouse_event(&self) -> Option<&dyn Any> {
        match self {
            PlatformInput::MouseDown(e) => Some(e),
            PlatformInput::MouseUp(e) => Some(e),
            PlatformInput::MouseMove(e) => Some(e),
            PlatformInput::MouseExited(e) => Some(e),
            PlatformInput::ScrollWheel(e) => Some(e),
            _ => None,
        }
    }
}

macro_rules! into_input {
    ($($event:ident => $variant:ident),*) => {$(
        impl From<$event> for PlatformInput {
            fn from(e: $event) -> PlatformInput {
                PlatformInput::$variant(e)
            }
        }
    )*};
}

into_input!(
    KeyDownEvent => KeyDown,
    KeyUpEvent => KeyUp,
    ModifiersChangedEvent => ModifiersChanged,
    MouseDownEvent => MouseDown,
    MouseUpEvent => MouseUp,
    MouseMoveEvent => MouseMove,
    MouseExitEvent => MouseExited,
    ScrollEvent => ScrollWheel,
    FileDropEvent => FileDrop
);
