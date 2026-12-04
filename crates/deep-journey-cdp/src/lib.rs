mod browser;
mod pipe;
pub mod png;
pub mod route;
pub mod webm;

pub use browser::{find, Browser, Page, Profile, SYSTEM};
pub use pipe::{stop, stopped, Error, Outbox, Pipe, Watcher};

pub const PAGE_SCRIPT: &str = include_str!("page.js");
pub const ENCODER_SCRIPT: &str = include_str!("encoder.js");

pub fn browser_cache(env: impl Fn(&str) -> Option<String>) -> Option<std::path::PathBuf> {
    if let Some(path) = env("PLAYWRIGHT_BROWSERS_PATH").filter(|p| !p.is_empty()) {
        return Some(path.into());
    }
    let home = std::path::PathBuf::from(env("HOME")?);
    Some(if cfg!(target_os = "macos") {
        home.join("Library/Caches/ms-playwright")
    } else {
        home.join(".cache/ms-playwright")
    })
}
