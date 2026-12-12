use std::process::Command;

use deep_canvas_sandbox::rewrite::{rewrite_as, Faults, Mode, FUEL};
use deep_logic::budget::{cpu_ns, ns_per_fuel, rests_on};
use deep_sandbox_wasmtime::{Call, Faults as EngineFaults, Runner, Val};

const ID: &str = "#5335.2175a8e7";
const ITERATIONS: i32 = 400_000;
const STATEMENTS: usize = 16;
const RUNS: usize = 15;
const GIVEN_FUEL: i64 = 1 << 40;

struct Chain {
    instruction: &'static str,
    float: &'static str,
    statement: &'static str,
    x: f64,
    y: f64,
}

const CHAINS: [Chain; 5] = [
    Chain { instruction: "f32.add", float: "f32", statement: "(local.set $x (f32.add (local.get $x) (local.get $y)))", x: 0.0, y: 1.0 },
    Chain { instruction: "f32.mul", float: "f32", statement: "(local.set $x (f32.mul (local.get $x) (local.get $y)))", x: 1.5, y: 1.000_000_1 },
    Chain { instruction: "f32.div", float: "f32", statement: "(local.set $x (f32.div (local.get $x) (local.get $y)))", x: 1.5, y: 1.000_000_1 },
    Chain { instruction: "f64.div", float: "f64", statement: "(local.set $x (f64.div (local.get $x) (local.get $y)))", x: 1.5, y: 1.000_000_1 },
    Chain { instruction: "f64.sqrt", float: "f64", statement: "(local.set $x (f64.sqrt (local.get $x)))", x: 2.0, y: 0.0 },
];

struct Reading {
    instruction: &'static str,
    ns_a_statement: f64,
    fuel_a_statement: f64,
    ns_a_fuel_unit: f64,
    load: (f64, f64),
}

fn chain_program(chain: &Chain, statements: usize) -> Vec<u8> {
    let narrowed = |param: &str| match chain.float {
        "f32" => format!("(f32.demote_f64 (local.get {param}))"),
        _ => format!("(local.get {param})"),
    };
    let widened = match chain.float {
        "f32" => "(f64.promote_f32 (local.get $x))",
        _ => "(local.get $x)",
    };
    let body = vec![chain.statement; statements].join("\n      ");
    let wat = format!(
        r#"(module (memory (export "memory") 1 1)
  (func (export "chain") (param $n i32) (param $x0 f64) (param $y0 f64) (result f64)
    (local $x {f}) (local $y {f})
    (local.set $x {x0})
    (local.set $y {y0})
    (loop $l
      {body}
      (br_if $l (local.tee $n (i32.sub (local.get $n) (i32.const 1)))))
    {widened}))"#,
        f = chain.float,
        x0 = narrowed("$x0"),
        y0 = narrowed("$y0"),
    );
    wat::parse_str(&wat).unwrap_or_else(|e| panic!("{ID}: the {} chain assembles: {e}", chain.instruction))
}

fn sandboxed_runner(chain: &Chain, statements: usize) -> Runner {
    let rewritten = rewrite_as(&chain_program(chain, statements), Faults::default(), Mode::Logic)
        .unwrap_or_else(|e| panic!("{ID}: the sandbox rewrites the {} chain: {e}", chain.instruction));
    Runner::new(&rewritten.bytes, EngineFaults::default(), true)
        .unwrap_or_else(|e| panic!("{ID}: wasmtime instantiates the rewritten {} chain: {e}", chain.instruction))
}

fn fuel_and_cpu_ns_of_one_run(runner: &mut Runner, chain: &Chain) -> (i64, u64) {
    let call = Call {
        export: "chain".into(),
        args: vec![Val::I32(ITERATIONS), Val::F64(chain.x.to_bits()), Val::F64(chain.y.to_bits())],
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
    let mut runner = sandboxed_runner(chain, STATEMENTS);
    let mut fuel = 0;
    let mut best = u64::MAX;
    for _ in 0..RUNS {
        let (f, ns) = fuel_and_cpu_ns_of_one_run(&mut runner, chain);
        fuel = f;
        best = best.min(ns);
    }
    let statements = f64::from(ITERATIONS) * STATEMENTS as f64;
    let ns_a_statement = best as f64 / statements;
    let fuel_a_statement = (fuel - loop_fuel) as f64 / statements;
    Reading {
        instruction: chain.instruction,
        ns_a_statement,
        fuel_a_statement,
        ns_a_fuel_unit: ns_a_statement / fuel_a_statement,
        load: (start_load, one_minute_load()),
    }
}

#[test]
fn a_dependent_chain_of_each_scalar_float_instruction_runs_at_no_more_ns_a_fuel_unit_than_the_record_the_step_ceiling_divides_by() {
    let record = ns_per_fuel("app");
    let macs = rests_on();
    let mac = this_mac();
    let readings: Vec<Reading> = CHAINS.iter().map(reading_of).collect();
    let lines: Vec<String> = readings
        .iter()
        .map(|r| {
            format!(
                "{}: {:.3} ns a fuel unit ({:.3} ns a statement, {} fuel a statement), best of {RUNS} runs of {ITERATIONS} iterations of {STATEMENTS} statements, at a 1-minute load of {:.1} to {:.1}",
                r.instruction, r.ns_a_fuel_unit, r.ns_a_statement, r.fuel_a_statement, r.load.0, r.load.1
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
        "{ID}: each dependent float chain runs at no more than the record's {record} ns a fuel unit, which the step ceiling divides by; above it on a {mac}:\n  {}",
        over.join("\n  ")
    );
}
