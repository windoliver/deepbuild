use std::hint::black_box;

fn work(n: u64) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for i in 0..n {
        h = (h ^ black_box(i)).wrapping_mul(0x0100_0000_01b3);
    }
    h
}

fn cpu_ns() -> Option<u64> {
    Some(deep_cpu_time::thread_ns())
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let read: fn() -> Option<u64> = if args[1] == "cpu" {
        cpu_ns
    } else {
        deep_cpu_time::thread_instructions
    };
    let iterations: u64 = args[2].parse().unwrap();
    let mut sink = work(black_box(iterations));
    let mut counts = Vec::with_capacity(200);
    for _ in 0..200 {
        let before = read();
        sink ^= work(black_box(iterations));
        let after = read();
        counts.push(match (before, after) {
            (Some(before), Some(after)) if after > before => (after - before).to_string(),
            _ => "null".to_string(),
        });
    }
    println!("{{\"counts\":[{}],\"sink\":{}}}", counts.join(","), sink);
}
