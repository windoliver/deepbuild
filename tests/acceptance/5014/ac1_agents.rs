use std::sync::{Arc, MutexGuard};

use deep_shell::ui::{AnyWindowHandle, ElementId, TestAppContext};
use serde_json::{json, Value};

use crate::hub::{StandIn, AGENTS_SUBSCRIBE};
use crate::idle::{hub_reads_since, idle_for, one_frame_after_push, QUIET, SETTLE};
use crate::scripted::record_answer;
use crate::window::{labels, open, show};

pub const ZERO_READS: &str =
    "ac1_agents::ac1_the_agents_page_shown_with_no_agent_changing_makes_0_hub_reads_over_10_s";

const SERVER_READ: &str = "stand-in server as the hub read it";
const SERVER_PUSHED: &str = "stand-in server the push brought";

fn server(name: &str) -> Value {
    json!({ "name": name, "spec": { "transport": "stdio", "scope": { "repos": [] } }, "agents": ["claude-code"] })
}

fn model(server_name: &str) -> Value {
    json!({
        "agents": [{ "id": "claude-code", "name": "Claude Code", "installed": true }],
        "servers": [server(server_name)],
        "skills": [],
        "syncs": [],
    })
}

fn agents_hub() -> StandIn {
    let no_events = |_: u64| Value::Null;
    StandIn::start(Arc::new(move |method: &str, params: &Value| match method {
        "agents.read" => model(SERVER_READ),
        AGENTS_SUBSCRIBE => json!({ "subscribed": true, "agents": model(SERVER_READ) }),
        _ => record_answer(method, params, &no_events, 0).unwrap_or(json!({})),
    }))
}

fn shown_agents_page(cx: &mut TestAppContext, hub: &StandIn) -> (AnyWindowHandle, MutexGuard<'static, ()>) {
    let (window, guard) = open(cx, hub);
    show(cx, window, "page/agents");
    idle_for(cx, window, SETTLE);
    (window, guard)
}

fn first_server_row(cx: &mut TestAppContext, window: AnyWindowHandle) -> Vec<String> {
    labels(cx, window, &ElementId::from(("agents-server", 0usize)))
}

#[deep_shell::ui::test]
fn ac1_the_agents_page_shown_with_no_agent_changing_makes_0_hub_reads_over_10_s(cx: &mut TestAppContext) {
    let hub = agents_hub();
    let (window, _home) = shown_agents_page(cx, &hub);
    assert!(
        first_server_row(cx, window).iter().any(|row| row.contains(SERVER_READ)),
        "BLOCKED: the Agents page never drew the hub's agent model (server rows: {:?})",
        first_server_row(cx, window)
    );

    let before = hub.calls().len();
    idle_for(cx, window, QUIET);
    let reads = hub_reads_since(&hub, before);
    assert!(
        reads.is_empty(),
        "FAIL: with the Agents page shown and no agent changing for 10 s, the app made {} hub reads, not 0: {reads:?}",
        reads.len()
    );
}

#[deep_shell::ui::test]
fn ac1_an_agent_change_the_hub_pushes_reaches_the_agents_page_within_one_frame(cx: &mut TestAppContext) {
    let hub = agents_hub();
    let (window, _home) = shown_agents_page(cx, &hub);
    assert!(
        hub.subscribed(AGENTS_SUBSCRIBE),
        "FAIL: the Agents page shown for 1 s never subscribed to agent-model changes ({AGENTS_SUBSCRIBE}); calls: {:?}",
        hub.calls().iter().map(|call| call.method.as_str()).collect::<Vec<_>>()
    );

    assert!(
        hub.push(AGENTS_SUBSCRIBE, json!({ "agents": { "servers": [server(SERVER_PUSHED)] } })),
        "BLOCKED: the stand-in hub couldn't write the push"
    );
    one_frame_after_push(cx, window);
    let rows = first_server_row(cx, window);
    assert!(
        rows.iter().any(|row| row.contains(SERVER_PUSHED)),
        "FAIL: one frame after the hub pushed a changed server, the Agents page draws {rows:?}, not \"{SERVER_PUSHED}\""
    );
}
