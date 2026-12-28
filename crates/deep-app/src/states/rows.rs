use std::collections::{BTreeSet, HashMap, HashSet, VecDeque};
use std::sync::atomic::{AtomicU64, Ordering};

use serde_json::Value;

const MOVES_KEPT: usize = 4096;

#[derive(Clone, Debug)]
pub(crate) struct ListRows {
    rows: HashMap<String, (String, Value)>,
    ordered: BTreeSet<(String, String)>,
    moves: VecDeque<(u64, String)>,
    moved: u64,
    made: u64,
}

impl Default for ListRows {
    fn default() -> ListRows {
        static NEXT: AtomicU64 = AtomicU64::new(1);
        ListRows {
            rows: HashMap::new(),
            ordered: BTreeSet::new(),
            moves: VecDeque::new(),
            moved: 0,
            made: NEXT.fetch_add(1, Ordering::Relaxed),
        }
    }
}

impl ListRows {
    pub(crate) fn set(&mut self, id: &str, order: String, row: Value) {
        if let Some((was, _)) = self.rows.get(id) {
            self.ordered.remove(&(was.clone(), id.to_owned()));
        }
        self.ordered.insert((order.clone(), id.to_owned()));
        self.rows.insert(id.to_owned(), (order, row));
        self.touch(id);
    }

    pub(crate) fn remove(&mut self, id: &str) {
        if let Some((order, _)) = self.rows.remove(id) {
            self.ordered.remove(&(order, id.to_owned()));
            self.touch(id);
        }
    }

    pub(crate) fn touch(&mut self, id: &str) {
        self.moved += 1;
        if self.moves.len() == MOVES_KEPT {
            self.moves.pop_front();
        }
        self.moves.push_back((self.moved, id.to_owned()));
    }

    pub(crate) fn get(&self, id: &str) -> Option<&(String, Value)> {
        self.rows.get(id)
    }

    pub(crate) fn values(&self) -> impl Iterator<Item = &(String, Value)> {
        self.rows.values()
    }

    pub(crate) fn ids(&self) -> impl Iterator<Item = &str> {
        self.ordered.iter().map(|(_, id)| id.as_str())
    }

    pub(crate) fn moved(&self) -> (u64, u64) {
        (self.made, self.moved)
    }

    pub(crate) fn moved_since(&self, (made, since): (u64, u64)) -> Option<HashSet<&str>> {
        let kept_from = self.moves.front().map_or(self.moved + 1, |(at, _)| *at);
        if made != self.made || since > self.moved || (since + 1 < kept_from && since < self.moved)
        {
            return None;
        }
        let from = self.moves.partition_point(|(at, _)| *at <= since);
        Some(
            self.moves
                .range(from..)
                .map(|(_, id)| id.as_str())
                .collect(),
        )
    }
}
