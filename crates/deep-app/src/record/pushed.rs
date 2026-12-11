use std::cell::RefCell;
use std::collections::HashMap;
use std::io;
use std::time::{Duration, Instant};

use serde_json::Value;

use crate::hub::{HubClient, HubError};

#[derive(Default)]
struct Pushed {
    client: Option<HubClient>,
    subscriptions: Vec<(&'static str, Value, Option<String>)>,
    models: HashMap<String, Value>,
    at: u64,
    moved: bool,
    retry_at: Option<Instant>,
    refusals: u32,
    unanswered: HashMap<String, Vec<Value>>,
}

thread_local! {
    static PUSHED: RefCell<Pushed> = RefCell::new(Pushed::default());
}

const RETRY: Duration = Duration::from_secs(1);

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
            self.client = HubClient::app_soon().ok();
        }
        self.client.as_mut()
    }

    fn call(&mut self, method: &'static str, params: Value) {
        let answer = (self.connected())
            .map(|client| (client.call(method, params.clone()), client.last_id()));
        let replaced: Vec<String> = (self.subscriptions.iter())
            .filter(|(held, _, _)| *held == method)
            .filter_map(|(_, _, id)| id.clone())
            .collect();
        let stale: Vec<String> = (self.subscriptions.iter())
            .filter(|(held, given, _)| *held == method && *given != params)
            .filter_map(|(held, given, _)| key_of(held, given).map(|(key, _)| key))
            .collect();
        for key in stale {
            self.models.remove(&key);
        }
        self.subscriptions.retain(|(held, _, _)| *held != method);
        for id in replaced {
            self.unanswered.remove(&id);
        }
        let (id, reply) = match answer {
            Some((Ok(reply), id)) => (Some(id), Some(reply)),
            Some((Err(HubError::Io(e)), id)) if e.kind() == io::ErrorKind::TimedOut => {
                self.unanswered.insert(id.clone(), Vec::new());
                (Some(id), None)
            }
            _ => (None, None),
        };
        if id.is_none() {
            self.refused();
        }
        self.subscriptions.push((method, params.clone(), id));
        if let Some(reply) = reply {
            self.seed(method, &params, &reply);
        }
    }

    fn refused(&mut self) {
        self.retry_at = Some(Instant::now() + RETRY * (1 << self.refusals.min(5)));
        self.refusals += 1;
    }

    fn seed(&mut self, method: &'static str, params: &Value, reply: &Value) {
        self.refusals = 0;
        let Some((key, frame)) = key_of(method, params) else {
            return;
        };
        if let Some(model) = reply.get(frame).filter(|model| !model.is_null()) {
            self.models.insert(key, model.clone());
            self.at += 1;
            self.moved = true;
        }
    }

    fn arrived(&mut self, line: &Value) {
        let id = line.get("id").and_then(Value::as_str);
        let early = id.and_then(|id| self.unanswered.remove(id));
        if line.get("error").is_some() {
            let mut cut = false;
            for (_, _, held) in &mut self.subscriptions {
                if held.is_some() && held.as_deref() == id {
                    *held = None;
                    cut = true;
                }
            }
            if cut {
                self.refused();
            }
            return;
        }
        if let Some(reply) = line.get("result") {
            let answered: Vec<(&'static str, Value)> = (self.subscriptions.iter())
                .filter(|(_, _, held)| held.is_some() && held.as_deref() == id)
                .map(|(method, params, _)| (*method, params.clone()))
                .collect();
            for (method, params) in answered {
                self.seed(method, &params, reply);
            }
            for push in early.into_iter().flatten() {
                self.arrived(&push);
            }
            return;
        }
        if let (Some(id), Some(mut held)) = (id, early) {
            held.push(line.clone());
            self.unanswered.insert(id.to_owned(), held);
            return;
        }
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
        let due = pushed.client.is_none() || pushed.retry_at.is_none_or(|at| Instant::now() >= at);
        if up && lost && due {
            pushed.retry_at = None;
            let subscriptions = std::mem::take(&mut pushed.subscriptions);
            for (method, params, id) in subscriptions {
                match id {
                    Some(id) => pushed.subscriptions.push((method, params, Some(id))),
                    None => pushed.call(method, params),
                }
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
                    pushed.unanswered.clear();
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

#[cfg(test)]
mod tests {
    use std::io::{BufRead, BufReader, Write};
    use std::os::unix::net::UnixListener;
    use std::path::{Path, PathBuf};
    use std::sync::Mutex;
    use std::time::{Duration, Instant};

    use serde_json::{json, Value};

    use super::{model, poll, PUSHED};
    use crate::hub::HubClient;

    fn stand_in(name: &str, answer: fn(usize, &str) -> Vec<Value>) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("dh5014{name}-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let socket = dir.join("hub.sock");
        let _ = std::fs::remove_file(&socket);
        let listener = UnixListener::bind(&socket).unwrap();
        std::thread::spawn(move || {
            let (stream, _) = listener.accept().unwrap();
            let mut writer = stream.try_clone().unwrap();
            writeln!(writer, "{}", json!({ "v": 1, "hello": "deep-hub" })).unwrap();
            for (n, line) in BufReader::new(stream).lines().enumerate() {
                let said: Value = serde_json::from_str(&line.unwrap()).unwrap();
                for mut out in answer(n, said["id"].as_str().unwrap_or_default()) {
                    out["v"] = json!(1);
                    writeln!(writer, "{out}").unwrap();
                }
            }
        });
        socket
    }

    fn agents_after_subscribing(socket: &Path) -> Option<Value> {
        let client = HubClient::connect_within(socket, Duration::from_secs(1))
            .expect("the stand-in hub's hello");
        PUSHED.with(|pushed| {
            let mut pushed = pushed.borrow_mut();
            pushed.client = Some(client);
            pushed.call("agents.subscribe", json!({}));
        });
        let until = Instant::now() + Duration::from_secs(5);
        while Instant::now() < until && model("agents") != Some(json!({ "x": 3 })) {
            poll(true);
            std::thread::sleep(Duration::from_millis(20));
        }
        model("agents")
    }

    #[test]
    fn a_push_that_comes_before_its_subscribe_reply_is_applied_after_the_model_it_changes() {
        let socket = stand_in("early", |_, id| {
            vec![
                json!({ "id": id, "agents": { "x": 3 } }),
                json!({ "id": id, "result": { "subscribed": true, "agents": { "x": 1 } } }),
            ]
        });
        assert_eq!(agents_after_subscribing(&socket), Some(json!({ "x": 3 })));
    }

    #[test]
    fn a_subscription_the_hub_cuts_off_is_subscribed_again_on_the_same_connection() {
        let socket = stand_in("cut", |n, id| match n {
            0 => vec![
                json!({ "id": id, "result": { "subscribed": true, "agents": { "x": 1 } } }),
                json!({ "id": id, "error": { "code": "fell_behind" } }),
            ],
            _ => vec![json!({ "id": id, "result": { "subscribed": true, "agents": { "x": 3 } } })],
        });
        assert_eq!(agents_after_subscribing(&socket), Some(json!({ "x": 3 })));
    }

    #[test]
    fn a_subscribe_the_hub_refused_is_asked_again_on_the_same_connection() {
        let socket = stand_in("refused", |n, id| match n {
            0 => vec![json!({ "id": id, "error": { "code": "busy" } })],
            _ => vec![json!({ "id": id, "result": { "subscribed": true, "agents": { "x": 3 } } })],
        });
        assert_eq!(agents_after_subscribing(&socket), Some(json!({ "x": 3 })));
    }

    #[test]
    fn a_subscribe_reply_that_comes_after_the_wait_still_seeds_the_model() {
        let socket = stand_in("late", |n, id| match n {
            0 => {
                std::thread::sleep(Duration::from_millis(1500));
                vec![json!({ "id": id, "result": { "subscribed": true, "agents": { "x": 3 } } })]
            }
            _ => vec![],
        });
        assert_eq!(agents_after_subscribing(&socket), Some(json!({ "x": 3 })));
    }

    #[test]
    fn a_subscribe_the_hub_keeps_refusing_is_asked_less_and_less_often() {
        static ASKED: Mutex<Vec<Instant>> = Mutex::new(Vec::new());
        let socket = stand_in("refusing", |_, id| {
            ASKED.lock().unwrap().push(Instant::now());
            vec![json!({ "id": id, "error": { "code": "not_found" } })]
        });
        assert_eq!(agents_after_subscribing(&socket), None);
        let asked = ASKED.lock().unwrap().clone();
        assert!(asked.len() >= 3, "asked {} times", asked.len());
        let (first, second) = (asked[1] - asked[0], asked[2] - asked[1]);
        assert!(
            second >= first + Duration::from_millis(500),
            "gaps {first:?} then {second:?}"
        );
    }

    #[test]
    fn a_push_that_comes_before_a_late_subscribe_reply_is_applied_after_the_model_it_changes() {
        let socket = stand_in("late-early", |n, id| match n {
            0 => {
                std::thread::sleep(Duration::from_millis(1500));
                vec![
                    json!({ "id": id, "agents": { "x": 3 } }),
                    json!({ "id": id, "result": { "subscribed": true, "agents": { "x": 1 } } }),
                ]
            }
            _ => vec![],
        });
        assert_eq!(agents_after_subscribing(&socket), Some(json!({ "x": 3 })));
    }

    #[test]
    fn a_push_held_for_a_late_terminal_reply_survives_another_subscribe_asked_again() {
        let socket = stand_in("retried", |n, id| match n {
            0 => vec![json!({ "id": id, "error": { "code": "busy" } })],
            1 => {
                std::thread::sleep(Duration::from_millis(1500));
                vec![
                    json!({ "id": id, "cells": { "revision": 2 } }),
                    json!({ "id": id, "result": { "subscribed": true, "cells": { "revision": 1 } } }),
                ]
            }
            _ => vec![json!({ "id": id, "result": { "subscribed": true, "agents": { "x": 1 } } })],
        });
        let client = HubClient::connect_within(&socket, Duration::from_secs(1))
            .expect("the stand-in hub's hello");
        PUSHED.with(|pushed| {
            let mut pushed = pushed.borrow_mut();
            pushed.client = Some(client);
            pushed.call("agents.subscribe", json!({}));
            pushed.call("terminal.subscribe", json!({ "session": "s" }));
        });
        let until = Instant::now() + Duration::from_secs(5);
        while Instant::now() < until && model("terminal:s") != Some(json!({ "revision": 2 })) {
            poll(true);
            std::thread::sleep(Duration::from_millis(20));
        }
        assert_eq!(model("terminal:s"), Some(json!({ "revision": 2 })));
    }

    #[test]
    fn a_terminal_subscribed_in_another_appearance_drops_its_old_grid_even_when_refused() {
        let socket = stand_in("appearance", |n, id| match n {
            0 => vec![
                json!({ "id": id, "result": { "subscribed": true, "cells": { "revision": 5, "bg": "dark" } } }),
            ],
            _ => vec![json!({ "id": id, "error": { "code": "busy" } })],
        });
        let client = HubClient::connect_within(&socket, Duration::from_secs(1))
            .expect("the stand-in hub's hello");
        PUSHED.with(|pushed| {
            let mut pushed = pushed.borrow_mut();
            pushed.client = Some(client);
            pushed.call(
                "terminal.subscribe",
                json!({ "session": "a", "appearance": "dark" }),
            );
        });
        assert_eq!(
            model("terminal:a"),
            Some(json!({ "revision": 5, "bg": "dark" }))
        );
        PUSHED.with(|pushed| {
            pushed.borrow_mut().call(
                "terminal.subscribe",
                json!({ "session": "a", "appearance": "light" }),
            );
        });
        assert_eq!(model("terminal:a"), None);
    }
}
