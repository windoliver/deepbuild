use std::collections::BTreeMap;

use deep_gpu::cache::{Cache, Planted, Reader};

const ID: &str = "#4427.2e833ae4";
const BULK: usize = 10_000;

trait Accounting {
    fn read(&mut self, key: &str, reader: &Reader, made: (u32, Option<u64>));
    fn release(&mut self, revision: u64);
    fn retire(&mut self, revision: u64) -> Vec<(u32, Option<u64>)>;
    fn charged(&self, writer: &str) -> Vec<(String, Option<u64>)>;
    fn totals(&self) -> (usize, Option<u64>);
    fn writers(&self, key: &str) -> Vec<String>;
    fn get(&self, key: &str) -> Option<u32>;
}

impl Accounting for Cache<u32> {
    fn read(&mut self, key: &str, reader: &Reader, made: (u32, Option<u64>)) {
        Cache::read(self, key, reader, || Ok(made)).expect("the result is made");
    }

    fn release(&mut self, revision: u64) {
        Cache::release(self, revision);
    }

    fn retire(&mut self, revision: u64) -> Vec<(u32, Option<u64>)> {
        let mut out: Vec<_> = Cache::retire(self, revision)
            .into_iter()
            .map(|r| (r.result, r.bytes))
            .collect();
        out.sort();
        out
    }

    fn charged(&self, writer: &str) -> Vec<(String, Option<u64>)> {
        let mut out: Vec<_> = Cache::charged(self, writer)
            .map(|(k, b)| (k.to_string(), b))
            .collect();
        out.sort();
        out
    }

    fn totals(&self) -> (usize, Option<u64>) {
        Cache::totals(self)
    }

    fn writers(&self, key: &str) -> Vec<String> {
        Cache::writers(self, key)
    }

    fn get(&self, key: &str) -> Option<u32> {
        Cache::get(self, key).copied()
    }
}

struct PlantedIndexDropsSharedResults {
    entries: BTreeMap<String, (u32, Option<u64>, Vec<Reader>)>,
    by_revision: BTreeMap<u64, Vec<String>>,
}

impl Accounting for PlantedIndexDropsSharedResults {
    fn read(&mut self, key: &str, reader: &Reader, made: (u32, Option<u64>)) {
        let entry = self
            .entries
            .entry(key.to_string())
            .or_insert((made.0, made.1, Vec::new()));
        if !entry.2.contains(reader) {
            entry.2.push(reader.clone());
            let keys = self.by_revision.entry(reader.revision).or_default();
            keys.push(key.to_string());
        }
    }

    fn release(&mut self, revision: u64) {
        Accounting::retire(self, revision);
    }

    fn retire(&mut self, revision: u64) -> Vec<(u32, Option<u64>)> {
        let keys = self.by_revision.remove(&revision).unwrap_or_default();
        let mut out: Vec<_> = keys
            .into_iter()
            .filter_map(|k| self.entries.remove(&k).map(|e| (e.0, e.1)))
            .collect();
        out.sort();
        out
    }

    fn charged(&self, writer: &str) -> Vec<(String, Option<u64>)> {
        let held = self.entries.iter();
        let held = held.filter(|(_, e)| e.2.iter().any(|r| r.writer == writer));
        held.map(|(k, e)| (k.clone(), e.1)).collect()
    }

    fn totals(&self) -> (usize, Option<u64>) {
        let bytes = self.entries.values().try_fold(0u64, |s, e| Some(s + e.1?));
        (self.entries.len(), bytes)
    }

    fn writers(&self, key: &str) -> Vec<String> {
        let readers = self.entries.get(key).map(|e| e.2.as_slice()).unwrap_or_default();
        readers.iter().map(|r| r.writer.clone()).collect()
    }

    fn get(&self, key: &str) -> Option<u32> {
        self.entries.get(key).map(|e| e.0)
    }
}

fn reader(revision: u64, writer: &str) -> Reader {
    Reader {
        revision,
        writer: writer.into(),
    }
}

fn owned(rows: &[(&str, Option<u64>)]) -> Vec<(String, Option<u64>)> {
    rows.iter().map(|(k, b)| (k.to_string(), *b)).collect()
}

fn want(ok: bool, what: &str) -> Result<(), String> {
    if ok {
        Ok(())
    } else {
        Err(what.to_string())
    }
}

fn accounting_holds(c: &mut impl Accounting) -> Result<(), String> {
    c.read("shared", &reader(1, "alpha"), (1, Some(100)));
    c.read("shared", &reader(2, "beta"), (999, Some(999)));
    c.read("alpha-only", &reader(1, "alpha"), (2, Some(200)));
    c.read("beta-only", &reader(2, "beta"), (3, Some(300)));
    c.read("unsized", &reader(3, "beta"), (7, None));
    for i in 0..BULK {
        let key = format!("bulk-{i:05}");
        c.read(&key, &reader(10 + i as u64, "gamma"), (10_000 + i as u32, Some(1)));
    }
    want(c.get("shared") == Some(1), "equal keys share the result made first")?;
    want(c.totals() == (BULK + 4, None), "totals count every result, bytes None while one is unsized")?;
    want(c.writers("shared") == ["alpha", "beta"], "the shared result's writers are alpha, then beta")?;
    let beta = owned(&[("beta-only", Some(300)), ("shared", Some(100)), ("unsized", None)]);
    want(c.charged("beta") == beta, "beta is charged the shared result in full beside its own")?;
    let alpha = owned(&[("alpha-only", Some(200)), ("shared", Some(100))]);
    want(c.charged("alpha") == alpha, "alpha is charged the shared result in full beside its own")?;
    let retired = c.retire(1);
    want(
        retired == [(2, Some(200))],
        "retiring revision 1 hands back alpha-only alone, and the shared result stays for revision 2",
    )?;
    want(c.writers("shared") == ["beta"], "after revision 1 retires, beta alone reads the shared result")?;
    want(c.charged("alpha").is_empty(), "after revision 1 retires, alpha is charged nothing")?;
    want(c.charged("beta") == beta, "after revision 1 retires, beta is still charged the shared result in full")?;
    c.release(3);
    want(c.get("unsized").is_none(), "releasing revision 3 frees the result only it read")?;
    want(c.totals() == (BULK + 2, Some(BULK as u64 + 400)), "with the unsized result freed, totals size every result")?;
    let retired = c.retire(2);
    let both = [(1, Some(100)), (3, Some(300))];
    want(retired == both, "retiring revision 2 hands back beta-only and the shared result with their bytes")?;
    want(c.retire(2).is_empty(), "retiring revision 2 again hands back nothing")?;
    want(c.retire(424_242).is_empty(), "retiring a revision that read nothing hands back nothing")?;
    for i in 0..BULK {
        c.release(10 + i as u64);
    }
    want(c.totals() == (0, Some(0)), "with every revision released the cache holds nothing")?;
    Ok(())
}

#[test]
fn ac3_2e833ae4_cache_accounting_and_writer_charges_hold_as_379_and_420_define_them() {
    let mut cache: Cache<u32> = Cache::new(Planted::default());
    if let Err(why) = accounting_holds(&mut cache) {
        panic!("{ID}: {why}");
    }
}

#[test]
fn ac3_2e833ae4_planted_index_retiring_shared_results_with_their_first_revision_fails_the_accounting_check() {
    let mut planted = PlantedIndexDropsSharedResults {
        entries: BTreeMap::new(),
        by_revision: BTreeMap::new(),
    };
    match accounting_holds(&mut planted) {
        Ok(()) => panic!("{ID}: the planted index cache passed the accounting check"),
        Err(why) => assert!(
            why.contains("shared result stays"),
            "{ID}: the planted index cache failed, but not on the shared result: {why}"
        ),
    }
}
