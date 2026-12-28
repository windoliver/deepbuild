use std::fmt::Write as _;
use std::process::Command;

use deep_canvas_sandbox::rewrite::{rewrite_as, Faults, Mode, FUEL};
use deep_logic::budget::{cpu_ns, ns_per_fuel, rests_on};
use deep_sandbox_wasmtime::{Call, Faults as EngineFaults, Runner, Val};

const ID: &str = "#5771.4461eecb";
const PAGE: usize = 65_536;
const DEPTHS: [(usize, i32); 2] = [(16, 400_000), (64, 100_000)];
const RUNS: usize = 15;
const GIVEN_FUEL: i64 = 1 << 40;

#[derive(Clone, Copy)]
struct Layout {
    slots: usize,
    shift: u32,
}

const BYTE_UNSIGNED: Layout = Layout { slots: 256, shift: 8 };
const BYTE_SIGNED: Layout = Layout { slots: 128, shift: 9 };
const HALF_UNSIGNED: Layout = Layout { slots: 4096, shift: 0 };
const HALF_SIGNED: Layout = Layout { slots: 4096, shift: 1 };
const WORD: Layout = Layout { slots: 4096, shift: 0 };

struct Chain {
    instruction: &'static str,
    held: &'static str,
    layout: Layout,
    level: &'static str,
}

const fn chase(instruction: &'static str, layout: Layout, level: &'static str) -> Chain {
    Chain { instruction, held: "i32", layout, level }
}

const CHAINS: [Chain; 33] = [
    chase("i32.load", WORD, "i32.load"),
    chase("i32.load8_u", BYTE_UNSIGNED, "i32.load8_u i32.const 8 i32.shl"),
    chase("i32.load8_s", BYTE_SIGNED, "i32.load8_s i32.const 9 i32.shl"),
    chase("i32.load16_u", HALF_UNSIGNED, "i32.load16_u"),
    chase("i32.load16_s", HALF_SIGNED, "i32.load16_s i32.const 1 i32.shl"),
    chase("i64.load", WORD, "i64.load i32.wrap_i64"),
    chase("i64.load8_u", BYTE_UNSIGNED, "i64.load8_u i32.wrap_i64 i32.const 8 i32.shl"),
    chase("i64.load8_s", BYTE_SIGNED, "i64.load8_s i32.wrap_i64 i32.const 9 i32.shl"),
    chase("i64.load16_u", HALF_UNSIGNED, "i64.load16_u i32.wrap_i64"),
    chase("i64.load16_s", HALF_SIGNED, "i64.load16_s i32.wrap_i64 i32.const 1 i32.shl"),
    chase("i64.load32_u", WORD, "i64.load32_u i32.wrap_i64"),
    chase("i64.load32_s", WORD, "i64.load32_s i32.wrap_i64"),
    chase("f32.load", WORD, "f32.load i32.reinterpret_f32"),
    chase("f64.load", WORD, "f64.load i64.reinterpret_f64 i32.wrap_i64"),
    chase("v128.load", WORD, "v128.load i32x4.extract_lane 0"),
    chase("v128.load8x8_u", BYTE_UNSIGNED, "v128.load8x8_u i16x8.extract_lane_u 0 i32.const 8 i32.shl"),
    chase("v128.load8x8_s", BYTE_SIGNED, "v128.load8x8_s i16x8.extract_lane_u 0 i32.const 9 i32.shl"),
    chase("v128.load16x4_u", HALF_UNSIGNED, "v128.load16x4_u i32x4.extract_lane 0"),
    chase("v128.load16x4_s", HALF_SIGNED, "v128.load16x4_s i32x4.extract_lane 0 i32.const 1 i32.shl"),
    chase("v128.load32x2_u", WORD, "v128.load32x2_u i32x4.extract_lane 0"),
    chase("v128.load32x2_s", WORD, "v128.load32x2_s i32x4.extract_lane 0"),
    chase("v128.load8_splat", BYTE_UNSIGNED, "v128.load8_splat i8x16.extract_lane_u 0 i32.const 8 i32.shl"),
    chase("v128.load16_splat", HALF_UNSIGNED, "v128.load16_splat i16x8.extract_lane_u 0"),
    chase("v128.load32_splat", WORD, "v128.load32_splat i32x4.extract_lane 0"),
    chase("v128.load64_splat", WORD, "v128.load64_splat i32x4.extract_lane 0"),
    chase("v128.load32_zero", WORD, "v128.load32_zero i32x4.extract_lane 0"),
    chase("v128.load64_zero", WORD, "v128.load64_zero i32x4.extract_lane 0"),
    chase("v128.load8_lane", BYTE_UNSIGNED, "local.get $z v128.load8_lane 0 i8x16.extract_lane_u 0 i32.const 8 i32.shl"),
    chase("v128.load16_lane", HALF_UNSIGNED, "local.get $z v128.load16_lane 0 i16x8.extract_lane_u 0"),
    chase("v128.load32_lane", WORD, "local.get $z v128.load32_lane 0 i32x4.extract_lane 0"),
    chase("v128.load64_lane", WORD, "local.get $z v128.load64_lane 0 i32x4.extract_lane 0"),
    Chain {
        instruction: "i32.store read back by i32.load",
        held: "i32",
        layout: WORD,
        level: "local.set $t local.get $p local.get $t i32.store local.get $p i32.load",
    },
    Chain {
        instruction: "v128.store32_lane read back by v128.load32_lane",
        held: "v128",
        layout: WORD,
        level: "local.set $v local.get $p local.get $v v128.store32_lane 0 local.get $p local.get $v v128.load32_lane 0",
    },
];

struct Depth {
    depth: usize,
    ns_a_level: f64,
    fuel_a_level: f64,
    ns_a_fuel_unit: f64,
}

struct Reading {
    instruction: &'static str,
    layout: Layout,
    depths: Vec<Depth>,
    ns_a_fuel_unit: f64,
    load: (f64, f64),
}

struct Seeded(u64);

impl Seeded {
    fn below(&mut self, n: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 % n as u64) as usize
    }
}

fn one_cycle_permutation(slots: usize) -> Vec<usize> {
    let mut next: Vec<usize> = (0..slots).collect();
    let mut r = Seeded(0x9e37_79b9_7f4a_7c15);
    for i in (1..slots).rev() {
        let j = r.below(i);
        next.swap(i, j);
    }
    next
}

fn page_of_a_pointer_chase(layout: Layout) -> Vec<u8> {
    let stride = PAGE / layout.slots;
    let mut page = vec![0u8; PAGE];
    for (slot, next) in one_cycle_permutation(layout.slots).into_iter().enumerate() {
        let held = ((next * stride) >> layout.shift) as u64;
        page[slot * stride..slot * stride + 8].copy_from_slice(&held.to_le_bytes());
    }
    page
}

fn wat_data_string(bytes: &[u8]) -> String {
    bytes.iter().fold(String::with_capacity(bytes.len() * 3), |mut s, b| {
        let _ = write!(s, "\\{b:02x}");
        s
    })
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
  (data (i32.const 0) "{data}")
  (func (export "chain") (param $n i32) (param $a i64) (param $b i64) (result i64)
    (local $x {held}) (local $z v128) (local $v v128) (local $p i32) (local $t i32)
    (local.set $x {from})
    (local.set $z (i64x2.splat (local.get $b)))
    (local.set $p (i32.wrap_i64 (local.get $a)))
    (loop $l
      local.get $x
      {levels}
      local.set $x
      (br_if $l (local.tee $n (i32.sub (local.get $n) (i32.const 1)))))
    {back}))"#,
        data = wat_data_string(&page_of_a_pointer_chase(chain.layout)),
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

fn fuel_and_cpu_ns_of_one_run(runner: &mut Runner, chain: &Chain, iterations: i32) -> (i64, u64) {
    let call = Call {
        export: "chain".into(),
        args: vec![Val::I32(iterations), Val::I64(0), Val::I64(0)],
        fuel: GIVEN_FUEL,
        stack: 1 << 20,
        deadline: None,
    };
    let start = cpu_ns();
    let outcome = runner
        .call(&call)
        .unwrap_or_else(|e| panic!("{ID}: the {} chain runs: {e}", chain.instruction));
    let spent = cpu_ns() - start;
    assert!(outcome.trap.is_none(), "{ID}: the {} chain runs {iterations} iterations without a trap: {:?}", chain.instruction, outcome.trap);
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

fn reading_at_depth(chain: &Chain, depth: usize, iterations: i32) -> Depth {
    let mut loop_alone = sandboxed_runner(chain, 0);
    let (loop_fuel, _) = fuel_and_cpu_ns_of_one_run(&mut loop_alone, chain, iterations);
    let mut runner = sandboxed_runner(chain, depth);
    let mut fuel = 0;
    let mut best = u64::MAX;
    for _ in 0..RUNS {
        let (f, ns) = fuel_and_cpu_ns_of_one_run(&mut runner, chain, iterations);
        fuel = f;
        best = best.min(ns);
    }
    let levels = f64::from(iterations) * depth as f64;
    let ns_a_level = best as f64 / levels;
    let fuel_a_level = (fuel - loop_fuel) as f64 / levels;
    Depth { depth, ns_a_level, fuel_a_level, ns_a_fuel_unit: ns_a_level / fuel_a_level }
}

fn reading_of(chain: &Chain) -> Reading {
    let start_load = one_minute_load();
    let depths: Vec<Depth> = DEPTHS.iter().map(|&(depth, iterations)| reading_at_depth(chain, depth, iterations)).collect();
    let slowest = depths
        .iter()
        .map(|d| d.ns_a_fuel_unit)
        .fold(f64::NEG_INFINITY, |a, b| if a.is_nan() || b.is_nan() { f64::NAN } else { a.max(b) });
    Reading { instruction: chain.instruction, layout: chain.layout, depths, ns_a_fuel_unit: slowest, load: (start_load, one_minute_load()) }
}

fn said(r: &Reading) -> String {
    let depths: Vec<String> = r
        .depths
        .iter()
        .map(|d| format!("{:.3} at depth {} ({:.3} ns, {} fuel a level)", d.ns_a_fuel_unit, d.depth, d.ns_a_level, d.fuel_a_level))
        .collect();
    format!(
        "{}: {:.3} ns a fuel unit, the slower depth's ({}), over one {PAGE}-byte page of {} slots of {} bytes, best of {RUNS} runs, at a 1-minute load of {:.1} to {:.1}",
        r.instruction,
        r.ns_a_fuel_unit,
        depths.join(", "),
        r.layout.slots,
        PAGE / r.layout.slots,
        r.load.0,
        r.load.1
    )
}

#[test]
fn criterion_4461eecb_a_dependent_pointer_chase_through_each_load_width_scalar_and_vector_runs_at_no_more_ns_a_fuel_unit_than_the_record_the_step_ceiling_divides_by() {
    let record = ns_per_fuel("app");
    let macs = rests_on();
    let machine = this_machine();
    let readings: Vec<Reading> = CHAINS.iter().map(reading_of).collect();
    let lines: Vec<String> = readings.iter().map(said).collect();
    let all = format!(
        "{ID}: on a {machine} ({} cores), against the record's {record} ns a fuel unit in the app (the record rests on {}):\n  {}",
        std::thread::available_parallelism().map_or(0, |n| n.get()),
        macs.join(", "),
        lines.join("\n  ")
    );
    println!("{all}");
    assert!(
        macs.iter().any(|m| *m == machine),
        "INCONCLUSIVE: {ID}: read on a {machine}, which is not a reference Mac the record holds a reading of ({}); this is not a pass:\n{all}",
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
        "{ID}: each dependent chain through memory runs at no more than the record's {record} ns a fuel unit, which the step ceiling divides by; above it on a {machine}:\n  {}",
        over.join("\n  ")
    );
}
