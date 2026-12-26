use std::sync::Arc;

#[derive(Clone, Debug, Default, PartialEq)]
pub struct OpArray {
    pub words: Arc<Vec<u32>>,
    pub ranges: Vec<[u32; 2]>,
    pub since: Option<Arc<Vec<u32>>>,
}
