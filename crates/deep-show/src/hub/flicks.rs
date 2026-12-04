use deep_canvas::grammar::{Time, TimeContext};

pub fn flicks(text: &str) -> Option<i64> {
    let ctx = TimeContext {
        frame_rate: (60, 1),
        ..TimeContext::default()
    };
    Time::parse(text).ok()?.resolve(&ctx).ok()
}
