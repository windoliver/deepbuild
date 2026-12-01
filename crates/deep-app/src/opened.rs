use std::sync::Mutex;

use gpui_kit::App;

pub const LOGIN_ITEMS: &str = "x-apple.systempreferences:com.apple.LoginItems-Settings.extension";
pub const NOTIFICATIONS: &str =
    "x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=dev.deepbuild.DeepBuild";

static OPENED: Mutex<Vec<String>> = Mutex::new(Vec::new());

pub fn url(cx: &mut App, url: &str) {
    if let Ok(mut opened) = OPENED.lock() {
        opened.push(url.to_owned());
    }
    cx.open_url(url);
}

pub fn opened() -> Vec<String> {
    OPENED.lock().map(|o| o.clone()).unwrap_or_default()
}
