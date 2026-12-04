//! DeepBuild patch (windoliver/deepbuild#4155): the Direct3D 11 renderer as a headless renderer,
//! so a test window draws and captures through the renderer the app's windows use. It renders
//! into a swap chain of a hidden window it owns and never shows, and reads the target back
//! without presenting.

use std::sync::Arc;

use anyhow::Result;
use windows::Win32::UI::WindowsAndMessaging::{CreateWindowExW, DestroyWindow, WS_POPUP, WINDOW_EX_STYLE};
use windows::core::w;

use crate::{DirectXDevices, DirectXRenderer, HWND};
use gpui::{DevicePixels, PlatformAtlas, PlatformHeadlessRenderer, Scene, Size, WindowBackgroundAppearance};

/// The renderer a headless window draws through on Windows.
pub struct DirectXHeadlessRenderer {
    renderer: DirectXRenderer,
    hwnd: HWND,
    size: Size<DevicePixels>,
    _devices: DirectXDevices,
}

impl DirectXHeadlessRenderer {
    /// A renderer on the system's default adapter, drawing into a hidden window of its own.
    pub fn new() -> Result<Self> {
        let devices = DirectXDevices::new()?;
        let hwnd = unsafe {
            CreateWindowExW(
                WINDOW_EX_STYLE(0),
                w!("STATIC"),
                None,
                WS_POPUP,
                0,
                0,
                1,
                1,
                None,
                None,
                None,
                None,
            )
        }?;
        let renderer = DirectXRenderer::new(hwnd, &devices, true)?;
        Ok(Self {
            renderer,
            hwnd,
            size: Size::default(),
            _devices: devices,
        })
    }

    fn fit(&mut self, size: Size<DevicePixels>) -> Result<()> {
        if size != self.size {
            self.renderer.resize(size)?;
            self.size = size;
        }
        Ok(())
    }
}

impl Drop for DirectXHeadlessRenderer {
    fn drop(&mut self) {
        let _ = unsafe { DestroyWindow(self.hwnd) };
    }
}

impl PlatformHeadlessRenderer for DirectXHeadlessRenderer {
    fn render_scene_to_image(&mut self, scene: &Scene, size: Size<DevicePixels>) -> Result<image::RgbaImage> {
        self.fit(size)?;
        self.renderer.render_to_image(scene, WindowBackgroundAppearance::Opaque)
    }

    fn render_scene(&mut self, scene: &Scene, size: Size<DevicePixels>) -> Result<()> {
        self.fit(size)?;
        self.renderer.draw(scene, WindowBackgroundAppearance::Opaque)
    }

    fn sprite_atlas(&self) -> Arc<dyn PlatformAtlas> {
        self.renderer.sprite_atlas()
    }
}
