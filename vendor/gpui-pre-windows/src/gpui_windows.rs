#![cfg(target_os = "windows")]

mod clipboard;
mod destination_list;
mod dialog;
mod direct_manipulation;
mod direct_write;
mod directx_atlas;
mod directx_devices;
mod directx_renderer;
mod dispatcher;
mod display;
mod events;
mod keyboard;
mod platform;
mod system_notifications;
mod system_settings;
mod util;
mod vsync;
mod window;
mod wrapper;
pub mod gpu_surfaces; // DeepBuild patch (windoliver/deepbuild#4155)
mod frame_demand; // DeepBuild patch (windoliver/deepbuild#4281)
pub mod frame_path; // DeepBuild patch (windoliver/deepbuild#4281)
#[cfg(feature = "test-support")]
mod headless; // DeepBuild patch (windoliver/deepbuild#4155)

pub(crate) use clipboard::*;
pub(crate) use destination_list::*;
pub(crate) use direct_write::*;
pub(crate) use directx_atlas::*;
pub(crate) use directx_devices::*;
pub(crate) use directx_renderer::*;
pub(crate) use dispatcher::*;
pub(crate) use display::*;
pub(crate) use events::*;
pub(crate) use keyboard::*;
pub(crate) use platform::*;
pub(crate) use system_notifications::*;
pub(crate) use system_settings::*;
pub(crate) use util::*;
pub(crate) use vsync::*;
pub(crate) use window::*;
pub(crate) use wrapper::*;
pub(crate) use frame_demand::{Event as WakeEvent, FramePacer, FrameRequest, RemovalWatch}; // DeepBuild patch (windoliver/deepbuild#4281)

pub use platform::WindowsPlatform;
#[cfg(feature = "test-support")]
pub use headless::DirectXHeadlessRenderer; // DeepBuild patch (windoliver/deepbuild#4155)

pub(crate) use windows::Win32::Foundation::HWND;
