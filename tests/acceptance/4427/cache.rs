use std::collections::BTreeMap;
use std::process::Command;
use std::sync::{Mutex, MutexGuard};
use std::time::Instant;

use deep_gpu::cache::{Cache, Planted, Reader};

const ID: &str = "#4427.2e833ae4";
const ENTRIES: usize = 10_000;
const VISIT_LIMIT: usize = 4;
const P95_LIMIT_NS: f64 = 5_000.0;
const SPEEDUP: f64 = 200.0;
const SCAN_CLASS: f64 = 10.0;
const SAMPLES: usize = 400;
const FIRST_SAMPLE: u64 = 1_000_000;

static ONE_AT_A_TIME: Mutex<()> = Mutex::new(());

fn one_at_a_time() -> MutexGuard<'static, ()> {
    ONE_AT_A_TIME.lock().unwrap_or_else(|e| e.into_inner())
}

trait Results {
    fn hold(&mut self, key: &str, reader: &Reader, made: (u32, Option<u64>));
    fn retire_revision(&mut self, revision: u64) -> Vec<u32>;
    fn visits(&self) -> usize;
}

impl Results for Cache<u32> {
    fn hold(&mut self, key: &str, reader: &Reader, made: (u32, Option<u64>)) {
        Cache::read(self, key, reader, || Ok(made)).expect("the result is made");
    }

    fn retire_revision(&mut self, revision: u64) -> Vec<u32> {
        Cache::retire(self, revision)
            .into_iter()
            .map(|r| r.result)
            .collect()
    }

    fn visits(&self) -> usize {
        Cache::visited(self)
    }
}

struct PlantedScanningCache {
    entries: BTreeMap<String, (u32, Vec<Reader>)>,
    visited: usize,
}

impl Results for PlantedScanningCache {
    fn hold(&mut self, key: &str, reader: &Reader, made: (u32, Option<u64>)) {
        let entry = self
            .entries
            .entry(key.to_string())
            .or_insert((made.0, Vec::new()));
        if !entry.1.contains(reader) {
            entry.1.push(reader.clone());
        }
    }

    fn retire_revision(&mut self, revision: u64) -> Vec<u32> {
        for (_, readers) in self.entries.values_mut() {
            self.visited += 1;
            readers.retain(|r| r.revision != revision);
        }
        let gone: Vec<String> = self
            .entries
            .iter()
            .inspect(|_| self.visited += 1)
            .filter(|(_, (_, readers))| readers.is_empty())
            .map(|(k, _)| k.clone())
            .collect();
        gone.iter()
            .filter_map(|k| self.entries.remove(k))
            .map(|(result, _)| result)
            .collect()
    }

    fn visits(&self) -> usize {
        self.visited
    }
}

fn reader(revision: u64, writer: &str) -> Reader {
    Reader {
        revision,
        writer: writer.into(),
    }
}

fn filled(results: &mut impl Results) {
    for i in 0..ENTRIES {
        let revision = i as u64 + 1;
        let writer = if i % 2 == 0 { "alpha" } else { "beta" };
        results.hold(&format!("content-key-{i:05}"), &reader(revision, writer), (i as u32, Some(64)));
    }
}

fn one_item_revision(results: &mut impl Results, s: u64) -> u64 {
    let revision = FIRST_SAMPLE + s;
    results.hold(
        &format!("content-key-fresh-{s:05}"),
        &reader(revision, "alpha"),
        (FIRST_SAMPLE as u32 + s as u32, Some(64)),
    );
    revision
}

fn retiring_one_item_visits_at_most_four(results: &mut impl Results) -> Result<(), String> {
    filled(results);
    let revision = one_item_revision(results, 0);
    let before = results.visits();
    let retired = results.retire_revision(revision);
    let visited = results.visits() - before;
    if retired != vec![FIRST_SAMPLE as u32] {
        return Err(format!(
            "retiring the 1-item revision handed back {} results, not its one",
            retired.len()
        ));
    }
    if visited == 0 {
        return Err(
            "retiring a 1-item revision counted 0 visited entries; it must at least visit the entry it retires"
                .to_string(),
        );
    }
    if visited > VISIT_LIMIT {
        return Err(format!(
            "retiring a 1-item revision on a cache of {ENTRIES} content-key entries visited {visited} entries, over {VISIT_LIMIT}"
        ));
    }
    Ok(())
}

fn p95_retire_ns(results: &mut impl Results) -> f64 {
    filled(results);
    let mut taken: Vec<f64> = (0..SAMPLES as u64)
        .map(|s| {
            let revision = one_item_revision(results, s);
            let at = Instant::now();
            let retired = results.retire_revision(revision);
            let ns = at.elapsed().as_nanos() as f64;
            assert_eq!(retired.len(), 1, "{ID}: a 1-item revision retires its one result");
            ns
        })
        .collect();
    taken.sort_by(f64::total_cmp);
    taken[(SAMPLES * 95).div_ceil(100) - 1]
}

fn load() -> Option<f64> {
    let text = std::fs::read_to_string("/proc/loadavg").ok().or_else(|| {
        let out = Command::new("sysctl").args(["-n", "vm.loadavg"]).output().ok()?;
        String::from_utf8(out.stdout).ok()
    })?;
    text.split_whitespace()
        .find_map(|w| w.parse::<f64>().ok())
}

enum Verdict {
    Pass,
    Fail(String),
    Inconclusive(String),
}

fn judged(p95_ns: f64, scan_p95_ns: f64) -> Verdict {
    let cores = std::thread::available_parallelism().map_or(1, |n| n.get());
    let load = load().unwrap_or(f64::INFINITY);
    let speedup = scan_p95_ns / p95_ns.max(1.0);
    let reading = format!(
        "retiring a 1-item revision on {ENTRIES} entries took {p95_ns:.0} ns p95 over {SAMPLES} retires, against {scan_p95_ns:.0} ns for a scan of every entry ({speedup:.0}x), one-minute load {load:.2} on {cores} cores"
    );
    if p95_ns < P95_LIMIT_NS && speedup >= SPEEDUP {
        return Verdict::Pass;
    }
    let why = format!("{reading}; it must be under {P95_LIMIT_NS:.0} ns and at least {SPEEDUP:.0}x faster");
    if speedup >= SCAN_CLASS && load >= cores as f64 / 2.0 {
        Verdict::Inconclusive(why)
    } else {
        Verdict::Fail(why)
    }
}

fn scanning() -> PlantedScanningCache {
    PlantedScanningCache {
        entries: BTreeMap::new(),
        visited: 0,
    }
}

#[test]
fn ac3_2e833ae4_retiring_a_1_item_revision_on_10000_content_key_entries_visits_at_most_4() {
    let _one = one_at_a_time();
    let mut cache: Cache<u32> = Cache::new(Planted::default());
    if let Err(why) = retiring_one_item_visits_at_most_four(&mut cache) {
        panic!("{ID}: {why}");
    }
}

#[test]
fn ac3_2e833ae4_planted_cache_scanning_all_10000_entries_fails_the_visit_check() {
    let _one = one_at_a_time();
    match retiring_one_item_visits_at_most_four(&mut scanning()) {
        Ok(()) => panic!("{ID}: the planted scanning cache passed the visit check"),
        Err(why) => assert!(why.contains("over 4"), "{ID}: the planted scanning cache failed, but not on its visits: {why}"),
    }
}

#[test]
fn ac3_2e833ae4_retiring_a_1_item_revision_takes_under_5_us_p95_and_200x_less_than_a_scan() {
    let _one = one_at_a_time();
    let scan = p95_retire_ns(&mut scanning());
    let mut cache: Cache<u32> = Cache::new(Planted::default());
    let p95 = p95_retire_ns(&mut cache);
    match judged(p95, scan) {
        Verdict::Pass => {}
        Verdict::Fail(why) => panic!("{ID}: {why}"),
        Verdict::Inconclusive(why) => panic!("INCONCLUSIVE: {ID}: {why}; this is not a pass"),
    }
}

#[test]
fn ac3_2e833ae4_planted_scanning_cache_does_not_pass_the_retire_time_check() {
    let _one = one_at_a_time();
    let scan = p95_retire_ns(&mut scanning());
    let again = p95_retire_ns(&mut scanning());
    if let Verdict::Pass = judged(again, scan) {
        panic!("{ID}: a cache scanning all {ENTRIES} entries passed the retire time check at {again:.0} ns p95");
    }
}
