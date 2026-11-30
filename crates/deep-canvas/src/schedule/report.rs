use super::{Run, Val};

#[derive(Clone, Debug)]
pub struct NodeReport {
    pub operator: String,
    pub module: String,
    pub phase: String,
    pub item: Option<String>,
    pub key: String,
    pub result: String,
    pub run: Run,
    pub thread: Option<usize>,
    pub values: Vec<Val>,
    pub blocks: Option<Vec<(usize, usize)>>,
}
