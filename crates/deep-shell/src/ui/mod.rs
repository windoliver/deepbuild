mod access;
mod animation;
mod app;
mod canvas;
mod color;
mod display;
mod div;
mod element;
mod events;
mod executor;
mod geometry;
mod img;
pub mod input;
mod keys;
mod layout;
mod menu;
mod observe;
mod platform;
mod prompt;
mod render;
mod scene;
mod style;
mod styled_text;
mod svg;
pub mod test;
mod text;
mod window;

pub use accesskit::Role;

pub use access::{node_id as access_node_id, tree as access_tree, WINDOW_NODE};
pub use animation::{Animation, AnimationElement, AnimationExt};
pub use app::{
    AnyEntity, App, AppContext, AsyncApp, ClipboardItem, Context, Entity, EntityId, EventEmitter,
    Global, Subscription, WeakEntity,
};
pub use canvas::{canvas, Canvas};
pub use color::{
    black, hsla, rgb, rgba, transparent_black, transparent_white, white, Fill, Hsla, Rgba,
};
pub use display::PlatformDisplay;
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
pub use img::{img, ImageCache, ImageCacheError, ImageSource, Img, Resource};
pub use keys::{
    Action, KeyBinding, KeyBindingContextPredicate, KeyContext, Keymap, Keystroke, Modifiers,
    NoAction, OperatingSystem,
};
pub use layout::{AvailableSpace, LayoutId};
pub use menu::{Menu, MenuItem, OsAction};
pub use observe::WindowAppearance;
pub use platform::{application, keystroke, Application};
pub use prompt::{
    Prompt, PromptButton, PromptHandle, PromptLevel, PromptResponse, RenderablePromptHandle,
};
pub use render::{Offscreen, Renderer, ATLAS_PAGES};
pub use scene::{damage, paint_order, ImageFrame, Paint, Primitive, RenderImage};
pub use style::*;
pub use styled_text::{StyledText, TextLayout};
pub use svg::{radians, svg, Radians, Svg, Transformation};
pub use test::{frame_counts, TestAppContext, TestDispatcher, VisualTestContext};
pub use text::Text;
pub use window::{
    fill, outline, quad, AccessNode, AnyWindowHandle, ContentMask, DrawnFrame, FocusHandle,
    FocusId, Focusable, FrameCounts, Hitbox, HitboxBehavior, HitboxId, PaintQuad, TextRun,
    TextSystem, Window, WindowHandle, WindowId, WindowOptions,
};
pub use window::{open_window, DisplayId, TitlebarOptions, WindowBounds, WindowError, WindowKind};

pub mod prelude {
    pub use super::{
        AppContext, Element, FluentBuilder, InteractiveElement, IntoElement, ParentElement, Render,
        RenderOnce, StatefulInteractiveElement, Styled,
    };
}
