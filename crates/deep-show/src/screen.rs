use serde_json::Value;

use crate::hub::{Scenario, Startup};

#[cfg(target_os = "macos")]
pub(crate) fn screen(
    scenario: &Scenario,
    startup: &Startup,
    out: &str,
    t: i64,
    scale: f64,
) -> Value {
    let mut hub = crate::hub::Hub::new(scenario, startup);
    let replies = hub.run_calls();
    hub.advance_hands(t);
    crate::window::draw(&mut hub, replies, out, t, scale)
}

#[cfg(not(target_os = "macos"))]
pub(crate) fn screen(_: &Scenario, _: &Startup, _: &str, _: i64, _: f64) -> Value {
    serde_json::json!({"ok": false, "code": "unsupported_platform"})
}
