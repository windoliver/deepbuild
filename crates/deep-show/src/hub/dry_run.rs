use super::{Hub, Show};
use deep_canvas::document::Issue;
use serde_json::{json, Map, Value};

const IN_HELD_LOOK: &str = "dry_run_in_held_look";
const KEEPS_LOOK: &str = "dry_run_keeps_look";
pub const PLANTED: [&str; 2] = [IN_HELD_LOOK, KEEPS_LOOK];

impl Hub<'_> {
    pub(super) fn show_or_dry_run(&mut self, show: &Show) -> Value {
        if self.scenario.module_planted.as_deref() == Some(KEEPS_LOOK) {
            return self.show(show);
        }
        let held = (self.look.clone(), self.look_def.clone());
        let stood = self.current_rev(&show.doc);
        let reply = self.show(show);
        if show.dry_run || reply["outcome"] == "refused" && stood == self.current_rev(&show.doc) {
            (self.look, self.look_def) = held;
        }
        reply
    }

    pub(super) fn takes_look(&self, show: &Show) -> bool {
        !show.dry_run || self.scenario.module_planted.as_deref() != Some(IN_HELD_LOOK)
    }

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
