use std::cell::Cell;
use std::ffi::c_void;
use std::ptr::null_mut;

use deep_app::brand;

type Handle = *mut c_void;

const NIM_ADD: u32 = 0;
const NIM_MODIFY: u32 = 1;
const NIF_ICON: u32 = 0x2;
const NIF_TIP: u32 = 0x4;
const HWND_MESSAGE: isize = -3;
const SM_CXSMICON: i32 = 49;
const ICON_FORMAT: u32 = 0x0003_0000;

#[repr(C)]
struct NotifyIconData {
    size: u32,
    window: Handle,
    id: u32,
    flags: u32,
    callback_message: u32,
    icon: Handle,
    tip: [u16; 128],
    state: u32,
    state_mask: u32,
    info: [u16; 256],
    version: u32,
    info_title: [u16; 64],
    info_flags: u32,
    guid: [u8; 16],
    balloon_icon: Handle,
}

#[link(name = "user32")]
extern "system" {
    fn CreateWindowExW(
        ex_style: u32,
        class: *const u16,
        name: *const u16,
        style: u32,
        x: i32,
        y: i32,
        width: i32,
        height: i32,
        parent: Handle,
        menu: Handle,
        instance: Handle,
        param: *mut c_void,
    ) -> Handle;
    fn CreateIconFromResourceEx(
        bits: *const u8,
        size: u32,
        icon: i32,
        version: u32,
        width: i32,
        height: i32,
        flags: u32,
    ) -> Handle;
    fn GetSystemMetrics(index: i32) -> i32;
}

#[link(name = "shell32")]
extern "system" {
    fn Shell_NotifyIconW(message: u32, data: *mut NotifyIconData) -> i32;
}

thread_local! {
    static ADDED: Cell<Option<Handle>> = const { Cell::new(None) };
}

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain([0]).collect()
}

fn owner() -> Handle {
    let class = wide("STATIC");
    unsafe {
        CreateWindowExW(
            0,
            class.as_ptr(),
            null_mut(),
            0,
            0,
            0,
            0,
            0,
            HWND_MESSAGE as Handle,
            null_mut(),
            null_mut(),
            null_mut(),
        )
    }
}

fn icon() -> Handle {
    let side = unsafe { GetSystemMetrics(SM_CXSMICON) };
    let png = match side {
        ..=16 => brand::TRAY_ICON,
        _ => brand::TRAY_ICON_2X,
    };
    unsafe {
        CreateIconFromResourceEx(
            png.as_ptr(),
            png.len() as u32,
            1,
            ICON_FORMAT,
            side,
            side,
            0,
        )
    }
}

pub fn listen(_: std::sync::mpsc::Sender<deep_app::open::Door>) {}

pub fn set_dock_icon() {}

pub fn show_title(bar: &deep_app::MenuBar) {
    let title = bar.line.as_str();
    let added = ADDED.with(Cell::get);
    let window = added.unwrap_or_else(owner);
    if window.is_null() {
        return;
    }
    let mut data = NotifyIconData {
        size: std::mem::size_of::<NotifyIconData>() as u32,
        window,
        id: 1,
        flags: NIF_TIP,
        callback_message: 0,
        icon: null_mut(),
        tip: [0; 128],
        state: 0,
        state_mask: 0,
        info: [0; 256],
        version: 0,
        info_title: [0; 64],
        info_flags: 0,
        guid: [0; 16],
        balloon_icon: null_mut(),
    };
    for (at, unit) in title.encode_utf16().take(data.tip.len() - 1).enumerate() {
        data.tip[at] = unit;
    }
    if added.is_some() && unsafe { Shell_NotifyIconW(NIM_MODIFY, &mut data) } != 0 {
        return;
    }
    data.flags |= NIF_ICON;
    data.icon = icon();
    if unsafe { Shell_NotifyIconW(NIM_ADD, &mut data) } != 0 {
        ADDED.with(|cell| cell.set(Some(window)));
    }
}

pub fn show_menu(_: &[String]) {}

pub fn app_active() -> bool {
    false
}

pub fn play_question() {}

pub fn windows_menu(_: &str) {}
