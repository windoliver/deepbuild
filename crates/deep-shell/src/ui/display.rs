use std::rc::Rc;

use super::app::App;
use super::geometry::{point, px, size, Bounds, Pixels, Size};
use super::window::{DisplayId, Window, WindowError};

#[derive(Clone, Debug, PartialEq)]
pub struct PlatformDisplay {
    pub(crate) id: DisplayId,
    pub(crate) bounds: Bounds<Pixels>,
    pub(crate) uuid: Option<String>,
}

impl PlatformDisplay {
    pub fn new(id: DisplayId, bounds: Bounds<Pixels>, uuid: Option<String>) -> PlatformDisplay {
        PlatformDisplay { id, bounds, uuid }
    }

    pub fn id(&self) -> DisplayId {
        self.id
    }

    pub fn bounds(&self) -> Bounds<Pixels> {
        self.bounds
    }

    pub fn uuid(&self) -> Result<String, WindowError> {
        self.uuid
            .clone()
            .ok_or_else(|| WindowError("the display has no uuid".into()))
    }
}

impl App {
    pub fn displays(&self) -> Vec<Rc<PlatformDisplay>> {
        self.displays.clone()
    }

    pub fn primary_display(&self) -> Option<Rc<PlatformDisplay>> {
        self.displays.first().cloned()
    }

    pub fn find_display(&self, id: DisplayId) -> Option<Rc<PlatformDisplay>> {
        self.displays.iter().find(|d| d.id == id).cloned()
    }

    pub fn set_displays(&mut self, displays: Vec<PlatformDisplay>) {
        self.displays = displays.into_iter().map(Rc::new).collect();
    }
}

impl Window {
    pub fn display(&self, cx: &App) -> Option<Rc<PlatformDisplay>> {
        let at = self.window_bounds().get_bounds().center();
        cx.displays
            .iter()
            .find(|d| d.bounds.contains(&at))
            .or_else(|| cx.displays.first())
            .cloned()
    }
}

impl Bounds<Pixels> {
    pub fn centered(display_id: Option<DisplayId>, size: Size<Pixels>, cx: &App) -> Bounds<Pixels> {
        let display = display_id
            .and_then(|id| cx.find_display(id))
            .or_else(|| cx.primary_display());
        let area = display.map_or(
            Bounds::new(point(px(0.), px(0.)), self::size(px(1440.), px(900.))),
            |d| d.bounds,
        );
        Bounds::new(
            point(
                area.origin.x + (area.size.width - size.width) / 2.,
                area.origin.y + (area.size.height - size.height) / 2.,
            ),
            size,
        )
    }
}

#[cfg(target_os = "macos")]
pub(crate) fn display_uuid(display: u32) -> Option<String> {
    use std::ffi::c_void;

    #[repr(C)]
    struct UuidBytes([u8; 16]);

    #[link(name = "ApplicationServices", kind = "framework")]
    extern "C" {
        fn CGDisplayCreateUUIDFromDisplayID(display: u32) -> *const c_void;
    }
    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFUUIDGetUUIDBytes(uuid: *const c_void) -> UuidBytes;
        fn CFRelease(cf: *const c_void);
    }

    let bytes = unsafe {
        let uuid = CGDisplayCreateUUIDFromDisplayID(display);
        if uuid.is_null() {
            return None;
        }
        let bytes = CFUUIDGetUUIDBytes(uuid);
        CFRelease(uuid);
        bytes.0
    };
    let hex: Vec<String> = bytes.iter().map(|b| format!("{b:02x}")).collect();
    Some(format!(
        "{}-{}-{}-{}-{}",
        hex[0..4].concat(),
        hex[4..6].concat(),
        hex[6..8].concat(),
        hex[8..10].concat(),
        hex[10..16].concat()
    ))
}
