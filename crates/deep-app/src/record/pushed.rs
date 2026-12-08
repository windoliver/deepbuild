use std::cell::RefCell;
use std::collections::HashMap;

use serde_json::Value;

use crate::hub::HubClient;

#[derive(Default)]
struct Pushed {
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

pub(super) fn arrived(line: &Value) {
    PUSHED.with(|pushed| {
        let mut pushed = pushed.borrow_mut();
        let id = line.get("id").and_then(Value::as_str);
        let keys: Vec<(String, &'static str)> = pushed
            .subscriptions
            .iter()
            .filter(|(_, _, held)| held.is_some() && held.as_deref() == id)
            .filter_map(|(method, params, _)| key_of(method, params))
            .filter(|(_, frame)| line.get(*frame).is_some())
            .collect();
        for (key, frame) in keys {
            if let Some(model) = pushed.models.get_mut(&key) {
                patch(model, &line[frame]);
                pushed.at += 1;
                pushed.moved = true;
            }
        }
    });
}

fn seed_from(method: &str, params: &Value, reply: &Value) {
    if let Some((key, frame)) = key_of(method, params) {
        seed(key, reply.get(frame));
    }
}

fn held(method: &'static str, params: &Value, id: Option<String>) {
    PUSHED.with(|pushed| {
        let mut pushed = pushed.borrow_mut();
        pushed.subscriptions.retain(|(held, _, _)| *held != method);
        pushed.subscriptions.push((method, params.clone(), id));
    });
}

pub(super) fn subscribe_again(client: &mut HubClient) {
    let subscriptions = PUSHED.with(|pushed| pushed.borrow().subscriptions.clone());
    for (method, params, _) in subscriptions {
        let reply = client.call(method, params.clone()).ok();
        held(method, &params, reply.as_ref().map(|_| client.last_id()));
        if let Some(reply) = reply {
            seed_from(method, &params, &reply);
            PUSHED.with(|pushed| {
                let mut pushed = pushed.borrow_mut();
                pushed.at += 1;
                pushed.moved = true;
            });
        }
    }
}

fn call_with_id(method: &str, params: Value) -> Option<(Value, String)> {
    super::READER.with(|cell| match cell.borrow_mut().as_mut() {
        Some(super::Source::Hub(reader)) => {
            let client = reader.client.as_mut()?;
            let reply = client.call(method, params).ok()?;
            Some((reply, client.last_id()))
        }
        _ => None,
    })
}

pub(super) fn take_moved() -> bool {
    PUSHED.with(|pushed| std::mem::take(&mut pushed.borrow_mut().moved))
}

pub fn subscribe(method: &'static str, params: Value) {
    let live = PUSHED.with(|pushed| {
        (pushed.borrow().subscriptions.iter())
            .any(|(held, given, id)| *held == method && *given == params && id.is_some())
    });
    if live {
        return;
    }
    let reply = call_with_id(method, params.clone());
    held(method, &params, reply.as_ref().map(|(_, id)| id.clone()));
    if let Some((reply, _)) = reply {
        seed_from(method, &params, &reply);
    }
}

pub fn seed(key: String, model: Option<&Value>) {
    if let Some(model) = model.filter(|model| !model.is_null()) {
        PUSHED.with(|pushed| pushed.borrow_mut().models.insert(key, model.clone()));
    }
}

pub fn pushed_at() -> u64 {
    PUSHED.with(|pushed| pushed.borrow().at)
}

pub fn model(key: &str) -> Option<Value> {
    PUSHED.with(|pushed| pushed.borrow().models.get(key).cloned())
}
