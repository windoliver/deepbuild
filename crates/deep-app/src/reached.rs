use serde_json::Value;

use crate::{copy, states};

fn routed<'a>(events: &'a [Value], handle: &'a str) -> impl Iterator<Item = &'a Value> + 'a {
    events.iter().filter(move |event| {
        event["kind"] == "ask.routed" && event["writer"] == "core" && event["subject"] == handle
    })
}

pub fn fields(events: &[Value], ask: &Value, now: u64) -> Vec<(String, String)> {
    let handle = states::handle(ask);
    let routes: Vec<&Value> = routed(events, &handle).collect();
    let mut fields = Vec::new();
    if let [first, _, ..] = routes.as_slice() {
        fields.push((
            copy::text("kinds.field_first").to_owned(),
            first["data"]["to"].as_str().unwrap_or_default().to_owned(),
        ));
    }
    let open = !events.iter().any(|event| states::closes(event, &handle));
    let next = match (routes.as_slice(), open) {
        ([only], true) => only["data"]["next"].as_str(),
        _ => None,
    };
    if let Some(next) = next {
        let created = ask["ts"].as_u64().unwrap_or(now);
        let deadline = ask["data"]["deadline"].as_u64().unwrap_or(created);
        let at = created + deadline.saturating_sub(created).div_ceil(2);
        fields.push((
            copy::text("kinds.field_next").to_owned(),
            copy::fill("kinds.goes_next", &[&next, &states::moment(at, now)]),
        ));
    }
    fields
}

pub fn answered_by(events: &[Value], handle: &str) -> Option<String> {
    routed(events, handle).next()?;
    let end = events.iter().find(|event| states::closes(event, handle))?;
    let answer = |ask: &str| {
        events
            .iter()
            .find(|event| event["kind"] == "ask.answered" && event["subject"] == ask)
            .and_then(|event| event["actor"].as_str())
            .map(str::to_owned)
    };
    if end["kind"] != "decision.applied" {
        return answer(handle);
    }
    let decision = end["data"]["decision"].as_str()?;
    let saved = events.iter().find(|event| {
        event["kind"] == "decision.created"
            && event["id"]
                .as_str()
                .map(|id| format!("decision:{id}"))
                .as_deref()
                == Some(decision)
    })?;
    answer(saved["data"]["ask"].as_str()?)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::answered_by;

    #[test]
    fn a_second_persons_ask_closed_by_the_first_persons_decision_names_who_answered() {
        let events = vec![
            json!({"kind": "ask.created", "id": "A", "data": {}}),
            json!({"kind": "ask.routed", "id": "R1", "writer": "core", "subject": "ask:A", "data": {"to": "maya"}}),
            json!({"kind": "ask.answered", "id": "W", "writer": "core", "actor": "maya", "subject": "ask:A", "data": {"answer": "yes"}}),
            json!({"kind": "decision.created", "id": "D", "writer": "core", "data": {"ask": "ask:A"}}),
            json!({"kind": "ask.created", "id": "B", "data": {}}),
            json!({"kind": "ask.routed", "id": "R2", "writer": "core", "subject": "ask:B", "data": {"to": "bob"}}),
            json!({"kind": "decision.applied", "id": "P", "writer": "core", "data": {"ask": "ask:B", "decision": "decision:D"}}),
        ];
        assert_eq!(answered_by(&events, "ask:A").as_deref(), Some("maya"));
        assert_eq!(answered_by(&events, "ask:B").as_deref(), Some("maya"));
        assert_eq!(answered_by(&events[3..4], "ask:A"), None);
    }
}
