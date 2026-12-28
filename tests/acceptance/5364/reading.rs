use std::process::Command;

use deep_logic::budget::{metered, rests_on, METERING};
use serde_json::Value;

const ID: &str = "#5364.f78194e1";
const RUNS: usize = 5;
const WITHIN: f64 = 0.10;

fn sysctl(name: &str) -> String {
    let out = Command::new("sysctl").args(["-n", name]).output().unwrap_or_else(|e| panic!("sysctl reads {name}: {e}"));
    String::from_utf8_lossy(&out.stdout).trim().to_string()
}

fn one_minute_load() -> f64 {
    let text = if cfg!(target_os = "macos") {
        sysctl("vm.loadavg")
    } else {
        std::fs::read_to_string("/proc/loadavg").expect("/proc/loadavg reads")
    };
    text.split_whitespace()
        .find_map(|w| w.parse::<f64>().ok())
        .expect("the load average holds the 1-minute load")
}

fn this_machine() -> String {
    if cfg!(target_os = "macos") {
        sysctl("hw.model")
    } else {
        format!("{} machine, not a Mac", std::env::consts::OS)
    }
}

fn record_reading_of(machine: &str) -> Option<Value> {
    let record: Value = serde_json::from_str(METERING).expect("metering.json is JSON");
    let readings = match record.get("readings") {
        Some(Value::Array(readings)) => readings.clone(),
        _ => vec![record],
    };
    readings.into_iter().find(|r| r["fingerprint"]["model"].as_str() == Some(machine))
}

fn median(mut xs: Vec<f64>) -> f64 {
    xs.sort_by(f64::total_cmp);
    xs[xs.len() / 2]
}

#[test]
fn criterion_f78194e1_the_metering_benchmark_read_now_on_a_reference_mac_reads_within_a_tenth_of_that_macs_reading_in_the_record() {
    let machine = this_machine();
    let macs = rests_on();
    let start_load = one_minute_load();
    let runs: Vec<(f64, [i64; 2])> = (0..RUNS).map(|_| metered()).collect();
    let end_load = one_minute_load();
    let now = median(runs.iter().map(|r| r.0).collect());
    let held = record_reading_of(&machine);
    let said = format!(
        "{ID}: on a {machine} ({} cores), the metering benchmark reads {now:.4} ns a fuel unit in the app, the median of {RUNS} readings {:?} at fuel {:?}, at a 1-minute load of {start_load:.1} to {end_load:.1}; the record rests on {} and holds {} for this machine",
        std::thread::available_parallelism().map_or(0, |n| n.get()),
        runs.iter().map(|r| (r.0 * 10_000.0).round() / 10_000.0).collect::<Vec<_>>(),
        runs[0].1,
        macs.join(", "),
        held.as_ref().map_or("no reading".to_string(), |r| format!("{} ns a fuel unit at fuel {}", r["ns_per_fuel"]["app"], r["fuel"])),
    );
    println!("{said}");
    let held = held.unwrap_or_else(|| {
        panic!("INCONCLUSIVE: {ID}: read on a {machine}, which is not a reference Mac the record holds a reading of; this is not a pass:\n{said}")
    });
    let recorded = held["ns_per_fuel"]["app"].as_f64().expect("a reading's app ns per fuel unit");
    assert!(
        (now - recorded).abs() <= WITHIN * recorded,
        "{ID}: the record is the metering benchmark's reading on the reference Mac, so a reading now comes within {WITHIN} of its {recorded} ns a fuel unit:\n{said}"
    );
}
