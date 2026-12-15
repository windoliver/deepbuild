use std::sync::OnceLock;

use deep_codecs::{Caps, Helper, DECODE_WORKER};
use deep_gpu::wait::Render;
use serde_json::json;

pub const DEVICE_POLL_NEVER_FINISHES: &str = "device_poll_never_finishes";
pub const RENDER_THREAD_DIES: &str = "kit_render_thread_dies";
pub const HELPER_DIES: &str = "kit_helper_dies";
pub const HELPER_SILENT: &str = "kit_helper_silent";
pub const PLANTED: [&str; 4] = [
    DEVICE_POLL_NEVER_FINISHES,
    RENDER_THREAD_DIES,
    HELPER_DIES,
    HELPER_SILENT,
];

// fixed: how the kit's planted wait ended, run once on first ask
static PLANTED_END: OnceLock<Option<String>> = OnceLock::new();

pub fn plant(planted: Option<&str>) {
    if planted == Some(DEVICE_POLL_NEVER_FINISHES) {
        deep_gpu::wait::plant_polls_never_finish();
    }
}

fn dead_render_thread() -> Option<String> {
    let render = Render::start("deep-show kit render", || ()).ok()?;
    let _ = render.call("kit draw", |_| panic!("the planted {RENDER_THREAD_DIES}"));
    render.call("kit draw", |_| ()).err()
}

fn helper_planted(planted: &str) -> Option<String> {
    let exe = std::env::current_exe().ok()?;
    let helper_plant = match planted {
        HELPER_DIES => deep_codecs::REPLY_CUT,
        _ => deep_codecs::NEVER_REPLIES,
    };
    let mut helper =
        Helper::start(&exe, DECODE_WORKER, &Caps::default(), Some(helper_plant)).ok()?;
    helper.ask(&json!({"op": "probe", "path": "kit"})).err()
}

pub fn ended(planted: Option<&str>) -> Option<String> {
    if let Some(expired) = deep_gpu::wait::first_expired() {
        return Some(expired.to_string());
    }
    PLANTED_END
        .get_or_init(|| match planted? {
            RENDER_THREAD_DIES => dead_render_thread(),
            p @ (HELPER_DIES | HELPER_SILENT) => helper_planted(p),
            _ => None,
        })
        .clone()
}
