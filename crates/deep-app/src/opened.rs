use std::sync::Mutex;

use deep_shell::ui::App;

static OPENED: Mutex<Vec<String>> = Mutex::new(Vec::new());

pub fn place(name: &str) -> String {
    serde_json::from_str::<serde_json::Value>(include_str!("places.json"))
        .ok()
        .and_then(|places| places[name].as_str().map(str::to_owned))
        .unwrap_or_default()
}

pub fn settings(cx: &mut App, name: &str) {
    let url = place(name);
    if let Ok(mut opened) = OPENED.lock() {
        opened.push(url.clone());
    }
    cx.open_url(&url);
}

pub fn opened() -> Vec<String> {
    OPENED.lock().map(|o| o.clone()).unwrap_or_default()
}
