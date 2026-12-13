use std::time::Duration;

use super::super::app::App;
use super::super::geometry::{Bounds, Pixels, Point, Size};

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum WindowBounds {
    Windowed(Bounds<Pixels>),
    Maximized(Bounds<Pixels>),
    Fullscreen(Bounds<Pixels>),
}

impl Default for WindowBounds {
    fn default() -> Self {
        WindowBounds::Windowed(Bounds::default())
    }
}

impl WindowBounds {
    pub fn get_bounds(&self) -> Bounds<Pixels> {
        match self {
            WindowBounds::Windowed(b)
            | WindowBounds::Maximized(b)
            | WindowBounds::Fullscreen(b) => *b,
        }
    }

    pub fn centered(display_id: Option<DisplayId>, size: Size<Pixels>, cx: &App) -> WindowBounds {
        WindowBounds::Windowed(Bounds::centered(display_id, size, cx))
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct TitlebarOptions {
    pub title: Option<super::super::element::SharedString>,
    pub appears_transparent: bool,
    pub traffic_light_position: Option<Point<Pixels>>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum WindowKind {
    #[default]
    Normal,
    PopUp,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct DisplayId(pub(crate) u64);

impl DisplayId {
    pub fn new(id: u64) -> DisplayId {
        DisplayId(id)
    }
}

impl From<u64> for DisplayId {
    fn from(id: u64) -> DisplayId {
        DisplayId(id)
    }
}

impl From<DisplayId> for u64 {
    fn from(id: DisplayId) -> u64 {
        id.0
    }
}

#[derive(Clone, Debug)]
pub struct WindowOptions {
    pub window_bounds: Option<WindowBounds>,
    pub titlebar: Option<TitlebarOptions>,
    pub focus: bool,
    pub show: bool,
    pub kind: WindowKind,
    pub app_owns_titlebar_drag: bool,
    pub display_id: Option<DisplayId>,
    pub window_min_size: Option<Size<Pixels>>,
    pub inactive_frame_interval: Option<Duration>,
}

impl Default for WindowOptions {
    fn default() -> Self {
        WindowOptions {
            window_bounds: None,
            titlebar: Some(TitlebarOptions::default()),
            focus: true,
            show: true,
            kind: WindowKind::Normal,
            app_owns_titlebar_drag: false,
            display_id: None,
            window_min_size: None,
            inactive_frame_interval: Some(super::super::pacing::INACTIVE_FRAME_INTERVAL),
        }
    }
}
