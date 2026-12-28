use deep_canvas_record::timeline::lower;
use serde_json::{json, Value};

const FLICKS: i64 = 705_600_000;
const TASK: &str = "task:01JB77CF000000000000000001";
const OTHER: &str = "task:01JB77CF000000000000000002";

fn ev(n: u32) -> String {
    format!("ev:01JB77CF0000000000000000{n:02}")
}

fn doc(fit_to: &str, events: Value) -> Value {
    json!({
        "transport": {"span": "16s", "frame_rate": [30, 1]},
        "record": {"subject": TASK, "read": ["task.opened", "claim.made", "verdict.reached"],
                   "fit_to": fit_to, "lead_in": 0.5, "hold_end": 1.5, "events": events},
    })
}

fn three() -> Value {
    json!([
        {"id": ev(3), "kind": "verdict.reached", "subject": TASK, "ts": 4000},
        {"id": ev(1), "kind": "task.opened", "subject": TASK, "ts": 0},
        {"id": ev(9), "kind": "run.finished", "subject": TASK, "ts": 2000},
        {"id": ev(2), "kind": "claim.made", "subject": TASK, "ts": 1000},
        {"id": ev(7), "kind": "claim.made", "subject": OTHER, "ts": 3000},
    ])
}

fn item() -> Value {
    json!({"id": "walk", "kind": "record.timeline@1", "name": "Walk", "order": "a0",
           "params": {"target": "items/cursor/params/box/0", "from": 100, "to": 900}})
}

fn markers(doc: &Value) -> Vec<(i64, Vec<String>)> {
    let lowered = lower(doc, "walk", &item()).unwrap_or_else(|r| panic!("refused: {}", r[0].what));
    let mut out: Vec<(i64, Vec<String>)> = lowered.sections["markers"]
        .as_object()
        .expect("markers")
        .iter()
        .map(|(id, m)| {
            assert!(id.starts_with("record."), "marker {id} is named record.<n>");
            assert_eq!(m["kind"], "record");
            let events = m["events"]
                .as_array()
                .expect("events")
                .iter()
                .map(|e| e.as_str().unwrap().to_string())
                .collect();
            (m["t"].as_i64().expect("t in flicks"), events)
        })
        .collect();
    out.sort();
    out
}

fn secs(s: f64) -> i64 {
    (s * FLICKS as f64).round() as i64
}

#[test]
fn fit_to_rescales_the_gaps_between_events_and_keeps_their_order() {
    assert_eq!(
        markers(&doc("8s", three())),
        vec![
            (secs(0.5), vec![ev(1)]),
            (secs(2.0), vec![ev(2)]),
            (secs(6.5), vec![ev(3)])
        ]
    );
    assert_eq!(
        markers(&doc("14s", three())),
        vec![
            (secs(0.5), vec![ev(1)]),
            (secs(3.5), vec![ev(2)]),
            (secs(12.5), vec![ev(3)])
        ]
    );
}

#[test]
fn only_the_subjects_events_of_the_read_kinds_make_markers() {
    let ids: Vec<String> = markers(&doc("8s", three()))
        .into_iter()
        .flat_map(|(_, e)| e)
        .collect();
    assert_eq!(ids, vec![ev(1), ev(2), ev(3)]);
}

#[test]
fn the_target_steps_from_from_to_to_at_each_events_time() {
    let lowered = lower(&doc("8s", three()), "walk", &item())
        .unwrap_or_else(|r| panic!("refused: {}", r[0].what));
    let channels = lowered.sections["channels"].as_object().expect("channels");
    assert_eq!(channels.len(), 1);
    let channel = channels.values().next().unwrap();
    assert_eq!(channel["target"], "items/cursor/params/box/0");
    let keys: Vec<(i64, f64)> = channel["keys"]
        .as_object()
        .unwrap()
        .values()
        .map(|k| (k["t"].as_i64().unwrap(), k["value"].as_f64().unwrap()))
        .collect();
    assert_eq!(
        keys,
        vec![(secs(0.5), 100.0), (secs(2.0), 500.0), (secs(6.5), 900.0)]
    );
}

#[test]
fn a_record_with_no_event_of_its_subject_and_kinds_is_refused() {
    let mut d = doc("8s", three());
    d["record"]["subject"] = json!("task:01JB77CF000000000000000003");
    let refused = lower(&d, "walk", &item()).err().expect("refused");
    assert_eq!(refused[0].path, "record/events");
}

#[test]
fn a_record_without_its_fit_is_refused() {
    let mut d = doc("8s", three());
    d["record"].as_object_mut().unwrap().remove("fit_to");
    let refused = lower(&d, "walk", &item()).err().expect("refused");
    assert_eq!(refused[0].path, "record/fit_to");
}
