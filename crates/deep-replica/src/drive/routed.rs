use deep_canvas_input::actions::{controls, Spec};
use deep_canvas_input::keys::Bound;
use serde_json::{json, Value};

use super::Replica;

struct Routed {
    card: bool,
    docs: Vec<Value>,
    t: i64,
}

fn row(at: &Routed, kind: &str, target: &Value, fields: Value) -> Value {
    let mut out = json!({
        "serial": null, "t": at.t, "kind": kind, "target": target, "delivered_to": null, "control": null,
        "action": null, "context": null, "entry": null, "dropped": "none", "why": null,
    });
    for (k, v) in fields.as_object().into_iter().flatten() {
        out[k] = v.clone();
    }
    out
}

fn card_presented(at: &Routed, kind: &str, target: &Value) -> Value {
    row(
        at,
        kind,
        target,
        json!({"dropped": "router", "why": {"kind": "card_presented"}}),
    )
}

fn holds(spec: &Spec, doc: &Value, t: i64, action: usize, code: &str) -> bool {
    let table = spec.table(doc, t);
    let mut chords = table.chords(action);
    chords.any(|b| matches!(b, Bound::Key(chord) if chord.split('+').any(|k| k == code)))
}

fn key_rows(at: &Routed, code: &str, target: &Value) -> Vec<Value> {
    let pieces = at.docs.iter().any(|doc| !controls(doc).is_empty());
    if at.card && pieces {
        return vec![card_presented(at, "key", target)];
    }
    let mut out = Vec::new();
    for doc in &at.docs {
        for spec in controls(doc) {
            let Some((context, held)) = spec
                .context_at(doc, at.t)
                .ok()
                .and_then(|c| spec.contexts.get(c))
            else {
                continue;
            };
            let action = held.iter().find(|a| holds(&spec, doc, at.t, **a, code));
            let delivered = json!({"layer": "page", "id": spec.id});
            out.push(row(at, "key", target, match action {
                Some(a) => json!({"delivered_to": delivered, "control": spec.id, "context": context, "action": spec.actions[*a].name}),
                None => json!({"delivered_to": delivered, "control": spec.id, "context": context, "dropped": "control",
                               "why": {"kind": "no_action", "key": code, "context": context}}),
            }));
        }
    }
    out
}

fn look_rows(at: &Routed, target: &Value) -> Vec<Value> {
    let looks = at
        .docs
        .iter()
        .flat_map(controls)
        .filter(|s| s.look.is_some());
    looks
        .map(|spec| match at.card {
            true => card_presented(at, "look", target),
            false => row(at, "look", target, json!({"control": spec.id, "dropped": "router", "why": {"kind": "pointer_unlocked"}})),
        })
        .collect()
}

fn rows(at: &Routed, kind: &str, keys: &[String], target: &Value) -> Vec<Value> {
    match kind {
        "press" => keys
            .iter()
            .filter_map(|k| deep_app::key_code(k))
            .flat_map(|(code, _)| key_rows(at, &code, target))
            .collect(),
        "hover" => look_rows(at, target),
        _ => Vec::new(),
    }
}

impl Replica {
    pub(super) fn input_routed(&mut self, kind: &str, act: &Value, locator: &Value) -> u64 {
        let at = Routed {
            card: self.cx.update(|cx| deep_app::card::showing(cx).is_some()),
            docs: self.hub_copy.core(|core| core.page_docs()),
            t: self.clock.t as i64,
        };
        let keys: Vec<String> = act["keys"]
            .as_str()
            .unwrap_or_default()
            .split_whitespace()
            .map(str::to_owned)
            .collect();
        for input in rows(&at, kind, &keys, locator) {
            self.trace.push(json!({"input": input}));
        }
        let when = self.clock.t;
        self.input_at(when);
        when
    }
}
