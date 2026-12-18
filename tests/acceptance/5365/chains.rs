use std::process::Command;

use deep_canvas_sandbox::rewrite::{rewrite_as, Faults, Mode, FUEL};
use deep_logic::budget::{cpu_ns, ns_per_fuel, rests_on};
use deep_sandbox_wasmtime::{Call, Faults as EngineFaults, Runner, Val};

const ID: &str = "#5365.058838c2";
const ITERATIONS: i32 = 400_000;
const DEPTH: usize = 16;
const RUNS: usize = 15;
const GIVEN_FUEL: i64 = 1 << 40;

struct Chain {
    instruction: &'static str,
    held: &'static str,
    level: &'static str,
    x: u64,
    y: u64,
}

const fn f32_in_both_halves(value: f32) -> u64 {
    let bits = value.to_bits() as u64;
    bits << 32 | bits
}

const CHAINS: [Chain; 9] = [
    Chain { instruction: "i32x4.add", held: "v128", level: "local.get $y i32x4.add", x: 1, y: 0x9e37_79b1_9e37_79b1 },
    Chain { instruction: "i16x8.add_sat_s", held: "v128", level: "local.get $y i16x8.add_sat_s", x: 0, y: 0x0001_0001_0001_0001 },
    Chain {
        instruction: "f32x4.sub",
        held: "v128",
        level: "local.get $y f32x4.sub",
        x: f32_in_both_halves(1000.0),
        y: f32_in_both_halves(0.001),
    },
    Chain { instruction: "f32x4.nearest", held: "v128", level: "f32x4.nearest", x: f32_in_both_halves(2.5), y: 0 },
    Chain {
        instruction: "f32x4.div",
        held: "v128",
        level: "local.get $y f32x4.div",
        x: f32_in_both_halves(1.0),
        y: f32_in_both_halves(1.000_000_1),
    },
    Chain {
        instruction: "i32x4.dot_i16x8_s",
        held: "v128",
        level: "local.get $y i32x4.dot_i16x8_s",
        x: 0x0003_0002_0003_0002,
        y: 0x0001_0001_0001_0001,
    },
    Chain { instruction: "i8x16.all_true after i32x4.splat", held: "i32", level: "i32x4.splat i8x16.all_true", x: 5, y: 0 },
    Chain { instruction: "i32x4.extract_lane 0 after i32x4.splat", held: "i32", level: "i32x4.splat i32x4.extract_lane 0", x: 5, y: 0 },
    Chain { instruction: "i64x2.mul", held: "v128", level: "local.get $y i64x2.mul", x: 1, y: 0x9e37_79b9_7f4a_7c15 },
];

struct Reading {
    instruction: &'static str,
    ns_a_level: f64,
    fuel_a_level: f64,
    ns_a_fuel_unit: f64,
    load: (f64, f64),
}

fn held_from_and_back(chain: &Chain) -> (&'static str, &'static str) {
    match chain.held {
        "i32" => ("(i32.wrap_i64 (local.get $a))", "(i64.extend_i32_u (local.get $x))"),
        _ => ("(i64x2.splat (local.get $a))", "(i64x2.extract_lane 0 (local.get $x))"),
    }
}

fn nested_chain_program(chain: &Chain, depth: usize) -> Vec<u8> {
    let levels = vec![chain.level; depth].join("\n      ");
    let (from, back) = held_from_and_back(chain);
    let wat = format!(
        r#"(module (memory (export "memory") 1 1)
  (func (export "chain") (param $n i32) (param $a i64) (param $b i64) (result i64) (local $x {held}) (local $y v128)
    (local.set $x {from})
    (local.set $y (i64x2.splat (local.get $b)))
    (loop $l
      local.get $x
      {levels}
      local.set $x
      (br_if $l (local.tee $n (i32.sub (local.get $n) (i32.const 1)))))
    {back}))"#,
        held = chain.held,
    );
    wat::parse_str(&wat).unwrap_or_else(|e| panic!("{ID}: the {} chain assembles: {e}", chain.instruction))
}

fn sandboxed_runner(chain: &Chain, depth: usize) -> Runner {
    let rewritten = rewrite_as(&nested_chain_program(chain, depth), Faults::default(), Mode::Logic)
        .unwrap_or_else(|e| panic!("{ID}: the sandbox rewrites the {} chain: {e}", chain.instruction));
    Runner::new(&rewritten.bytes, EngineFaults::default(), true)
        .unwrap_or_else(|e| panic!("{ID}: wasmtime instantiates the rewritten {} chain: {e}", chain.instruction))
}

fn fuel_and_cpu_ns_of_one_run(runner: &mut Runner, chain: &Chain) -> (i64, u64) {
    let call = Call {
        export: "chain".into(),
        args: vec![Val::I32(ITERATIONS), Val::I64(chain.x as i64), Val::I64(chain.y as i64)],
        fuel: GIVEN_FUEL,
        stack: 1 << 20,
        deadline: None,
    };
    let start = cpu_ns();
    let outcome = runner
        .call(&call)
        .unwrap_or_else(|e| panic!("{ID}: the {} chain runs: {e}", chain.instruction));
    let spent = cpu_ns() - start;
    assert!(outcome.trap.is_none(), "{ID}: the {} chain runs {ITERATIONS} iterations without a trap: {:?}", chain.instruction, outcome.trap);
    let left = match runner.global(FUEL) {
        Some(Val::I64(left)) => left,
        other => panic!("{ID}: the rewritten {} chain holds its fuel in {FUEL}: {other:?}", chain.instruction),
    };
    (GIVEN_FUEL - left, spent)
}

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

fn reading_of(chain: &Chain) -> Reading {
    let start_load = one_minute_load();
    let mut loop_alone = sandboxed_runner(chain, 0);
    let (loop_fuel, _) = fuel_and_cpu_ns_of_one_run(&mut loop_alone, chain);
    let mut runner = sandboxed_runner(chain, DEPTH);
    let mut fuel = 0;
    let mut best = u64::MAX;
    for _ in 0..RUNS {
        let (f, ns) = fuel_and_cpu_ns_of_one_run(&mut runner, chain);
        fuel = f;
        best = best.min(ns);
    }
    let levels = f64::from(ITERATIONS) * DEPTH as f64;
    let ns_a_level = best as f64 / levels;
    let fuel_a_level = (fuel - loop_fuel) as f64 / levels;
    Reading {
        instruction: chain.instruction,
        ns_a_level,
        fuel_a_level,
        ns_a_fuel_unit: ns_a_level / fuel_a_level,
        load: (start_load, one_minute_load()),
    }
}

#[test]
fn criterion_058838c2_a_nested_dependent_chain_of_each_vector_instruction_adr_0094_measured_runs_at_no_more_ns_a_fuel_unit_than_the_record_the_step_ceiling_divides_by() {
    let record = ns_per_fuel("app");
    let macs = rests_on();
    let machine = this_machine();
    let readings: Vec<Reading> = CHAINS.iter().map(reading_of).collect();
    let lines: Vec<String> = readings
        .iter()
        .map(|r| {
            format!(
                "{}: {:.3} ns a fuel unit ({:.3} ns a level, {} fuel a level), best of {RUNS} runs of {ITERATIONS} iterations of {DEPTH} nested levels, at a 1-minute load of {:.1} to {:.1}",
                r.instruction, r.ns_a_fuel_unit, r.ns_a_level, r.fuel_a_level, r.load.0, r.load.1
            )
        })
        .collect();
    let said = format!(
        "{ID}: on a {machine} ({} cores), against the record's {record} ns a fuel unit in the app (the record rests on {}):\n  {}",
        std::thread::available_parallelism().map_or(0, |n| n.get()),
        macs.join(", "),
        lines.join("\n  ")
    );
    println!("{said}");
    assert!(
        macs.iter().any(|m| *m == machine),
        "INCONCLUSIVE: {ID}: read on a {machine}, which is not a reference Mac the record holds a reading of ({}); this is not a pass:\n{said}",
        macs.join(", ")
    );
    let over: Vec<String> = readings
        .iter()
        .zip(&lines)
        .filter(|(r, _)| r.ns_a_fuel_unit.partial_cmp(&record).is_none_or(|o| o.is_gt()))
        .map(|(_, line)| line.clone())
        .collect();
    assert!(
        over.is_empty(),
        "{ID}: each nested dependent chain of a vector instruction ADR 0094 measured runs at no more than the record's {record} ns a fuel unit, which the step ceiling divides by; above it on a {machine}:\n  {}",
        over.join("\n  ")
    );
}
