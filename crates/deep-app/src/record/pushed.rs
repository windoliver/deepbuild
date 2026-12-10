use std::cell::RefCell;
use std::collections::HashMap;

use serde_json::Value;

use super::worker::Step;
use super::{RecordReader, Source, READER};
use crate::hub::HubClient;

#[derive(Default)]
pub(super) struct Held {
    subscriptions: Vec<(&'static str, Value, Option<String>)>,
    models: HashMap<String, Value>,
}

#[derive(Default)]
struct Shown {
    models: HashMap<String, Value>,
    at: u64,
    moved: bool,
}

thread_local! {
    static SHOWN: RefCell<Shown> = RefCell::new(Shown::default());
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

impl Held {
    fn hold(&mut self, method: &'static str, params: Value, id: Option<String>) {
        self.subscriptions.retain(|(held, _, _)| *held != method);
        self.subscriptions.push((method, params, id));
    }

    fn call(&mut self, client: &mut HubClient, method: &'static str, params: Value) -> Vec<Step> {
        let reply = client.call(method, params.clone()).ok();
        let id = reply.as_ref().map(|_| client.last_id());
        self.hold(method, params.clone(), id);
        let seeded = reply
            .zip(key_of(method, &params))
            .and_then(|(reply, (key, frame))| {
                let model = reply.get(frame).filter(|model| !model.is_null())?.clone();
                self.models.insert(key.clone(), model.clone());
                Some(Step::Pushed(key, Box::new(model)))
            });
        seeded.into_iter().collect()
    }
}

impl RecordReader {
    pub(super) fn subscribe(&mut self, method: &'static str, params: Value) {
        let live = (self.pushed.subscriptions.iter())
            .any(|(held, given, id)| *held == method && *given == params && id.is_some());
        if live {
            return;
        }
        let Some(client) = self.client.as_mut() else {
            self.pushed.hold(method, params, None);
            return;
        };
        let steps = self.pushed.call(client, method, params);
        self.tell_all(steps);
    }

    pub(super) fn subscribe_again(&mut self, client: &mut HubClient) {
        let mut steps = Vec::new();
        for (method, params, _) in self.pushed.subscriptions.clone() {
            steps.extend(self.pushed.call(client, method, params));
        }
        self.tell_all(steps);
    }

    pub(super) fn arrived(&mut self, line: &Value) {
        let id = line.get("id").and_then(Value::as_str);
        let keys: Vec<(String, &'static str)> = (self.pushed.subscriptions.iter())
            .filter(|(_, _, held)| held.is_some() && held.as_deref() == id)
            .filter_map(|(method, params, _)| key_of(method, params))
            .filter(|(_, frame)| line.get(*frame).is_some())
            .collect();
        let mut steps = Vec::new();
        for (key, frame) in keys {
            if let Some(model) = self.pushed.models.get_mut(&key) {
                patch(model, &line[frame]);
                steps.push(Step::Pushed(key, Box::new(model.clone())));
            }
        }
        self.tell_all(steps);
    }

    fn tell_all(&mut self, steps: Vec<Step>) {
        for step in steps {
            self.tell(|_| step);
        }
    }
}

pub(super) fn shown(key: String, model: Value) {
    SHOWN.with(|shown| {
        let mut shown = shown.borrow_mut();
        shown.models.insert(key, model);
        shown.at += 1;
        shown.moved = true;
    });
}

pub(super) fn take_moved() -> bool {
    SHOWN.with(|shown| std::mem::take(&mut shown.borrow_mut().moved))
}

pub fn subscribe(method: &'static str, params: Value) {
    READER.with(|cell| {
        if let Some(Source::Hub(hub)) = cell.borrow_mut().as_mut() {
            hub.subscribe(method, params);
        }
    });
}

pub fn pushed_at() -> u64 {
    SHOWN.with(|shown| shown.borrow().at)
}

pub fn model(key: &str) -> Option<Value> {
    SHOWN.with(|shown| shown.borrow().models.get(key).cloned())
}
