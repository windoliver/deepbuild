mod a11y;
mod access;
mod access_adapter;
#[cfg(target_os = "macos")]
mod access_mac;
mod animation;
mod app;
pub mod assets;
mod banded;
mod button;
mod canvas;
pub mod chrome_layers;
mod chrome_render;
mod clipboard;
mod color;
mod deferred;
pub mod device;
mod display;
mod div;
pub mod dock;
mod element;
mod events;
mod executor;
pub mod frame_link;
pub mod frame_log;
mod geometry;
mod global_state;
pub mod glyph_tiles;
pub mod gpu_ledger;
pub mod gpu_surfaces;
mod headless;
pub mod held;
mod img;
pub mod input;
mod keys;
pub mod label;
pub mod layer_colorspace;
mod layout;
mod list;
pub mod marks;
mod menu;
#[cfg(target_os = "macos")]
pub mod momentum;
mod observe;
mod pacing;
mod painted;
mod path;
pub mod path_atlas;
pub mod platform;
pub mod presentation;
mod prompt;
mod render;
mod requests;
mod scene;
pub mod snapshots;
pub use path::{Corner, EmptyPath, FillOptions, FillRule, Path, PathBuilder, PathStyle};
mod style;
mod styled_text;
mod svg;
mod system_notifications;
pub mod test;
pub use deep_shell_macros::test;
mod test_support;
mod text;
mod text_selection;
mod text_system;
mod theme;
mod uniform_list;
mod unseen;
mod window;

pub use crate::{actions, impl_action};
pub use a11y::{
    accessibility_tree, activate_accessibility, A11ySubtreeBuilder, ParentNode, TappedNode,
    TappedTree,
};
pub use accesskit;
pub use accesskit::Role;

pub use access::{node_id as access_node_id, tree as access_tree, WINDOW_NODE};
pub use animation::{Animation, AnimationElement, AnimationExt};
pub use app::{
    AnyEntity, App, AppContext, AsyncApp, AsyncWindowContext, ClipboardItem, Context, Entity,
    EntityId, EventEmitter, Global, Subscription, WeakEntity,
};
pub use assets::AssetSource;
pub use banded::{banded, Banded};
pub use button::Button;
pub use canvas::{canvas, Canvas};
pub use chrome_layers::{
    plant_effects_after_frame, plant_multiplies_per_element, BackdropScale, ChromeEffect,
    ChromeLayer, ChromeRefusal,
};
pub use color::{
    black, hsla, linear_color_stop, linear_gradient, rgb, rgba, transparent_black,
    transparent_white, white, Fill, Hsla, LinearColorStop, Rgba,
};
pub use deferred::{deferred, Deferred};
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
    Capslock, ClickEvent, DispatchPhase, FileDropEvent, KeyDownEvent, KeyUpEvent, KeyboardButton,
    KeyboardClickEvent, ModifiersChangedEvent, MouseButton, MouseClickEvent, MouseDownEvent,
    MouseExitEvent, MouseMoveEvent, MouseUpEvent, NavigationDirection, PlatformInput, ScrollDelta,
    ScrollEvent, ScrollWheelEvent, TouchPhase,
};
pub use executor::{BackgroundExecutor, Dispatcher, ForegroundExecutor, Task};
pub use geometry::*;
pub use global_state::GlobalState;
pub use headless::{
    headless_context, headless_context_with, HeadlessAppContext, PlatformTextSystem, Screenshot,
    ScreenshotPixel,
};
pub use img::{img, ImageCache, ImageCacheError, ImageSource, Img, Resource};
pub use keys::{
    Action, KeyBinding, KeyBindingContextPredicate, KeyContext, Keymap, Keystroke, Modifiers,
    NoAction, OperatingSystem, PlatformInfo,
};
pub use layout::{AvailableSpace, LayoutId};
pub use list::{list, List, ListAlignment, ListState};
pub use menu::{Menu, MenuItem, OsAction, OwnedMenu, OwnedMenuItem};
pub use observe::{WindowAppearance, WindowVisibility};
pub use painted::{note_paints, take_painted, Painted};
pub use platform::{application, keystroke, Application};
pub use prompt::{
    Prompt, PromptButton, PromptHandle, PromptLevel, PromptResponse, RenderablePromptHandle,
};
pub use render::{Offscreen, Renderer, ATLAS_PAGES};
pub use requests::KeystrokeEvent;
pub use scene::{paint_order, ImageFrame, Paint, Primitive, RenderImage};
pub use style::*;
pub use styled_text::{StyledText, TextLayout};
pub use svg::{radians, svg, Radians, Svg, Transformation};
pub use system_notifications::{
    SystemNotification, SystemNotificationAction, SystemNotificationResponse,
};
pub use test::{frame_counts, TestAppContext, TestDispatcher, VisualTestContext};
pub use test_support::{ObservedElement, TestSupportExt};
pub use text::Text;
pub use text_selection::{
    TextSelection, TextSelectionHandle, TextSelectionProjection, TextSelectionRegistration,
    TextSelectionRun,
};
pub use text_system::{
    font, Boundary, Font, FontId, IndentAdjustment, LineFragment, LineLayout, LineWrapper,
    ShapedGlyph, ShapedRun, TextBlock, TextRun, TextSystem, WindowTextSystem, WrapBoundary,
    WrappedLine,
};
pub use theme::{
    ColorTokens, RadiusTokens, SemanticThemeTokens, SpacingTokens, TextStyleToken, Theme,
    ThemeAppearance, TypographyTokens,
};
pub use uniform_list::{uniform_list, UniformList};
pub use window::{
    fill, outline, quad, AccessNode, AnyWindowHandle, BorderStyle, ContentMask, DrawnFrame,
    FocusHandle, FocusId, Focusable, FrameCounts, Hitbox, HitboxBehavior, HitboxId, PaintQuad,
    Window, WindowHandle, WindowId, WindowOptions,
};
pub use window::{open_window, DisplayId, TitlebarOptions, WindowBounds, WindowError, WindowKind};

pub mod prelude {
    pub use super::{
        AppContext, Element, FluentBuilder, InteractiveElement, IntoElement, ParentElement, Render,
        RenderOnce, StatefulInteractiveElement, Styled,
    };
}

pub(crate) fn planted(name: &str) -> bool {
    #[cfg(feature = "env-plants")]
    {
        // fixed: the DEEP_SHELL_PLANT variable, read at first use
        static PLANT: std::sync::OnceLock<Option<String>> = std::sync::OnceLock::new();
        PLANT
            .get_or_init(|| std::env::var("DEEP_SHELL_PLANT").ok())
            .as_deref()
            == Some(name)
    }
    #[cfg(not(feature = "env-plants"))]
    {
        let _ = name;
        false
    }
}
