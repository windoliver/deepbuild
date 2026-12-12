use super::{Hub, Show};
use deep_canvas::document::Issue;
use serde_json::{json, Map, Value};

impl Hub<'_> {
    pub(crate) fn provided_rows(
        &mut self,
        show: &Show,
        built: &Value,
        issues: &mut Vec<Issue>,
    ) -> Vec<Value> {
        if show.dry_run {
            return Vec::new();
        }
        issues.extend(self.sandbox.provide(&self.startup.sealed, &show.doc, built));
        self.sandbox
            .provided
            .get(&show.doc)
            .cloned()
            .unwrap_or_default()
    }

    pub(crate) fn dry_run_reply(
        &self,
        base_rev: u64,
        issues: &[Issue],
        mut reply: Map<String, Value>,
    ) -> Value {
        reply.insert("rev".into(), json!(base_rev));
        reply.insert("dry_run".into(), json!(true));
        let error = self.issue_reply(issues, &mut reply);
        let outcome = if error { "refused" } else { "checked" };
        reply.insert("outcome".into(), json!(outcome));
        Value::Object(reply)
    }
}
