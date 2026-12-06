use serde_json::Value;

use super::Raised;

#[derive(Debug, Default)]
pub struct Report {
    pub raised: Vec<(String, Raised, Value)>,
    pub results: Vec<Value>,
    pub blocked: Vec<Value>,
    pub refused: Vec<Value>,
    pub inconclusive: Vec<Value>,
}

pub type ReportRun = fn(&Value, &Value) -> Report;
