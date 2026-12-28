use super::{Node, Run, Val};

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

impl Node {
    pub(super) fn ran_on(&mut self, thread: usize, split: Option<(i64, i64)>) {
        self.thread = thread;
        self.split = split.map(|(elements, _)| elements as usize);
    }
}
