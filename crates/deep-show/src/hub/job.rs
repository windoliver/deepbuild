use serde_json::Value;

pub struct Job {
    pub kind: &'static str,
    pub replicas: usize,
    pub document: Value,
}
