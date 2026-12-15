use std::sync::Arc;
use std::time::Duration;

use deep_shell::ui::{ElementId, TestAppContext};
use serde_json::{json, Value};

use crate::hub::{record_answer, StandIn};
use crate::window::{every_label, labels, open, pass, show};

const HIDDEN: Duration = Duration::from_secs(60);
const SHOWN_WITHIN: Duration = Duration::from_millis(100);
const FRAME: Duration = Duration::from_micros(16_667);
const TICK: Duration = Duration::from_millis(250);

fn reading(n: usize) -> String {
    format!("stand-in reading {n}")
}

fn agents(n: usize) -> Value {
    json!({
        "agents": [{ "id": "claude-code", "name": "Claude Code", "installed": true }],
        "servers": [{ "name": reading(n), "spec": { "transport": "stdio", "scope": { "repos": [] } }, "agents": ["claude-code"] }],
        "skills": [],
        "syncs": [],
    })
}

#[deep_shell::ui::test]
fn ac2_a_hidden_agents_page_asks_the_hub_nothing_and_shown_again_reads_once_within_100_ms(cx: &mut TestAppContext) {
    let no_events = |_: u64| Value::Null;
    let hub = StandIn::start(Arc::new(move |method: &str, params: &Value, n: usize| match method {
        "agents.read" => agents(n),
        _ => record_answer(method, params, &no_events, 0).unwrap_or(json!({})),
    }));
    let (window, _home) = open(cx, &hub);
    let mut failures = Vec::new();

    show(cx, window, "page/agents");
    show(cx, window, "page/home");
    let before = hub.count("agents.read");
    pass(cx, window, HIDDEN, TICK);
    let hidden = hub.count("agents.read") - before;
    if hidden != 0 {
        failures.push(format!(
            "with the Agents page hidden for 60 s, the stand-in hub received {hidden} agents.read, not 0"
        ));
    }

    let before = hub.count("agents.read");
    show(cx, window, "page/agents");
    pass(cx, window, SHOWN_WITHIN, FRAME);
    let shown = hub.count("agents.read") - before;
    if shown != 1 {
        failures.push(format!(
            "shown again, the Agents page made {shown} agents.read within 100 ms, not 1"
        ));
    }
    let newest = reading(hub.count("agents.read"));
    let rows = labels(cx, window, &ElementId::from(("agents-server", 0usize)));
    if !rows.iter().any(|row| row.contains(&newest)) {
        let drawn: Vec<String> = every_label(cx, window)
            .into_iter()
            .filter(|label| label.contains("stand-in reading"))
            .collect();
        failures.push(format!(
            "shown again, the Agents page draws {drawn:?}, not the hub's newest reading, \"{newest}\" (server rows: {rows:?})"
        ));
    }
    assert!(failures.is_empty(), "FAIL: {}", failures.join("; "));
}
