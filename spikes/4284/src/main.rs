mod batch;
mod logic;
mod worlds;

use std::time::Instant;

use serde_json::{json, Value};
use spike_4284_fixed as fixed;

fn arg(args: &[String], i: usize) -> &str {
    args.get(i).map(String::as_str).unwrap_or_else(|| panic!("argument {i} missing: {}", usage()))
}

fn number<T: std::str::FromStr>(args: &[String], i: usize) -> T {
    arg(args, i).parse().unwrap_or_else(|_| panic!("argument {i} is a number: {}", usage()))
}

fn usage() -> &'static str {
    "spike-4284 cpu <world> <backend|wrapper|wrapper_parts|replica|replica_parts> <threads> <copies> <steps> [shared] [at=<copy>] | spike-4284 fixed <fixture 0-3> <int|float> <threads> <copies> <steps>"
}

fn kit(fixture: u32, kind: &str, threads: usize, copies: u32, steps: u32) -> Value {
    let int = kind == "int";
    let at = Instant::now();
    let chunks: Vec<(Vec<u64>, Vec<[f64; 2]>)> = std::thread::scope(|s| {
        let handles: Vec<_> = (0..threads)
            .map(|t| {
                s.spawn(move || {
                    let mine: Vec<u32> = (0..copies).filter(|c| *c as usize % threads == t).collect();
                    let mut ints: Vec<[i32; 4]> = mine.iter().map(|c| fixed::start_int(fixture, *c)).collect();
                    let mut floats: Vec<[f32; 4]> = mine.iter().map(|c| fixed::start_float(fixture, *c)).collect();
                    let mut series = Vec::new();
                    for _ in 1..=steps {
                        match int {
                            true => ints.iter_mut().for_each(|s| fixed::step_int(fixture, s)),
                            false => floats.iter_mut().for_each(|s| fixed::step_float(fixture, s)),
                        }
                        if t == 0 {
                            series.push(match int {
                                true => [f64::from(ints[0][0]) / fixed::UNITS_PER_M, f64::from(ints[0][1]) / fixed::UNITS_PER_M],
                                false => [f64::from(floats[0][0]), f64::from(floats[0][1])],
                            });
                        }
                    }
                    std::hint::black_box((&ints, &floats));
                    (Vec::new(), series)
                })
            })
            .collect();
        handles.into_iter().map(|h| h.join().expect("a thread")).collect()
    });
    let wall = at.elapsed().as_secs_f64();
    let mut kept = [0u64; 64];
    let n = match int {
        true => fixed::checkpoints_int(fixture, copies, steps, worlds::EVERY as u32, &mut kept),
        false => {
            let mut states: Vec<[f32; 4]> = (0..copies).map(|c| fixed::start_float(fixture, c)).collect();
            let mut n = 0;
            for k in 1..=steps {
                states.iter_mut().for_each(|s| fixed::step_float(fixture, s));
                if k % worlds::EVERY as u32 == 0 {
                    kept[n] = fixed::hash_float(&states);
                    n += 1;
                }
            }
            n
        }
    };
    let series = chunks.into_iter().next().map(|c| c.1).unwrap_or_default();
    let start = match int {
        true => {
            let s = fixed::start_int(fixture, 0);
            [f64::from(s[0]) / fixed::UNITS_PER_M, f64::from(s[1]) / fixed::UNITS_PER_M]
        }
        false => {
            let s = fixed::start_float(fixture, 0);
            [f64::from(s[0]), f64::from(s[1])]
        }
    };
    json!({
        "fixture": fixed::FIXTURES[fixture as usize], "steps_kind": kind, "threads": threads, "copies": copies, "steps": steps,
        "wall_s": wall, "steps_per_s": f64::from(copies) * f64::from(steps) / wall,
        "start": start, "series": series,
        "hashes": kept[..n].iter().map(|h| format!("{h:016x}")).collect::<Vec<_>>()
    })
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let reply = match arg(&args, 1) {
        "cpu" => batch::Batch {
            world: arg(&args, 2).to_string(),
            way: arg(&args, 3).to_string(),
            threads: number(&args, 4),
            copies: number(&args, 5),
            steps: number(&args, 6),
            shared: args.iter().skip(7).any(|a| a == "shared"),
            at: args.iter().skip(7).find_map(|a| a.strip_prefix("at=")?.parse().ok()).unwrap_or(0),
        }
        .run(),
        "fixed" => kit(number(&args, 2), arg(&args, 3), number(&args, 4), number(&args, 5), number(&args, 6)),
        _ => panic!("{}", usage()),
    };
    println!("{reply}");
}
