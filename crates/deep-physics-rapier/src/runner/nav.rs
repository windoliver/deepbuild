use base64::Engine;
use deep_canvas_physics::nav;
use serde_json::{json, Value};

use super::{dims, Run};

impl Run {
    pub(super) fn reach(&self, call: &Value) -> Option<Value> {
        let refuse = |path: &str, what: String| json!({"ok": false, "code": "bad_reach", "path": path, "what": what});
        let (world, _) = match self
            .build(call.get("world")?)
            .and_then(dims::solid("nav.reach"))
        {
            Ok(built) => built,
            Err(e) => return Some(e),
        };
        let Some(text) = call.get("graph").and_then(Value::as_str) else {
            let what = "the call gives no graph: nav.reach reads a baked graph and never bakes one";
            return Some(
                json!({"ok": true, "kind": "nav.reach", "verdict": "BLOCKED", "failures": [], "inconclusive": [], "result": {"pairs": []}, "what": what}),
            );
        };
        let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(text) else {
            return Some(refuse(
                "graph",
                "the graph isn't base64 of a nav.graph asset's bytes".to_string(),
            ));
        };
        let graph = match nav::graph(&bytes) {
            Ok(graph) => graph,
            Err(what) => return Some(refuse("graph", what)),
        };
        Some(nav::reach(&world, &graph, call).unwrap_or_else(|what| refuse("", what)))
    }
}
