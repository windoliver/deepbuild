use std::process::Command;

use deep_canvas_sandbox::rewrite::{rewrite_as, Faults, Mode, FUEL};
use deep_logic::budget::{cpu_ns, ns_per_fuel, rests_on};
use deep_sandbox_wasmtime::{Call, Faults as EngineFaults, Runner, Val};

const ID: &str = "#5367.bcd356ab";
const ITERATIONS: i32 = 400_000;
const DEPTH: usize = 16;
const RUNS: usize = 15;
const GIVEN_FUEL: i64 = 1 << 40;

struct Chain {
    instruction: &'static str,
    value: &'static str,
    level: &'static str,
    x: u64,
    y: u64,
}

const CHAINS: [Chain; 6] = [
    Chain { instruction: "i64.rem_u", value: "i64", level: "local.get $y i64.rem_u", x: 0xfedc_ba98_7654_3210, y: u64::MAX },
    Chain { instruction: "i32.div_u", value: "i32", level: "local.get $y i32.div_u", x: 0xfedc_ba98, y: 1 },
    Chain { instruction: "i64.div_u", value: "i64", level: "local.get $y i64.div_u", x: 0xfedc_ba98_7654_3210, y: 1 },
    Chain { instruction: "i32.mul", value: "i32", level: "local.get $y i32.mul", x: 1, y: 0x9e37_79b1 },
    Chain {
        instruction: "f32.convert_i32_s after i32.trunc_sat_f32_s",
        value: "f32",
        level: "i32.trunc_sat_f32_s f32.convert_i32_s",
        x: 0x4640_e6c0,
        y: 0,
    },
    Chain {
        instruction: "f64.convert_i64_u after i64.trunc_sat_f64_u",
        value: "f64",
        level: "i64.trunc_sat_f64_u f64.convert_i64_u",
        x: 0x4330_0000_0012_d687,
        y: 0,
    },
];

struct Reading {
    instruction: &'static str,
    ns_a_level: f64,
    fuel_a_level: f64,
    ns_a_fuel_unit: f64,
    load: (f64, f64),
}

fn value_of(chain: &Chain, bits: u64) -> Val {
    match chain.value {
        "i32" => Val::I32(bits as u32 as i32),
        "i64" => Val::I64(bits as i64),
        "f32" => Val::F32(bits as u32),
        _ => Val::F64(bits),
    }
}

fn nested_chain_program(chain: &Chain, depth: usize) -> Vec<u8> {
    let levels = vec![chain.level; depth].join("\n      ");
    let wat = format!(
        r#"(module (memory (export "memory") 1 1)
  (func (export "chain") (param $n i32) (param $x {t}) (param $y {t}) (result {t})
    (loop $l
      local.get $x
      {levels}
      local.set $x
      (br_if $l (local.tee $n (i32.sub (local.get $n) (i32.const 1)))))
    local.get $x))"#,
        t = chain.value,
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
        args: vec![Val::I32(ITERATIONS), value_of(chain, chain.x), value_of(chain, chain.y)],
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

fn one_minute_load() -> f64 {
    let out = Command::new("sysctl").args(["-n", "vm.loadavg"]).output().expect("sysctl reads the load");
    String::from_utf8_lossy(&out.stdout)
        .split_whitespace()
        .find_map(|w| w.parse::<f64>().ok())
        .expect("vm.loadavg holds the 1-minute load")
}

fn this_mac() -> String {
    let out = Command::new("sysctl").args(["-n", "hw.model"]).output().expect("sysctl reads the model");
    String::from_utf8_lossy(&out.stdout).trim().to_string()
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
fn a_nested_dependent_chain_of_each_instruction_in_the_issues_table_runs_at_no_more_ns_a_fuel_unit_than_the_record_the_step_ceiling_divides_by() {
    let record = ns_per_fuel("app");
    let macs = rests_on();
    let mac = this_mac();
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
        "{ID}: on a {mac} ({} cores), against the record's {record} ns a fuel unit in the app (the record rests on {}):\n  {}",
        std::thread::available_parallelism().map_or(0, |n| n.get()),
        macs.join(", "),
        lines.join("\n  ")
    );
    println!("{said}");
    assert!(
        macs.iter().any(|m| *m == mac),
        "INCONCLUSIVE: {ID}: read on a {mac}, which is not a reference Mac the record holds a reading of ({}); this is not a pass:\n{said}",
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
        "{ID}: each nested dependent chain runs at no more than the record's {record} ns a fuel unit, which the step ceiling divides by; above it on a {mac}:\n  {}",
        over.join("\n  ")
    );
}
