use std::collections::BTreeMap;

use deep_canvas_physics::backend::Input;
use deep_canvas_physics::track::{self, Entry};
use serde_json::Value;

#[derive(Clone, Debug, Default)]
pub(super) struct Track {
    pub(super) entries: Vec<Entry>,
    pub(super) by_step: BTreeMap<u64, Vec<Input>>,
}

pub(super) static NO_TRACK: Track = Track {
    entries: Vec::new(),
    by_step: BTreeMap::new(),
};

impl Track {
    pub(super) fn of(entries: Vec<Entry>) -> Track {
        let mut by_step: BTreeMap<u64, Vec<Input>> = BTreeMap::new();
        for (step, list) in track::by_step(&entries) {
            let inputs = list.into_iter().map(|e| Input {
                kind: e.kind,
                target: e.target,
                data: Value::Object(e.data),
            });
            by_step.insert(step, inputs.collect());
        }
        let mut entries = entries;
        track::order(&mut entries);
        Track { entries, by_step }
    }

    pub(super) fn json(&self) -> Value {
        Value::Array(self.entries.iter().map(Entry::json).collect())
    }
}
