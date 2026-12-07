#![allow(dead_code)]

use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

use deep_app::record::{self, RecordReader};
use deep_app::views::{Layout, Shell};
use deep_shell::ui::test::{snapshots, TestWindowExt as _};
use deep_shell::ui::{
    point, px, size, AnyWindowHandle, AppContext as _, Bounds, ElementId, TestAppContext, WindowBounds, WindowOptions,
};

use crate::hub::StandIn;

pub const NOW: u64 = 1_800_000_000_000;

static HOME_HUB: Mutex<()> = Mutex::new(());

pub fn open(cx: &mut TestAppContext, hub: &StandIn) -> (AnyWindowHandle, MutexGuard<'static, ()>) {
    crate::quiet_home();
    let guard = HOME_HUB.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let root = deep_app::hub::root();
    std::fs::create_dir_all(root.join("app")).expect("the test home's .deepbuild");
    let config = serde_json::json!({ "hub": { "address": format!("unix:{}", hub.socket.display()) } });
    std::fs::write(root.join("config.json"), config.to_string()).expect("the test home's config");
    let token = root.join("app").join("hub.token");
    std::fs::copy(&hub.token_file, &token).expect("the test home's control token");
    let reader = RecordReader::open_folded(&deep_app::hub::address(), &token)
        .unwrap_or_else(|error| panic!("BLOCKED: the window's reader can't open on the stand-in hub: {error:?}"));
    record::install(reader);
    deep_app::setup::assume_finished();
    deep_app::views::set_clock(NOW);
    cx.update(|cx| deep_app::init(cx));
    let window: AnyWindowHandle = cx
        .update(|cx| {
            cx.open_window(
                WindowOptions {
                    window_bounds: Some(WindowBounds::Windowed(Bounds {
                        origin: point(px(0.), px(0.)),
                        size: size(px(1512.), px(982.)),
                    })),
                    ..Default::default()
                },
                |window, cx| cx.new(|cx| Shell::new(&Layout::app(false), window, cx)),
            )
        })
        .expect("the app's window opens")
        .into();
    frame(cx, window);
    (window, guard)
}

pub fn frame(cx: &mut TestAppContext, window: AnyWindowHandle) {
    cx.run_until_parked();
    cx.update_window(window, |_, window, cx| window.render_frame(cx))
        .expect("the window draws");
    cx.run_until_parked();
}

pub fn show(cx: &mut TestAppContext, window: AnyWindowHandle, address: &str) {
    cx.update(|cx| deep_app::open::arrive(address, cx))
        .unwrap_or_else(|said| panic!("the window can't show {address}: {said}"));
    frame(cx, window);
}

pub fn pass(cx: &mut TestAppContext, window: AnyWindowHandle, total: Duration, step: Duration) {
    let mut passed = Duration::ZERO;
    while passed < total {
        let step = step.min(total - passed);
        cx.executor().advance_clock(step);
        frame(cx, window);
        passed += step;
    }
}

pub fn labels(cx: &mut TestAppContext, window: AnyWindowHandle, id: &ElementId) -> Vec<String> {
    cx.update_window(window, |_, window, _| {
        snapshots(window)
            .into_iter()
            .filter(|element| element.visible() && element.path().last() == Some(id))
            .filter_map(|element| element.label().map(str::to_owned))
            .collect()
    })
    .expect("the window draws")
}

pub fn every_label(cx: &mut TestAppContext, window: AnyWindowHandle) -> Vec<String> {
    cx.update_window(window, |_, window, _| {
        snapshots(window)
            .into_iter()
            .filter(|element| element.visible())
            .filter_map(|element| element.label().map(str::to_owned))
            .collect()
    })
    .expect("the window draws")
}
