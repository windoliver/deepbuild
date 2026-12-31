use deep_canvas_input::actions::{controls, Spec};
use deep_shell::ui::test::TestWindowExt as _;
use deep_shell::ui::{Keystroke, Modifiers};
use serde_json::{json, Value};

use super::{sha256, Plant, Replica};

#[cfg(test)]
mod tests;

pub(super) struct Routed {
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

    fn key(&self, code: &str, target: &Value, taken: Option<&Value>) -> Vec<Value> {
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
        let Some(taken) = taken else {
            return Vec::new();
        };
        let wrote = taken["taken"]
            .as_array()
            .map(Vec::as_slice)
            .unwrap_or_default();
        let specs = controls(doc);
        let rows = specs.iter().filter_map(|spec| {
            let at = spec.context_at(doc, self.t).ok()?;
            let (context, _) = spec.contexts.get(at)?;
            let reached = json!({"delivered_to": {"layer": "page", "id": spec.id}, "control": spec.id, "context": context});
            let mut row = self.row("key", target, reached);
            let named = |w: &Value| {
                let index = w["value"]["action"].as_u64()? as usize;
                let action = spec.actions.get(index)?;
                (w["control"] == spec.id.as_str()).then(|| (action.name.clone(), w["entry"].clone()))
            };
            match wrote.iter().find_map(named) {
                Some((action, entry)) => {
                    row["action"] = json!(action);
                    row["entry"] = entry;
                }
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
    pub(super) fn routed_at(&mut self) -> Routed {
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
        self.hub_copy.core(|core| core.keyed());
        at
    }

    pub(super) fn press_keys(&mut self, keys: &[String], locator: &Value) {
        let at = self.routed_at();
        for key in keys {
            let twice = key == "enter" && self.plant == Some(Plant::PanelKeyTwice);
            for _ in 0..if twice { 2 } else { 1 } {
                let _ = (self.cx).update_window(self.window, |_, window, cx| window.press(key, cx));
            }
        }
        self.pressed(at, keys, locator);
    }

    pub(super) fn track_file(&mut self) -> Value {
        let held = self.hub_copy.core(|core| core.input_track()).to_string();
        let path = self.out.join("track.json");
        let hash = sha256(held.as_bytes());
        let _ = std::fs::write(&path, held);
        json!({"sha256": hash, "path": path})
    }

    fn pressed(&mut self, at: Routed, keys: &[String], locator: &Value) {
        let mut keyed = self.hub_copy.core(|core| core.keyed());
        let codes = keys.iter().filter_map(|k| code(k));
        let rows: Vec<Value> = codes
            .flat_map(|code| {
                let n = keyed.iter().position(|k| k["code"] == code.as_str());
                let taken = n.map(|n| keyed.remove(n));
                at.key(&code, locator, taken.as_ref())
            })
            .collect();
        for input in rows {
            self.trace.push(json!({"input": input}));
        }
    }

    pub(super) fn input_routed(&mut self, kind: &str, locator: &Value) -> u64 {
        let at = self.routed_at();
        let rows: Vec<Value> = match kind {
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
