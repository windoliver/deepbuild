mod deep_gpu_run;

use std::time::Duration;

use deep_gpu::wait::CALL_LIMIT;
use serde_json::{json, Value};

use deep_gpu_run::{reason_of, replies_within, Folder};

const NEVER_ANSWERS: &str = "#1414.e78969c9";
const PANICS: &str = "#1414.94ad91ea";
const MARGIN: Duration = Duration::from_secs(120);
const RENDER_THREAD: &str = "deep-gpu render";
const CALL: &str = "surface";

fn surface_calls(n: usize) -> Vec<Value> {
    (0..n).map(|_| json!({"call": CALL})).collect()
}

#[test]
fn ac1_a_render_thread_call_planted_to_never_answer_ends_in_an_error_naming_the_call_within_its_limit() {
    let out = Folder::new("never-answers");
    let replies = replies_within(
        NEVER_ANSWERS,
        "render_call_never_answers",
        &out.0,
        surface_calls(1),
        CALL_LIMIT + MARGIN,
        "a Worker::call whose work never answers must end in an error within its limit",
    );
    let reason = reason_of(
        NEVER_ANSWERS,
        &replies[0],
        "the surface call whose render-thread work never answered",
    );
    assert!(
        reason.contains(CALL) && reason.contains(RENDER_THREAD),
        "{NEVER_ANSWERS}: the expired call's error names the call ({CALL}) and the thread ({RENDER_THREAD}); it says {reason:?}"
    );
}

#[test]
fn ac9_work_planted_to_panic_ends_its_call_with_an_error_naming_it_and_the_next_100_calls_return_that_error_at_once() {
    let out = Folder::new("panics");
    let replies = replies_within(
        PANICS,
        "render_call_panics",
        &out.0,
        surface_calls(101),
        CALL_LIMIT,
        "the panicked call and the 100 after it must each answer at once, with no call waiting out its limit on the dead render thread",
    );
    let first = reason_of(
        PANICS,
        &replies[0],
        "the surface call whose render-thread work panicked",
    );
    assert!(
        first.contains(CALL),
        "{PANICS}: the panicked call's error names the call ({CALL}); it says {first:?}"
    );
    let differing: Vec<String> = replies[1..]
        .iter()
        .enumerate()
        .filter(|(_, reply)| reply["reason"].as_str() != Some(first.as_str()))
        .map(|(i, reply)| format!("call {}: {reply}", i + 2))
        .collect();
    assert!(
        differing.is_empty(),
        "{PANICS}: each of the 100 calls after the panic returns the panicked call's error {first:?}; {} don't: {}",
        differing.len(),
        differing.join("; ")
    );
}
