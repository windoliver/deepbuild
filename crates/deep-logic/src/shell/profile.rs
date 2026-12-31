use std::path::PathBuf;

use serde_json::{json, Map, Value};

use super::rules::State;
use super::run::Plants;
use super::Shell;

const KEPT: [&str; 14] = [
    "unlocked",
    "done",
    "text_size",
    "reduced_motion",
    "volume",
    "bindings",
    "toggle",
    "custom",
    "daily_day",
    "daily_streak",
    "daily_best",
    "daily_days",
    "daily_scores",
    "daily_won",
];

pub struct Keeper {
    pub dir: Option<PathBuf>,
    plants: Plants,
    last: Option<Value>,
    pub written: Vec<Value>,
}

fn kind(v: &Value) -> &'static str {
    match v {
        Value::Bool(_) => "bool",
        Value::Number(n) if n.is_f64() => "f64",
        _ => "i32",
    }
}

impl Keeper {
    pub fn new(call: &Value, plants: Plants) -> Keeper {
        Keeper {
            dir: call
                .get("saves_dir")
                .and_then(Value::as_str)
                .map(PathBuf::from),
            plants,
            last: None,
            written: Vec::new(),
        }
    }

    fn kept(&self) -> impl Iterator<Item = &'static str> + '_ {
        KEPT.iter().copied().filter(move |n| {
            !(self.plants.done_in_save && *n == "done"
                || self.plants.daily_outside_profile && n.starts_with("daily_"))
        })
    }

    fn arrays(&self, shell: &Shell, state: &State) -> (Value, Value) {
        let all: Map<String, Value> = state
            .arrays()
            .into_iter()
            .map(|(n, v)| (n.to_string(), v))
            .collect();
        let mut arrays = Map::new();
        let mut shape = Map::new();
        for n in self.kept() {
            let Some(v) = all.get(n).cloned() else {
                continue;
            };
            let list = v.as_array().cloned().unwrap_or_default();
            let ty = match n {
                "volume" | "custom" | "daily_scores" => "f64",
                "unlocked" | "done" | "reduced_motion" | "toggle" | "daily_won" => "bool",
                _ => list.first().map_or("i32", kind),
            };
            let count = match n {
                "unlocked" | "done" => shell.levels.len(),
                _ => list.len(),
            };
            shape.insert(n.into(), json!({"type": ty, "count": count}));
            arrays.insert(n.into(), v);
        }
        (Value::Object(arrays), Value::Object(shape))
    }

    pub fn open(&mut self, shell: &Shell, state: &mut State, fresh: bool) -> Value {
        let (_, shape) = self.arrays(shell, state);
        let Some(dir) = self.dir.clone() else {
            return json!({"record": null, "damaged": [], "notices": []});
        };
        if fresh {
            self.last = Some(self.arrays(shell, state).0);
            return json!({"record": null, "damaged": [], "notices": [], "fresh": true});
        }
        let (found, damaged) = crate::profile::newest(&dir);
        let mut notices = Vec::new();
        let mut record = Value::Null;
        if let Some((hash, r)) = found {
            if r["shape"] == shape {
                apply(state, &r["arrays"]);
                record = json!(hash);
            } else {
                notices.push(json!({"code": "profile_refused", "record": hash,
                    "what": "its shape differs from this shell's; the shell starts from its defaults and the record stays"}));
            }
        }
        self.last = Some(self.arrays(shell, state).0);
        json!({"record": record, "damaged": damaged, "notices": notices})
    }

    pub fn start_from(&mut self, shell: &Shell, state: &mut State, record: Option<&Value>) {
        if let Some(r) = record {
            apply(state, &r["arrays"]);
        }
        self.last = Some(self.arrays(shell, state).0);
    }

    pub fn differs(&self, shell: &Shell, state: &State, record: &Value) -> Option<&'static str> {
        let (_, shape) = self.arrays(shell, state);
        self.kept().find(|n| record["shape"][n] != shape[n])
    }

    pub fn keep(&mut self, shell: &Shell, state: &State, step: i64) {
        if self.dir.is_none() && self.last.is_none() {
            return;
        }
        let (arrays, shape) = self.arrays(shell, state);
        if self.last.as_ref() == Some(&arrays) {
            return;
        }
        self.last = Some(arrays.clone());
        let record = json!({"shape": shape, "arrays": arrays, "step": step});
        let Some(dir) = self.dir.clone() else {
            self.written.push(json!({"step": step, "record": record}));
            return;
        };
        let out = match std::fs::create_dir_all(&dir)
            .map_err(|e| e.to_string())
            .and_then(|()| crate::profile::write(&dir, &record))
        {
            Ok((hash, file)) => json!({"step": step, "hash": hash, "file": file}),
            Err(e) => json!({"ok": false, "code": "profile_failed", "step": step, "what": e}),
        };
        self.written.push(out);
    }
}

fn fill<T>(to: &mut Vec<T>, from: &Value, read: impl Fn(&Value) -> T) {
    if let Some(a) = from.as_array().filter(|a| a.len() == to.len()) {
        *to = a.iter().map(read).collect();
    }
}

fn apply(state: &mut State, arrays: &Value) {
    let on = |v: &Value| v.as_bool() == Some(true);
    fill(&mut state.unlocked, &arrays["unlocked"], on);
    fill(&mut state.done, &arrays["done"], on);
    fill(&mut state.toggle, &arrays["toggle"], on);
    let number = |v: &Value| v.as_f64().unwrap_or(0.0);
    fill(&mut state.volume, &arrays["volume"], number);
    fill(&mut state.custom, &arrays["custom"], number);
    let place = |v: &Value| v.as_i64().unwrap_or(-1) as i32;
    fill(&mut state.bindings, &arrays["bindings"], place);
    if let Some(daily) = &mut state.daily {
        fill(&mut daily.days, &arrays["daily_days"], place);
        fill(&mut daily.scores, &arrays["daily_scores"], number);
        fill(&mut daily.won, &arrays["daily_won"], on);
        daily.day = place(&arrays["daily_day"][0]);
        let count = |name: &str| arrays[name][0].as_i64().unwrap_or(0) as i32;
        daily.streak = count("daily_streak");
        daily.best = count("daily_best");
    }
    if let Some(t) = arrays["text_size"][0].as_i64() {
        state.text_size = t as i32;
    }
    if let Some(b) = arrays["reduced_motion"][0].as_bool() {
        state.reduced_motion = b;
    }
}
