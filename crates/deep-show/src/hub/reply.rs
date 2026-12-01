use deep_canvas::document::Issue;
use deep_canvas::show::Diff;
use serde_json::{json, Map, Value};

pub(crate) fn diff_reply(diff: Diff, reply: &mut Map<String, Value>) {
    reply.insert("changed".into(), json!(diff.changed));
    reply.insert("unchanged".into(), json!(diff.unchanged));
    reply.insert("created".into(), json!(diff.created));
    reply.insert("removed".into(), json!(diff.removed));
}

pub(crate) fn refused_reply(mut reply: Map<String, Value>, issues: &[Issue], check: bool) -> Value {
    reply.insert("outcome".into(), json!("refused"));
    if check {
        let blocked = crate::packs::blocked(issues) || reply.contains_key("blocked");
        reply.insert(
            "result".into(),
            json!(if blocked { "BLOCKED" } else { "FAIL" }),
        );
    }
    Value::Object(reply)
}
