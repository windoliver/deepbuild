use deep_canvas_input::actions::{controls, Spec};
use deep_canvas_input::keys::Bound;
use deep_shell::ui::{Keystroke, Modifiers};
use serde_json::{json, Value};

use super::Replica;

struct Routed {
    card: bool,
    page: Option<String>,
    keys: bool,
    locked: bool,
    holder: Value,
    docs: Vec<(String, Value)>,
    t: i64,
}

impl Routed {
    fn row(&self, kind: &str, target: &Value, fields: Value) -> Value {
        let mut out = json!({
            "serial": null, "t": self.t, "kind": kind, "target": target, "delivered_to": null, "control": null,
            "action": null, "context": null, "entry": null, "dropped": "none", "why": null,
        });
        for (k, v) in fields.as_object().into_iter().flatten() {
            out[k] = v.clone();
        }
        out
    }

    fn router(&self, kind: &str, target: &Value, why: Value) -> Value {
        self.row(kind, target, json!({"dropped": "router", "why": why}))
    }

    fn shown(&self) -> Option<&Value> {
        let page = self.page.as_ref()?;
        let held = self.docs.iter().find(|(session, _)| session == page);
        held.map(|(_, doc)| doc)
    }

    fn any_control(&self) -> bool {
        self.docs.iter().any(|(_, doc)| !controls(doc).is_empty())
    }

    fn key(&self, code: &str, target: &Value) -> Vec<Value> {
        if !self.any_control() {
            return Vec::new();
        }
        if self.card {
            return vec![self.router("key", target, json!({"kind": "card_presented"}))];
        }
        let Some(doc) = self.shown().filter(|_| self.keys) else {
            let why = json!({"kind": "not_focused", "holder": self.holder});
            return vec![self.router("key", target, why)];
        };
        let specs = controls(doc);
        let rows = specs.iter().filter_map(|spec| {
            let at = spec.context_at(doc, self.t).ok()?;
            let (context, open) = spec.contexts.get(at)?;
            let table = spec.table(doc, self.t);
            let pressed = |a: &&usize| {
                table
                    .chords(**a)
                    .any(|by| matches!(by, Bound::Key(chord) if chord == code))
            };
            let reached = json!({"delivered_to": {"layer": "page", "id": spec.id}, "control": spec.id, "context": context});
            let mut row = self.row("key", target, reached);
            match open.iter().find(pressed) {
                Some(a) => row["action"] = json!(spec.actions[*a].name),
                None => {
                    row["dropped"] = json!("control");
                    row["why"] = json!({"kind": "no_action", "key": code, "context": context});
                }
            }
            Some(row)
        });
        rows.collect()
    }

    fn look(&self, target: &Value) -> Vec<Value> {
        let looks = |doc: &Value| -> Vec<Spec> {
            let specs = controls(doc).into_iter();
            specs.filter(|s| s.look.is_some()).collect()
        };
        if self.card {
            let any = self.docs.iter().any(|(_, doc)| !looks(doc).is_empty());
            let why = json!({"kind": "card_presented"});
            return Vec::from_iter(any.then(|| self.router("look", target, why)));
        }
        let specs = self.shown().map(looks).unwrap_or_default();
        let rows = specs.iter().map(|spec| match self.locked {
            true => {
                let reached =
                    json!({"delivered_to": {"layer": "page", "id": spec.id}, "control": spec.id});
                self.row("look", target, reached)
            }
            false => {
                let mut row = self.router("look", target, json!({"kind": "pointer_unlocked"}));
                row["control"] = json!(spec.id);
                row
            }
        });
        rows.collect()
    }
}

fn code(stroke: &str) -> Option<String> {
    let pressed = Keystroke::parse_with_os(stroke, deep_app::actions::host()).ok()?;
    let besides_shift = Modifiers {
        shift: false,
        ..pressed.modifiers
    };
    if besides_shift.modified() {
        return None;
    }
    deep_app::key_code(&pressed.key).map(|(code, _)| code)
}

impl Replica {
    pub(super) fn input_routed(&mut self, kind: &str, act: &Value, locator: &Value) -> u64 {
        let canvas = self.canvas.clone();
        let taken = self
            .cx
            .update_window(self.window, |_, window, cx| canvas.read(cx).takes(window));
        let (page, keys, locked) = taken.unwrap_or_default();
        let at = Routed {
            card: self.cx.update(|cx| deep_app::card::showing(cx).is_some()),
            page,
            keys,
            locked,
            holder: json!(self.focus.as_ref().map(|f| f.summary())),
            docs: self.hub_copy.core(|core| core.page_docs()),
            t: self.clock.t as i64,
        };
        let strokes: Vec<&str> = act["keys"]
            .as_str()
            .unwrap_or_default()
            .split_whitespace()
            .collect();
        let sent = strokes
            .iter()
            .all(|k| Keystroke::parse_with_os(k, deep_app::actions::host()).is_ok());
        let rows: Vec<Value> = match kind {
            "press" if sent => {
                let codes = strokes.iter().filter_map(|k| code(k));
                codes.flat_map(|code| at.key(&code, locator)).collect()
            }
            "hover" => at.look(locator),
            _ => Vec::new(),
        };
        for input in rows {
            self.trace.push(json!({"input": input}));
        }
        let when = self.clock.t;
        self.input_at(when);
        when
    }
}

#[cfg(test)]
mod tests;
