use std::hint::black_box;

const RUNS: usize = 200;
const STEPS: u32 = 2_000_000;

fn region(steps: u32) -> u32 {
    let mut x: u32 = 0x9e37_79b9;
    for _ in 0..steps {
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        x = black_box(x);
    }
    x
}

fn counted(steps: u32) -> Option<u64> {
    let read = deep_cpu_time::thread_instructions;
    let before = read()?;
    black_box(region(black_box(steps)));
    let after = read()?;
    after.checked_sub(before)
}

fn shown(readings: &[Option<u64>]) -> String {
    let parts: Vec<String> = readings
        .iter()
        .map(|reading| reading.map_or_else(|| "null".to_string(), |count| count.to_string()))
        .collect();
    format!("[{}]", parts.join(","))
}

fn main() {
    let readings: Vec<Option<u64>> = (0..RUNS).map(|_| counted(STEPS)).collect();
    let doubled: Vec<Option<u64>> = (0..RUNS).map(|_| counted(2 * STEPS)).collect();
    println!(
        "{{\"readings\":{},\"doubled\":{}}}",
        shown(&readings),
        shown(&doubled)
    );
}
