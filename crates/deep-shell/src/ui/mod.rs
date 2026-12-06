mod access;
mod app;
mod canvas;
mod color;
mod div;
mod element;
mod events;
mod executor;
mod geometry;
mod keys;
mod layout;
mod platform;
mod render;
mod scene;
mod style;
mod text;
mod window;

pub use accesskit::Role;

pub use app::{
    AnyEntity, App, AppContext, AsyncApp, ClipboardItem, Context, Entity, EntityId, EventEmitter,
    Global, Subscription, WeakEntity,
};
pub use canvas::{canvas, Canvas};
pub use color::{
    black, hsla, rgb, rgba, transparent_black, transparent_white, white, Fill, Hsla, Rgba,
};
pub use div::{
    div, Div, InteractiveElement, Interactivity, ScrollHandle, Stateful,
    StatefulInteractiveElement, StyleRefinement,
};
pub use element::{
    AnyElement, AnyView, AnyWeakView, Component, Element, ElementId, Empty, FluentBuilder,
    GlobalElementId, InspectorElementId, IntoElement, ParentElement, Render, RenderOnce,
    SharedString,
};
pub use events::{
    ClickEvent, DispatchPhase, FileDropEvent, KeyDownEvent, KeyUpEvent, KeyboardButton,
    KeyboardClickEvent, ModifiersChangedEvent, MouseButton, MouseClickEvent, MouseDownEvent,
    MouseExitEvent, MouseMoveEvent, MouseUpEvent, NavigationDirection, PlatformInput, ScrollDelta,
    ScrollWheelEvent, TouchPhase,
};
pub use executor::{BackgroundExecutor, Dispatcher, ForegroundExecutor, Task};
pub use geometry::*;
pub use keys::{
    Action, KeyBinding, KeyBindingContextPredicate, KeyContext, Keymap, Keystroke, Modifiers,
    NoAction, OperatingSystem,
};
pub use layout::{AvailableSpace, LayoutId};
pub use access::{node_id as access_node_id, tree as access_tree, WINDOW_NODE};
pub use platform::{application, keystroke, Application};
pub use render::{Offscreen, Renderer, ATLAS_PAGES};
pub use scene::{damage, paint_order, ImageFrame, Paint, Primitive, RenderImage};
pub use style::*;
pub use text::Text;
pub use window::{
    fill, outline, quad, AccessNode, AnyWindowHandle, ContentMask, DrawnFrame, FocusHandle,
    FocusId, Focusable, FrameCounts, Hitbox, HitboxBehavior, HitboxId, PaintQuad, TextRun,
    TextSystem, Window, WindowHandle, WindowId, WindowOptions,
};

pub mod prelude {
    pub use super::{
        AppContext, Element, FluentBuilder, InteractiveElement, IntoElement, ParentElement, Render,
        RenderOnce, StatefulInteractiveElement, Styled,
    };
}
