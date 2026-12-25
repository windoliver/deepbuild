use std::collections::BTreeMap;

use deep_gpu::frame_budget::Invalid;
use serde_json::{json, Value};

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
