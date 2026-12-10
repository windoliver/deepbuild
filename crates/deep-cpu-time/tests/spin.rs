use std::time::{Duration, Instant};

fn spun(clock: fn() -> u64, wall: Duration) -> u64 {
    let (before, at) = (clock(), Instant::now());
    while at.elapsed() < wall {
        std::hint::black_box(());
    }
    clock() - before
}

#[test]
fn each_fifth_of_a_millisecond_a_thread_spins_reads_some_of_its_cpu_time_and_under_2_ms() {
    let readings: Vec<u64> = (0..20)
        .map(|_| spun(deep_cpu_time::thread_ns, Duration::from_micros(200)))
        .collect();
    assert!(
        readings.iter().all(|&ns| ns > 0 && ns < 2_000_000),
        "{readings:?}"
    );
}

#[test]
fn each_fifth_of_a_millisecond_a_thread_spins_reads_some_of_the_process_cpu_time() {
    let readings: Vec<u64> = (0..20)
        .map(|_| spun(deep_cpu_time::process_ns, Duration::from_micros(200)))
        .collect();
    assert!(readings.iter().all(|&ns| ns > 0), "{readings:?}");
}
