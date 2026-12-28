#[derive(Clone, Default)]
pub(super) struct Queue {
    pub(super) pending: Vec<(u32, usize)>,
    pub(super) batch: Vec<usize>,
}

impl Queue {
    pub(super) fn first(&self) -> Option<u32> {
        self.pending.last().map(|e| e.0)
    }

    pub(super) fn take_until(&mut self, end: u32) {
        self.batch.clear();
        while self.pending.last().is_some_and(|&(at, _)| at < end) {
            self.batch.extend(self.pending.pop().map(|(_, n)| n));
        }
    }

    pub(super) fn add(&mut self, entry: (u32, usize)) {
        let at = self.pending.partition_point(|e| *e > entry);
        if self.pending.get(at) != Some(&entry) {
            self.pending.insert(at, entry);
        }
    }
}
