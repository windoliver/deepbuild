mod show_run;

use std::time::Duration;

use deep_codecs::HELPER_LIMIT;
use deep_gpu::wait::{CALL_LIMIT, POLL_LIMIT};
use serde_json::{json, Value};

use show_run::{answered_within, World, LEASE};

const EXPIRED: &str = "#1414.30079635";
const ENDS_ON_THE_THREE: &str = "#1414.5dd9d39f";
const DOC: &str = "01JB1414K0000000000000000A";
const KIT_MARGIN: Duration = Duration::from_secs(900);

fn kit_scenario(world: &World, planted: Option<&str>) -> Value {
    let mut scenario = json!({
        "evidence": world.evidence(),
        "sessions": {},
        "processes": [
            {"pid": 1, "ppid": 0, "start": 0}, {"pid": 3000, "ppid": 1, "start": 100},
            {"pid": 3001, "ppid": 3000, "start": 110}, {"pid": 3002, "ppid": 3001, "start": 3000}
        ],
        "panels": {"main": {"rect": [0, 0, 1280, 720]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": [{"call": "kit", "modules": ["test.kit.gpu"], "parts": ["fixtures"], "backends": ["gpu"]}]
    });
    if let Some(planted) = planted {
        scenario["planted"] = json!(planted);
    }
    scenario
}

fn failing_verdicts(value: &Value, at: &str, found: &mut Vec<String>) {
    match value {
        Value::Object(map) => {
            if map.get("verdict").and_then(Value::as_str) == Some("FAIL") {
                found.push(at.to_string());
            }
            for (key, inner) in map {
                failing_verdicts(inner, &format!("{at}.{key}"), found);
            }
        }
        Value::Array(list) => {
            for (i, inner) in list.iter().enumerate() {
                failing_verdicts(inner, &format!("{at}[{i}]"), found);
            }
        }
        _ => {}
    }
}

fn kit_reads_inconclusive_and_holds_no_lease(id: &str, planted: &str, within: Duration) {
    let world = World::new(planted);
    let answered = answered_within(
        id,
        &world,
        &kit_scenario(&world, Some(planted)),
        within,
        &format!("a kit planted with {planted} must end"),
    );
    let reply = answered
        .replies
        .first()
        .unwrap_or_else(|| panic!("{id}: the kit planted with {planted} has no reply"));
    let mut wrong = Vec::new();
    if reply["verdict"] != "INCONCLUSIVE" {
        wrong.push(format!("it reads {}, not INCONCLUSIVE", reply["verdict"]));
    }
    let mut failed = Vec::new();
    failing_verdicts(reply, "reply", &mut failed);
    if !failed.is_empty() {
        wrong.push(format!("it reads FAIL at {}", failed.join(", ")));
    }
    if reply["lease"]["gpu"] != true {
        wrong.push(format!(
            "it held no GPU lease to release, so its release proves nothing: its lease is {}",
            reply["lease"]
        ));
    }
    if let Some(holder) = &answered.lease_after {
        wrong.push(format!(
            "after its answer it still holds the GPU lease {LEASE}, holder {}",
            holder.trim()
        ));
    }
    assert!(
        wrong.is_empty(),
        "{id}: a kit planted with {planted} reads INCONCLUSIVE and holds 0 leases afterwards: {}; reply {reply}",
        wrong.join("; ")
    );
}

#[test]
fn ac4_and_ac12_the_unplanted_kit_on_this_machine_passes_holding_the_lease_and_releases_it() {
    let world = World::new("kit-unplanted");
    let answered = answered_within(
        EXPIRED,
        &world,
        &kit_scenario(&world, None),
        KIT_MARGIN,
        "the unplanted kit must end",
    );
    let reply = answered.replies.first().cloned().unwrap_or(Value::Null);
    assert!(
        reply["verdict"] == "PASS" && reply["lease"]["gpu"] == true,
        "{EXPIRED} {ENDS_ON_THE_THREE}: BLOCKED: the unplanted kit doesn't pass holding the GPU lease here, so its planted twins prove nothing on this machine: {reply}"
    );
    assert!(
        answered.lease_after.is_none(),
        "{EXPIRED} {ENDS_ON_THE_THREE}: after the unplanted kit's answer it still holds the GPU lease {LEASE}, holder {:?}",
        answered.lease_after
    );
}

#[test]
fn ac4_a_kit_that_ends_on_an_expired_device_poll_reads_inconclusive_and_releases_its_lease() {
    kit_reads_inconclusive_and_holds_no_lease(
        EXPIRED,
        "device_poll_never_finishes",
        POLL_LIMIT * 2 + KIT_MARGIN,
    );
}

#[test]
fn ac12_a_kit_that_ends_on_a_dead_render_thread_reads_inconclusive_and_holds_no_lease() {
    kit_reads_inconclusive_and_holds_no_lease(
        ENDS_ON_THE_THREE,
        "kit_render_thread_dies",
        CALL_LIMIT + KIT_MARGIN,
    );
}

#[test]
fn ac12_a_kit_that_ends_on_a_dead_helper_reads_inconclusive_and_holds_no_lease() {
    kit_reads_inconclusive_and_holds_no_lease(
        ENDS_ON_THE_THREE,
        "kit_helper_dies",
        HELPER_LIMIT + KIT_MARGIN,
    );
}

#[test]
fn ac12_a_kit_that_ends_on_a_silent_helper_reads_inconclusive_and_holds_no_lease() {
    kit_reads_inconclusive_and_holds_no_lease(
        ENDS_ON_THE_THREE,
        "kit_helper_silent",
        HELPER_LIMIT * 2 + KIT_MARGIN,
    );
}
