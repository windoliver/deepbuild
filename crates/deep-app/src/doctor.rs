use std::path::Path;

use serde_json::Value;

use crate::copy;
use crate::question::Row;

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Doctor {
    pub item: String,
    pub recipe: Option<String>,
    pub changes: Option<String>,
    pub failed: bool,
    pub bundle: Option<String>,
}

impl Doctor {
    pub fn of(events: &[Value], handle: &str, data: &Value) -> Option<Doctor> {
        let item = data["proves"].as_str()?.strip_prefix("doctor ")?.to_owned();
        let failed = events
            .iter()
            .rev()
            .find(|e| e["kind"] == "doctor.fixed" && e["data"]["ask"] == handle)
            .is_some_and(|e| e["data"]["result"] == "still_failing");
        let text = |v: &Value| v.as_str().map(str::to_owned);
        Some(Doctor {
            item,
            recipe: text(&data["fix"]["recipe"]),
            changes: text(&data["fix"]["changes"]),
            failed,
            bundle: text(&data["bundle"]),
        })
    }

    pub fn rows(&self) -> Vec<Row> {
        let mut rows = Vec::new();
        if self.failed {
            rows.push(Row::Text(copy::fill("question.fix_failed", &[&self.item])));
        }
        if let Some(changes) = &self.changes {
            rows.push(Row::Fix);
            rows.push(Row::Text(changes.clone()));
        }
        match &self.bundle {
            Some(bundle) => {
                let path = Path::new(bundle);
                let name = path
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_default();
                let folder = path
                    .parent()
                    .map(|p| p.to_string_lossy().into_owned())
                    .unwrap_or_default();
                rows.push(Row::Text(copy::fill("question.bundle", &[&name, &folder])));
            }
            None if self.changes.is_none() => {
                rows.push(Row::Text(copy::text("question.no_fix").to_owned()))
            }
            None => {}
        }
        rows
    }
}
