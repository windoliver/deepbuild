use std::hint::black_box;
use std::process::Command;
use std::time::{Duration, Instant};

const SAMPLES: usize = 10_000;
const LOW: f64 = 1.0;
const HIGH: f64 = 512.0;
const SPEEDUP: f64 = 5.0;

fn base_loop_raster_size(px: f64) -> f32 {
    let step: f64 = 1.122_462_048_309_373;
    let px = px.clamp(4., 256.);
    let mut s = 1.0;
    while s * step <= px {
        s *= step;
    }
    let up = s * step;
    (if up / px < px / s { up } else { s }).min(256.) as f32
}

fn arithmetic_midpoint_raster_size(px: f64) -> f32 {
    let step: f64 = 1.122_462_048_309_373;
    let px = px.clamp(4., 256.);
    let mut s = 1.0;
    while s * step <= px {
        s *= step;
    }
    let up = s * step;
    (if up - px < px - s { up } else { s }).min(256.) as f32
}

fn ulps_from(x: f64, n: i64) -> f64 {
    f64::from_bits((x.to_bits() as i64 + n) as u64)
}

fn sampled_values() -> Vec<f64> {
    let step: f64 = 1.122_462_048_309_373;
    let mut out = Vec::with_capacity(SAMPLES);
    let mut edges = vec![LOW, 4.0, 256.0, HIGH];
    let mut s = 1.0;
    while s <= HIGH {
        edges.push(s);
        edges.push(s * step);
        edges.push((s * (s * step)).sqrt());
        s *= step;
    }
    for edge in edges {
        for n in -3..=3 {
            let x = ulps_from(edge, n);
            if (LOW..=HIGH).contains(&x) {
                out.push(x);
            }
        }
    }
    let mut state: u64 = 0x4428_4428_9e37_79b9;
    let grid = (SAMPLES - out.len()) / 2;
    for i in 0..grid {
        out.push(LOW + (HIGH - LOW) * i as f64 / (grid - 1) as f64);
    }
    while out.len() < SAMPLES {
        state ^= state << 13;
        state ^= state >> 7;
        state ^= state << 17;
        let unit = (state >> 11) as f64 / (1u64 << 53) as f64;
        out.push(LOW * (HIGH / LOW).powf(unit));
    }
    out
}

fn mismatches(candidate: impl Fn(f64) -> f32, samples: &[f64]) -> Vec<String> {
    samples
        .iter()
        .filter_map(|&px| {
            let want = base_loop_raster_size(px);
            let got = candidate(px);
            (got.to_bits() != want.to_bits()).then(|| {
                format!(
                    "px {px:?} ({:#018x}): got {got:?} ({:#010x}), the loop gives {want:?} ({:#010x})",
                    px.to_bits(),
                    got.to_bits(),
                    want.to_bits()
                )
            })
        })
        .collect()
}

fn timed(f: &dyn Fn(f64) -> f32, samples: &[f64], reps: usize) -> Duration {
    let start = Instant::now();
    let mut acc = 0f32;
    for _ in 0..reps {
        for &px in samples {
            acc += black_box(f)(black_box(px));
        }
    }
    black_box(acc);
    start.elapsed()
}

fn best_ratio(slow: &dyn Fn(f64) -> f32, fast: &dyn Fn(f64) -> f32, samples: &[f64]) -> (f64, Duration, Duration) {
    let reps = 20;
    let (mut slow_best, mut fast_best) = (Duration::MAX, Duration::MAX);
    for _ in 0..7 {
        slow_best = slow_best.min(timed(slow, samples, reps));
        fast_best = fast_best.min(timed(fast, samples, reps));
    }
    (slow_best.as_secs_f64() / fast_best.as_secs_f64().max(1e-12), slow_best, fast_best)
}

fn one_minute_load() -> Option<f64> {
    if cfg!(target_os = "linux") {
        let text = std::fs::read_to_string("/proc/loadavg").ok()?;
        return text.split_whitespace().next()?.parse().ok();
    }
    let out = Command::new("sysctl").args(["-n", "vm.loadavg"]).output().ok()?;
    let text = String::from_utf8(out.stdout).ok()?;
    text.trim_matches(|c: char| c == '{' || c == '}' || c.is_whitespace())
        .split_whitespace()
        .next()?
        .parse()
        .ok()
}

#[derive(Debug, PartialEq)]
enum Verdict {
    Pass,
    Fail(String),
    Inconclusive(String),
}

fn speed_verdict(ratio: f64, load: Option<f64>, cores: usize) -> Verdict {
    let reading = format!(
        "speedup {ratio:.2}x over the base loop (needs >= {SPEEDUP}x) at one-minute load {} on {cores} cores",
        load.map_or("unknown".to_owned(), |l| format!("{l:.2}"))
    );
    if ratio >= SPEEDUP {
        return Verdict::Pass;
    }
    match load {
        Some(l) if l < cores as f64 / 2.0 => Verdict::Fail(reading),
        _ => Verdict::Inconclusive(reading),
    }
}

fn cores() -> usize {
    std::thread::available_parallelism().map_or(1, |n| n.get())
}

#[test]
fn ac3_the_sample_set_is_10000_values_in_1_to_512_with_every_raster_step_and_midpoint() {
    let samples = sampled_values();
    assert_eq!(samples.len(), SAMPLES);
    assert!(samples.iter().all(|x| (LOW..=HIGH).contains(x)), "every sample lies in [1.0, 512.0]");
    assert!(samples.contains(&LOW) && samples.contains(&HIGH), "both ends are sampled");
}

#[test]
fn ac3_raster_size_matches_the_base_loop_bit_for_bit_on_10000_samples_in_1_to_512() {
    let samples = sampled_values();
    let wrong = mismatches(deep_text::raster_size, &samples);
    assert!(
        wrong.is_empty(),
        "{} of {SAMPLES} samples differ from the base loop; first: {:?}",
        wrong.len(),
        wrong.iter().take(5).collect::<Vec<_>>()
    );
}

#[test]
fn ac3_the_equivalence_check_refuses_a_raster_size_rounding_at_the_arithmetic_midpoint() {
    let samples = sampled_values();
    let wrong = mismatches(arithmetic_midpoint_raster_size, &samples);
    assert!(
        !wrong.is_empty(),
        "a raster_size rounding at the arithmetic midpoint must differ from the loop on some sample, and none did"
    );
}

#[test]
fn ac3_raster_size_runs_at_least_5x_faster_than_the_base_loop() {
    let samples = sampled_values();
    let load_before = one_minute_load();
    let (ratio, slow, fast) = best_ratio(&base_loop_raster_size, &deep_text::raster_size, &samples);
    let load = match (load_before, one_minute_load()) {
        (Some(a), Some(b)) => Some(a.max(b)),
        (a, b) => a.or(b),
    };
    println!(
        "READING raster_size: base loop {:?}, raster_size {:?} for {} calls each (best of 7); {ratio:.2}x; load {load:?} on {} cores",
        slow,
        fast,
        20 * SAMPLES,
        cores()
    );
    match speed_verdict(ratio, load, cores()) {
        Verdict::Pass => {}
        Verdict::Fail(reading) => panic!("FAIL: {reading}"),
        Verdict::Inconclusive(reading) => panic!("INCONCLUSIVE: the machine is loaded; {reading}; this is not a pass"),
    }
}

#[test]
fn ac3_the_speed_check_refuses_the_base_loop_timed_against_itself() {
    let samples = sampled_values();
    let copy = |px: f64| base_loop_raster_size(px);
    let (ratio, _, _) = best_ratio(&base_loop_raster_size, &copy, &samples);
    assert_ne!(speed_verdict(ratio, one_minute_load(), cores()), Verdict::Pass, "the loop against itself read {ratio:.2}x");
}
