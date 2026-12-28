use std::ops::Range;
use std::sync::Mutex;

use super::View;
use crate::schedule::OpError;

pub const SUMS_IN_FINISH_ORDER: &str = "fixed_blocks_sum_in_finish_order";

pub struct FixedBlocks<T> {
    pub rows: Vec<T>,
    joined: Vec<(usize, usize)>,
}

impl<T> FixedBlocks<T> {
    pub fn sum(&self, of: impl Fn(&T) -> f64) -> f64 {
        self.joined
            .iter()
            .flat_map(|(first, count)| &self.rows[*first..first + count])
            .map(of)
            .sum()
    }
}

impl View<'_> {
    pub fn fixed_blocks<T: Send>(
        &self,
        elements: usize,
        block: impl Fn(Range<usize>) -> Vec<T> + Sync,
    ) -> Result<FixedBlocks<T>, OpError> {
        let ranges = self
            .sop
            .op
            .block_ranges(elements)
            .ok_or_else(|| OpError::new("blocks_undeclared", self.path()))?;
        self.split.set(Some(elements));
        let run = |b: usize| block(ranges[b].0..ranges[b].0 + ranges[b].1);
        let threads = self.session.threads();
        let mut done: Vec<(usize, Vec<T>)> =
            match self.pool.filter(|_| threads > 1 && ranges.len() > 1) {
                None => (0..ranges.len()).map(|b| (b, run(b))).collect(),
                Some(pool) => {
                    let done = Mutex::new(Vec::with_capacity(ranges.len()));
                    pool.run(threads, ranges.len(), &|b, _| {
                        let rows = run(b);
                        if let Ok(mut done) = done.lock() {
                            done.push((b, rows));
                        }
                    });
                    done.into_inner().unwrap_or_default()
                }
            };
        done.sort_by_key(|(b, _)| *b);
        if done.len() != ranges.len() || done.iter().any(|(b, rows)| rows.len() != ranges[*b].1) {
            return Err(OpError::new("blocks_rows", self.path()));
        }
        let mut joined = ranges;
        if self.planted() == Some(SUMS_IN_FINISH_ORDER) && threads > 1 {
            joined.reverse();
        }
        Ok(FixedBlocks {
            rows: done.into_iter().flat_map(|(_, rows)| rows).collect(),
            joined,
        })
    }
}
