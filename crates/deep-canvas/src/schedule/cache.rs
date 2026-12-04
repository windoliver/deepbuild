use std::collections::hash_map::{DefaultHasher, Entry as Slot};
use std::collections::HashMap;
use std::hash::BuildHasherDefault;

use super::{Key, OpError, Val};

pub(super) const SHARDS: usize = 16;

pub(super) const SPARE: usize = 64;

pub(super) type Entry = (Vec<Val>, Option<OpError>, u32);

pub(super) type Shard = HashMap<Key, Entry, BuildHasherDefault<DefaultHasher>>;

#[derive(Default)]
pub(super) struct Cache(pub(super) [Shard; SHARDS]);

impl Cache {
    pub(super) fn shard(key: Key) -> usize {
        usize::from(key.0[0]) % SHARDS
    }

    pub(super) fn len(&self) -> usize {
        self.0.iter().map(Shard::len).sum()
    }

    pub(super) fn get(&self, key: &Key) -> Option<&Entry> {
        self.0[Cache::shard(*key)].get(key)
    }

    pub(super) fn insert(&mut self, key: Key, entry: Entry) {
        self.0[Cache::shard(key)].insert(key, entry);
    }

    pub(super) fn hold(&mut self, key: Key) -> bool {
        Cache::hold_in(&mut self.0[Cache::shard(key)], key)
    }

    #[cfg(test)]
    pub(super) fn release(&mut self, key: Key) {
        Cache::release_in(&mut self.0[Cache::shard(key)], key);
    }

    pub(super) fn release_into(&mut self, key: Key, spare: &mut Vec<Vec<Val>>) {
        let freed = Cache::release_in(&mut self.0[Cache::shard(key)], key);
        if let Some(mut out) = freed.filter(|_| spare.len() < SPARE) {
            out.clear();
            spare.push(out);
        }
    }

    pub(super) fn hold_in(map: &mut Shard, key: Key) -> bool {
        match map.get_mut(&key) {
            Some(e) => {
                e.2 += 1;
                true
            }
            None => false,
        }
    }

    pub(super) fn release_in(map: &mut Shard, key: Key) -> Option<Vec<Val>> {
        if let Slot::Occupied(mut e) = map.entry(key) {
            e.get_mut().2 = e.get().2.saturating_sub(1);
            if e.get().2 == 0 {
                return Some(e.remove().0);
            }
        }
        None
    }
}

pub(super) enum CacheOp {
    Insert(Key, Vec<Val>, Option<OpError>),
    Hold(usize, Key),
    Release(Key),
}

impl CacheOp {
    pub(super) fn key(&self) -> Key {
        match self {
            CacheOp::Insert(k, ..) | CacheOp::Hold(_, k) | CacheOp::Release(k) => *k,
        }
    }
}
