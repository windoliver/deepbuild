use std::cell::RefCell;
use std::collections::HashMap;

use serde_json::Value;

use crate::hub::HubClient;

#[derive(Default)]
struct Pushed {
    subscriptions: Vec<(&'static str, Value)>,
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
        let keys: Vec<(String, &'static str)> = pushed
            .subscriptions
            .iter()
            .filter_map(|(method, params)| key_of(method, params))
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

pub(super) fn subscribe_again(client: &mut HubClient) {
    for (method, params) in PUSHED.with(|pushed| pushed.borrow().subscriptions.clone()) {
        if let Ok(reply) = client.call(method, params.clone()) {
            seed_from(method, &params, &reply);
        }
    }
}

pub(super) fn take_moved() -> bool {
    PUSHED.with(|pushed| std::mem::take(&mut pushed.borrow_mut().moved))
}

pub fn subscribe(method: &'static str, params: Value) {
    let new = PUSHED.with(|pushed| {
        let subscriptions = &mut pushed.borrow_mut().subscriptions;
        let new = !subscriptions.contains(&(method, params.clone()));
        subscriptions.retain(|(held, _)| *held != method);
        subscriptions.push((method, params.clone()));
        new
    });
    if let Some(reply) = new.then(|| super::call(method, params.clone())).flatten() {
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
