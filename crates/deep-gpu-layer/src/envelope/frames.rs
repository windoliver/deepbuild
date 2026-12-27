use std::collections::BTreeMap;

use deep_effects_render::docops::item_of_mark;
use deep_gpu::frame_budget::Invalid;
use serde_json::{json, Value};

use crate::liveview::{Timer, View};

pub(super) fn timed(
    gpu: Option<Result<f64, Invalid>>,
    passes: &[(Option<String>, String, Option<f64>)],
    intervals: &[[f64; 2]],
) -> BTreeMap<&'static str, Value> {
    let first = (passes.iter().zip(intervals))
        .map(|(_, i)| i[0])
        .fold(f64::INFINITY, f64::min);
    let passes: Vec<Value> = (passes.iter().zip(intervals))
        .map(|((_, name, _), [begin, end])| {
            json!({"name": name, "begin_ms": begin - first, "end_ms": end - first})
        })
        .collect();
    BTreeMap::from([
        ("gpu_ms", json!(gpu.and_then(Result::ok))),
        ("passes", json!(passes)),
    ])
}

pub(super) fn passes_of(view: &View, timer: &Timer) -> Vec<(Option<String>, String)> {
    #[cfg(feature = "test-meter")]
    let mut burns = view.test.burn_items();
    #[cfg(not(feature = "test-meter"))]
    let _ = view;
    timer.marks[..timer.n]
        .iter()
        .map(|m| {
            #[cfg(feature = "test-meter")]
            if *m.name == *deep_canvas_test_modules::TEST_BURN {
                return (burns.next().map(str::to_string), m.name.to_string());
            }
            (
                item_of_mark(&m.name).map(str::to_string),
                m.name.to_string(),
            )
        })
        .collect()
}
