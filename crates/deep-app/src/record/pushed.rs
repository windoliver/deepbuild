use std::cell::RefCell;
use std::collections::HashMap;
use std::time::Duration;

use serde_json::Value;

use crate::hub::HubClient;

#[derive(Default)]
struct Pushed {
    client: Option<HubClient>,
    subscriptions: Vec<(&'static str, Value, Option<String>)>,
    models: HashMap<String, Value>,
    at: u64,
    moved: bool,
}

thread_local! {
    static PUSHED: RefCell<Pushed> = RefCell::new(Pushed::default());
}

pub fn terminal_key(session: &str) -> String {
    format!("terminal:{session}")
}

fn key_of(method: &str, params: &Value) -> Option<(String, &'static str)> {
    match method {
        "agents.subscribe" => Some(("agents".to_owned(), "agents")),
        "terminal.subscribe" => Some((terminal_key(params["session"].as_str()?), "cells")),
        _ => None,
    }
}

fn patch(model: &mut Value, frame: &Value) {
    for (key, value) in frame.as_object().into_iter().flatten() {
        let Some(rows) = value.as_array().filter(|_| key == "rows") else {
            model[key] = value.clone();
            continue;
        };
        for row in rows {
            let Some(y) = row["y"].as_u64().map(|y| y as usize) else {
                continue;
            };
            for list in ["text", "runs", "glyphs"] {
                if let Some(slot) = model[list].as_array_mut().and_then(|held| held.get_mut(y)) {
                    *slot = row[list].clone();
                }
            }
        }
    }
}

impl Pushed {
    fn connected(&mut self) -> Option<&mut HubClient> {
        if self.client.is_none() {
            self.client = HubClient::app().ok();
        }
        self.client.as_mut()
    }

    fn call(&mut self, method: &'static str, params: Value) {
        let reply = self.connected().and_then(|client| {
            let reply = client.call(method, params.clone()).ok()?;
            Some((reply, client.last_id()))
        });
        self.subscriptions.retain(|(held, _, _)| *held != method);
        let id = reply.as_ref().map(|(_, id)| id.clone());
        self.subscriptions.push((method, params.clone(), id));
        let seed = reply.zip(key_of(method, &params));
        if let Some(((reply, _), (key, frame))) = seed {
            if let Some(model) = reply.get(frame).filter(|model| !model.is_null()) {
                self.models.insert(key, model.clone());
                self.at += 1;
                self.moved = true;
            }
        }
    }

    fn arrived(&mut self, line: &Value) {
        let id = line.get("id").and_then(Value::as_str);
        let keys: Vec<(String, &'static str)> = (self.subscriptions.iter())
            .filter(|(_, _, held)| held.is_some() && held.as_deref() == id)
            .filter_map(|(method, params, _)| key_of(method, params))
            .filter(|(_, frame)| line.get(*frame).is_some())
            .collect();
        for (key, frame) in keys {
            if let Some(model) = self.models.get_mut(&key) {
                patch(model, &line[frame]);
                self.at += 1;
                self.moved = true;
            }
        }
    }
}

pub(super) fn poll(up: bool) {
    PUSHED.with(|pushed| {
        let mut pushed = pushed.borrow_mut();
        let lost = (pushed.subscriptions.iter()).any(|(_, _, id)| id.is_none());
        if pushed.client.is_none() && up && lost {
            for (method, params, _) in std::mem::take(&mut pushed.subscriptions) {
                pushed.call(method, params);
            }
        }
        loop {
            let Some(client) = pushed.client.as_mut() else {
                return;
            };
            match client.next(Duration::ZERO) {
                Ok(Some(line)) => pushed.arrived(&line),
                Ok(None) => return,
                Err(_) => {
                    pushed.client = None;
                    for (_, _, id) in &mut pushed.subscriptions {
                        *id = None;
                    }
                    return;
                }
            }
        }
    });
}

pub(super) fn take_moved() -> bool {
    PUSHED.with(|pushed| std::mem::take(&mut pushed.borrow_mut().moved))
}

pub fn subscribe(method: &'static str, params: Value) {
    let hub =
        super::READER.with(|cell| matches!(cell.borrow().as_ref(), Some(super::Source::Hub(_))));
    if !hub || crate::hub::local().is_some() {
        return;
    }
    PUSHED.with(|pushed| {
        let mut pushed = pushed.borrow_mut();
        let live = (pushed.subscriptions.iter())
            .any(|(held, given, id)| *held == method && *given == params && id.is_some());
        if !live {
            pushed.call(method, params);
        }
    });
}

pub fn pushed_at() -> u64 {
    PUSHED.with(|pushed| pushed.borrow().at)
}

pub fn model(key: &str) -> Option<Value> {
    PUSHED.with(|pushed| pushed.borrow().models.get(key).cloned())
}
