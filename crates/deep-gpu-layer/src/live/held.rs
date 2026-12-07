use deep_canvas::document::Issue;
use serde_json::Value;

pub(super) fn holds(issue: &Issue, turned_on: bool, time_gate: bool, doc: &Value) -> bool {
    !(turned_on && missing_lobe(issue.code, &issue.path)) && (time_gate || !time_only(issue, doc))
}

fn missing_lobe(code: &str, path: &str) -> bool {
    let output = path.split_once("/params/outputs/").map(|(_, o)| o);
    code == "operator_kind_rule"
        && output.is_some_and(|o| {
            deep_canvas_scene3d::gpu::OUTPUTS
                .iter()
                .any(|(n, _, lobe)| *n == o && lobe.is_some())
        })
}

fn time_only(issue: &Issue, doc: &Value) -> bool {
    let cap_mb = deep_canvas::budget::of(doc).map(|(_, l)| l.gpu_bytes as f64 / 1e6);
    let mb = issue.actual["gpu_mb"].as_f64();
    issue.code == "over_budget"
        && issue.path == "budget"
        && cap_mb.zip(mb).is_some_and(|(cap, mb)| mb <= cap)
}
