//! The core's results by content key (issue #379; canvas primitives: Content key). Equal keys
//! share one result, allocated once on the device; it lives while a current or pending revision
//! reads it, and its memory counts in full against every writer whose revisions read it. A
//! refused, superseded or failed revision leaves nothing behind.

use std::collections::{BTreeMap, HashMap};

/// The wrong caches, each reachable only through a binary's `--planted`.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Planted {
    /// A shared result counts against its first holder alone.
    pub charges_first_holder: bool,
    /// Results no revision reads are kept.
    pub keeps_unread: bool,
}

/// A revision that reads results: its writer and a number unique in the process.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Reader {
    pub revision: u64,
    pub writer: String,
}

type KeyId = u64;

pub struct Entry<R> {
    key: String,
    pub result: R,
    /// What the device reports for the result's allocations, or `None` where it can't say.
    pub bytes: Option<u64>,
    /// The revisions that read it, the first holder first.
    readers: Vec<Reader>,
}

/// A result no revision reads any more, out of the cache, with its bytes.
pub struct Retired<R> {
    pub key: String,
    pub result: R,
    pub bytes: Option<u64>,
}

pub struct Cache<R> {
    ids: BTreeMap<String, KeyId>,
    entries: HashMap<KeyId, Entry<R>>,
    by_revision: HashMap<u64, Vec<KeyId>>,
    next: KeyId,
    visited: usize,
    planted: Planted,
}

impl<R> Cache<R> {
    pub fn new(planted: Planted) -> Self {
        Cache {
            ids: BTreeMap::new(),
            entries: HashMap::new(),
            by_revision: HashMap::new(),
            next: 0,
            visited: 0,
            planted,
        }
    }

    pub fn visited(&self) -> usize {
        self.visited
    }

    /// `reader` reads the result at `key`, made by `make` (with its device size) when no revision
    /// holds it yet.
    pub fn read(
        &mut self,
        key: &str,
        reader: &Reader,
        make: impl FnOnce() -> Result<(R, Option<u64>), String>,
    ) -> Result<(), String> {
        if let Some(e) = self.ids.get(key).and_then(|id| self.entries.get_mut(id)) {
            if !e.readers.contains(reader) {
                e.readers.push(reader.clone());
                let id = self.ids[key];
                self.by_revision
                    .entry(reader.revision)
                    .or_default()
                    .push(id);
            }
            return Ok(());
        }
        let (result, bytes) = make()?;
        let id = self.next;
        self.next += 1;
        self.by_revision
            .entry(reader.revision)
            .or_default()
            .push(id);
        self.ids.insert(key.to_string(), id);
        self.entries.insert(
            id,
            Entry {
                key: key.to_string(),
                result,
                bytes,
                readers: vec![reader.clone()],
            },
        );
        Ok(())
    }

    /// The revision no longer reads anything: each result no revision reads any more is freed.
    pub fn release(&mut self, revision: u64) {
        drop(self.retire(revision));
    }

    /// The revision no longer reads anything: each result no revision reads any more leaves the
    /// cache at once and is handed back with its bytes and the writers whose revisions read it,
    /// for its memory to go back once no submitted frame binds it (#420).
    pub fn retire(&mut self, revision: u64) -> Vec<Retired<R>> {
        let mut out = Vec::new();
        let mut ids = self.by_revision.remove(&revision).unwrap_or_default();
        ids.sort_unstable();
        ids.dedup();
        self.visited += ids.len();
        for id in ids {
            let Some(e) = self.entries.get_mut(&id) else {
                continue;
            };
            e.readers.retain(|r| r.revision != revision);
            if !e.readers.is_empty() || self.planted.keeps_unread {
                continue;
            }
            if let Some(e) = self.entries.remove(&id) {
                self.ids.remove(&e.key);
                out.push(Retired {
                    key: e.key,
                    result: e.result,
                    bytes: e.bytes,
                });
            }
        }
        out.sort_unstable_by(|a, b| a.key.cmp(&b.key));
        out
    }

    /// The writers whose revisions read the result at `key`.
    pub fn writers(&self, key: &str) -> Vec<String> {
        self.entry(key)
            .map(|e| e.readers.iter().map(|r| r.writer.clone()).collect())
            .unwrap_or_default()
    }

    pub fn get(&self, key: &str) -> Option<&R> {
        self.entry(key).map(|e| &e.result)
    }

    fn entry(&self, key: &str) -> Option<&Entry<R>> {
        self.ids.get(key).and_then(|id| self.entries.get(id))
    }

    /// The results counted against `writer`, by key with their bytes: every one a revision of its
    /// reads, each in full.
    pub fn charged<'a>(
        &'a self,
        writer: &'a str,
    ) -> impl Iterator<Item = (&'a str, Option<u64>)> + 'a {
        let first = self.planted.charges_first_holder;
        self.ids.iter().filter_map(move |(k, id)| {
            let e = &self.entries[id];
            let holds = if first {
                e.readers.first().is_some_and(|r| r.writer == writer)
            } else {
                e.readers.iter().any(|r| r.writer == writer)
            };
            holds.then_some((k.as_str(), e.bytes))
        })
    }

    /// How many results the cache holds and their bytes (`None` when one can't be sized).
    pub fn totals(&self) -> (usize, Option<u64>) {
        let bytes = self
            .entries
            .values()
            .try_fold(0u64, |s, e| Some(s + e.bytes?));
        (self.entries.len(), bytes)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn reader(revision: u64, writer: &str) -> Reader {
        Reader {
            revision,
            writer: writer.into(),
        }
    }

    #[test]
    fn equal_keys_share_one_result_counted_in_full_against_each_writer() {
        let mut c: Cache<u32> = Cache::new(Planted::default());
        let mut made = 0;
        for (rev, w) in [(1, "a"), (2, "b")] {
            c.read("k", &reader(rev, w), || {
                made += 1;
                Ok((7, Some(100)))
            })
            .unwrap();
        }
        assert_eq!(made, 1);
        assert_eq!(c.charged("b").collect::<Vec<_>>(), vec![("k", Some(100))]);
        c.release(1);
        assert_eq!(c.charged("b").collect::<Vec<_>>(), vec![("k", Some(100))]);
        assert_eq!(c.totals(), (1, Some(100)));
        c.release(2);
        assert_eq!(c.totals(), (0, Some(0)));
    }

    #[test]
    fn the_planted_caches_fail_as_their_names_say() {
        let mut first: Cache<u32> = Cache::new(Planted {
            charges_first_holder: true,
            ..Planted::default()
        });
        first
            .read("k", &reader(1, "a"), || Ok((7, Some(100))))
            .unwrap();
        first
            .read("k", &reader(2, "b"), || Ok((7, Some(100))))
            .unwrap();
        assert_eq!(first.charged("b").count(), 0);
        let mut keeps: Cache<u32> = Cache::new(Planted {
            keeps_unread: true,
            ..Planted::default()
        });
        keeps
            .read("k", &reader(1, "a"), || Ok((7, Some(100))))
            .unwrap();
        keeps.release(1);
        assert_eq!(keeps.totals(), (1, Some(100)));
    }
}
