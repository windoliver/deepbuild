use super::{Key, OpError, Val};

pub(super) const SHARDS: usize = 16;

pub(super) const SPARE: usize = 64;

pub(super) type Entry = (Vec<Val>, Option<OpError>, u32);

#[derive(Default)]
pub(super) struct Shard {
    slots: Vec<Option<(Key, Entry)>>,
    len: usize,
}

impl Shard {
    fn home(&self, key: &Key) -> usize {
        let [a, b, c, d] = [key.0[4], key.0[5], key.0[6], key.0[7]];
        u32::from_le_bytes([a, b, c, d]) as usize & (self.slots.len() - 1)
    }

    fn find(&self, key: &Key) -> Option<usize> {
        if self.slots.is_empty() {
            return None;
        }
        let mask = self.slots.len() - 1;
        let mut at = self.home(key);
        loop {
            match &self.slots[at] {
                None => return None,
                Some((k, _)) if k == key => return Some(at),
                Some(_) => at = (at + 1) & mask,
            }
        }
    }

    pub(super) fn len(&self) -> usize {
        self.len
    }

    pub(super) fn get(&self, key: &Key) -> Option<&Entry> {
        let at = self.find(key)?;
        self.slots[at].as_ref().map(|(_, e)| e)
    }

    pub(super) fn get_mut(&mut self, key: &Key) -> Option<&mut Entry> {
        let at = self.find(key)?;
        self.slots[at].as_mut().map(|(_, e)| e)
    }

    pub(super) fn insert(&mut self, key: Key, entry: Entry) {
        if let Some(held) = self.get_mut(&key) {
            *held = entry;
            return;
        }
        if (self.len + 1) * 4 > self.slots.len() * 3 {
            self.grow();
        }
        let mask = self.slots.len() - 1;
        let mut at = self.home(&key);
        while self.slots[at].is_some() {
            at = (at + 1) & mask;
        }
        self.slots[at] = Some((key, entry));
        self.len += 1;
    }

    fn grow(&mut self) {
        let size = (self.slots.len() * 2).max(16);
        let old = std::mem::replace(&mut self.slots, (0..size).map(|_| None).collect());
        self.len = 0;
        for (key, entry) in old.into_iter().flatten() {
            self.insert(key, entry);
        }
    }

    pub(super) fn remove(&mut self, key: &Key) -> Option<Entry> {
        let mut hole = self.find(key)?;
        let (_, entry) = self.slots[hole].take()?;
        self.len -= 1;
        let mask = self.slots.len() - 1;
        let mut next = (hole + 1) & mask;
        while let Some((k, _)) = &self.slots[next] {
            let home = self.home(k);
            if (next.wrapping_sub(home) & mask) >= (next.wrapping_sub(hole) & mask) {
                self.slots[hole] = self.slots[next].take();
                hole = next;
            }
            next = (next + 1) & mask;
        }
        Some(entry)
    }

    pub(super) fn iter(&self) -> impl Iterator<Item = (&Key, &Entry)> {
        self.slots.iter().flatten().map(|(k, e)| (k, e))
    }

    pub(super) fn into_entries(self) -> impl Iterator<Item = (Key, Entry)> {
        self.slots.into_iter().flatten()
    }
}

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
        let held = map.get_mut(&key)?;
        held.2 = held.2.saturating_sub(1);
        match held.2 {
            0 => map.remove(&key).map(|e| e.0),
            _ => None,
        }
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
