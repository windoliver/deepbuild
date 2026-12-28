use serde_json::Value;

use crate::states;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Settled {
    pub handle: String,
    pub question: String,
    pub outcome: &'static str,
    pub answer: Option<String>,
    pub at: Option<u64>,
}

pub(crate) fn answer(events: &[Value], ask: &Value, end: &Value) -> Option<String> {
    let saved = end["data"]["decision"]
        .as_str()
        .and_then(|decision| crate::reached::saved(events, decision));
    let id = saved.unwrap_or(end)["data"]["answer"].as_str()?;
    let label = ask["data"]["options"]
        .as_array()
        .and_then(|options| options.iter().find(|option| option["id"] == id))
        .and_then(|option| option["label"].as_str());
    Some(crate::question::visible(label.unwrap_or(id)))
}

pub fn read(events: &[Value]) -> Vec<Settled> {
    let mut settled: Vec<Settled> = Vec::new();
    for event in events {
        let (outcome, handle) = match event["kind"].as_str() {
            Some("ask.answered") => ("answered", &event["subject"]),
            Some("ask.defaulted") => ("defaulted", &event["subject"]),
            Some("decision.applied") => ("decided_for_you", &event["data"]["ask"]),
            _ => continue,
        };
        let Some(handle) = handle.as_str().filter(|h| h.starts_with("ask:")) else {
            continue;
        };
        if !states::closes(event, handle) || settled.iter().any(|s| s.handle == handle) {
            continue;
        }
        let ask = crate::kinds::find(events, handle);
        let question = ask
            .and_then(|ask| ask["data"]["question"].as_str())
            .map(crate::question::visible)
            .unwrap_or_default();
        settled.push(Settled {
            handle: handle.to_owned(),
            question,
            outcome,
            answer: ask.and_then(|ask| answer(events, ask, event)),
            at: event["ts"].as_u64(),
        });
    }
    settled.retain(|s| !states::is_open(events, &s.handle));
    settled.reverse();
    settled
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn asked(id: &str, question: &str) -> Value {
        json!({"kind": "ask.created", "writer": "core", "id": id, "data": {"question": question}})
    }

    #[test]
    fn answered_defaulted_and_decided_asks_list_newest_first_and_open_ones_never() {
        let events = vec![
            asked("a1", "Push to main?"),
            asked("a2", "Which name?"),
            asked("a3", "Merge it?"),
            asked("a4", "Still open?"),
            json!({"kind": "ask.answered", "writer": "core", "subject": "ask:a1", "ts": 10, "data": {"answer": "allow"}}),
            json!({"kind": "ask.defaulted", "writer": "core", "subject": "ask:a2", "ts": 20, "data": {}}),
            json!({"kind": "decision.applied", "writer": "core", "subject": "ask:a3", "ts": 30, "data": {"ask": "ask:a3", "decision": "decision:d1"}}),
        ];
        let settled = read(&events);
        let rows: Vec<(&str, &str)> = settled
            .iter()
            .map(|s| (s.question.as_str(), s.outcome))
            .collect();
        assert_eq!(
            rows,
            [
                ("Merge it?", "decided_for_you"),
                ("Which name?", "defaulted"),
                ("Push to main?", "answered")
            ]
        );
    }

    #[test]
    fn a_closed_question_reads_with_the_answer_it_took_by_its_label() {
        let options =
            json!([{"id": "allow", "label": "Push it"}, {"id": "deny", "label": "Leave it"}]);
        let asked = |id: &str| json!({"kind": "ask.created", "writer": "core", "id": id, "data": {"question": "Push?", "options": options}});
        let events = vec![
            asked("a1"),
            asked("a2"),
            json!({"kind": "decision.created", "writer": "core", "id": "d1", "data": {"answer": "allow"}}),
            json!({"kind": "ask.defaulted", "writer": "core", "subject": "ask:a1", "ts": 10, "data": {"answer": "deny"}}),
            json!({"kind": "decision.applied", "writer": "core", "subject": "ask:a2", "ts": 20, "data": {"ask": "ask:a2", "decision": "decision:d1"}}),
        ];
        let answers: Vec<Option<String>> = read(&events).into_iter().map(|s| s.answer).collect();
        assert_eq!(
            answers,
            [Some("Push it".to_owned()), Some("Leave it".to_owned())]
        );
    }
}
