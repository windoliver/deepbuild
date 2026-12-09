use serde_json::json;

use super::{Source, READER};

pub(super) fn focus_reporter() -> &'static std::sync::mpsc::Sender<bool> {
    static REPORTER: std::sync::OnceLock<std::sync::mpsc::Sender<bool>> =
        std::sync::OnceLock::new();
    REPORTER.get_or_init(|| {
        let (sender, focus) = std::sync::mpsc::channel::<bool>();
        std::thread::Builder::new()
            .name("deep-app-focus".into())
            .spawn(move || {
                for focused in focus {
                    if let Err(error) =
                        crate::hub::call_app("app.focus", json!({ "focused": focused }))
                    {
                        eprintln!(
                            "deep-app: whether the window is key didn't reach the hub: {error:?}"
                        );
                    }
                }
            })
            .expect("a thread for the window's focus reports");
        sender
    })
}

pub fn report_focus(focused: bool) {
    if let Some(local) = crate::hub::local() {
        thread_local! {
            static SENT: std::cell::Cell<Option<bool>> = const { std::cell::Cell::new(None) };
        }
        if SENT.with(|sent| sent.replace(Some(focused))) != Some(focused) {
            let _ = local("app.focus", &json!({ "focused": focused }));
        }
        return;
    }
    READER.with(|cell| {
        if let Some(Source::Hub(reader)) = cell.borrow_mut().as_mut() {
            reader.report_focus(focused);
        }
    });
}

pub fn report_setting(setting: &'static str) {
    if let Some(local) = crate::hub::local() {
        let _ = local("notifications.report", &json!({ "setting": setting }));
        return;
    }
    READER.with(|cell| {
        if let Some(Source::Hub(reader)) = cell.borrow_mut().as_mut() {
            reader.report(setting);
        }
    });
}
