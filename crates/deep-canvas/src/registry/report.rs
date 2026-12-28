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

impl Report {
    pub fn issues(self) -> Vec<(String, Raised)> {
        let raised = self.raised.into_iter();
        raised.map(|(id, raised, _)| (id, raised)).collect()
    }
}

pub type ReportRun = fn(&Value, &Value) -> Report;
