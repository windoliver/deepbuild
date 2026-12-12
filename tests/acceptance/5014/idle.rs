use std::process::Command;
use std::time::Duration;

use deep_shell::ui::{AnyWindowHandle, TestAppContext};

use crate::hub::{StandIn, TERMINAL_SUBSCRIBE};
use crate::window::frame;

pub const TICK: Duration = Duration::from_millis(250);
pub const QUIET: Duration = Duration::from_secs(10);
pub const SETTLE: Duration = Duration::from_secs(1);

const PLANT: &str = "DEEP_HUB_PLANT";
const REPORTS: [&str; 4] = ["views.shown", "views.hidden", "app.focus", "notifications.report"];

pub fn idle_tick(cx: &mut TestAppContext) {
    deep_app::record::read(Duration::ZERO);
    cx.update(|cx| deep_app::record::sync(cx));
}

pub fn idle_for(cx: &mut TestAppContext, window: AnyWindowHandle, total: Duration) {
    let mut passed = Duration::ZERO;
    while passed < total {
        cx.executor().advance_clock(TICK);
        idle_tick(cx);
        frame(cx, window);
        passed += TICK;
    }
}

pub fn one_frame_after_push(cx: &mut TestAppContext, window: AnyWindowHandle) {
    idle_tick(cx);
    frame(cx, window);
}

pub fn hub_reads_since(hub: &StandIn, before: usize) -> Vec<String> {
    hub.calls()
        .into_iter()
        .skip(before)
        .filter(|call| !REPORTS.contains(&call.method.as_str()))
        .map(|call| call.method)
        .collect()
}

pub fn grid_reads_since(hub: &StandIn, before: usize) -> Vec<String> {
    hub.calls()
        .into_iter()
        .skip(before)
        .filter(|call| {
            call.method == TERMINAL_SUBSCRIBE
                || (call.method == "canvas.user" && call.params["call"]["call"] == "cells")
        })
        .map(|call| format!("{} {}", call.method, call.params))
        .collect()
}

pub fn run_planted(test: &str, plant: &str) -> (bool, String) {
    let ran = Command::new(std::env::current_exe().expect("this test binary"))
        .args([test, "--exact", "--nocapture", "--test-threads=1"])
        .env(PLANT, plant)
        .output()
        .expect("this test binary runs again");
    let said = format!(
        "{}{}",
        String::from_utf8_lossy(&ran.stdout),
        String::from_utf8_lossy(&ran.stderr)
    );
    (ran.status.success(), said)
}
