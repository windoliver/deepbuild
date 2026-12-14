use std::process::Command;

use deep_canvas_sandbox::rewrite::{rewrite_as, Faults, Mode, FUEL};
use deep_logic::budget::{cpu_ns, ns_per_fuel};
use deep_sandbox_wasmtime::{Call, Faults as EngineFaults, Runner, Val};

const ITERATIONS: i32 = 200_000;
const DEPTHS: [usize; 2] = [16, 64];
const RUNS: usize = 15;
const GIVEN_FUEL: i64 = 1 << 42;

struct Chain {
    name: &'static str,
    value: &'static str,
    level: &'static str,
    instructions: f64,
    x: u64,
}

const CHAINS: [Chain; 29] = [
    Chain { name: "i32.popcnt", value: "i32", level: "i32.popcnt", instructions: 1.0, x: 0xfedc_ba98 },
    Chain { name: "i64.popcnt", value: "i64", level: "i64.popcnt", instructions: 1.0, x: 0xfedc_ba98_7654_3210 },
    Chain { name: "i32.ctz", value: "i32", level: "i32.ctz", instructions: 1.0, x: 0x80 },
    Chain { name: "i64.ctz", value: "i64", level: "i64.ctz", instructions: 1.0, x: 0x80 },
    Chain { name: "i32.clz", value: "i32", level: "i32.clz", instructions: 1.0, x: 0x80 },
    Chain { name: "i64.clz", value: "i64", level: "i64.clz", instructions: 1.0, x: 0x80 },
    Chain { name: "i32.eqz", value: "i32", level: "i32.eqz", instructions: 1.0, x: 7 },
    Chain { name: "i32.extend8_s", value: "i32", level: "i32.extend8_s", instructions: 1.0, x: 0xfedc_ba98 },
    Chain { name: "i32.extend16_s", value: "i32", level: "i32.extend16_s", instructions: 1.0, x: 0xfedc_ba98 },
    Chain { name: "i64.extend8_s", value: "i64", level: "i64.extend8_s", instructions: 1.0, x: 0xfedc_ba98_7654_3210 },
    Chain { name: "i64.extend16_s", value: "i64", level: "i64.extend16_s", instructions: 1.0, x: 0xfedc_ba98_7654_3210 },
    Chain { name: "i64.extend32_s", value: "i64", level: "i64.extend32_s", instructions: 1.0, x: 0xfedc_ba98_7654_3210 },
    Chain { name: "i64.eqz + i64.extend_i32_u", value: "i64", level: "i64.eqz i64.extend_i32_u", instructions: 2.0, x: 7 },
    Chain { name: "i32.wrap_i64 + i64.extend_i32_s", value: "i64", level: "i32.wrap_i64 i64.extend_i32_s", instructions: 2.0, x: 0xfedc_ba98_7654_3210 },
    Chain { name: "i32.wrap_i64 + i64.extend_i32_u", value: "i64", level: "i32.wrap_i64 i64.extend_i32_u", instructions: 2.0, x: 0xfedc_ba98_7654_3210 },
    Chain { name: "i32.popcnt + i32.ctz", value: "i32", level: "i32.popcnt i32.ctz", instructions: 2.0, x: 0xfedc_ba98 },
    Chain { name: "i32.ctz + i32.clz", value: "i32", level: "i32.ctz i32.clz", instructions: 2.0, x: 0x80 },
    Chain { name: "i64.ctz + i64.clz", value: "i64", level: "i64.ctz i64.clz", instructions: 2.0, x: 0x80 },
    Chain { name: "i32.eqz + i32.extend8_s", value: "i32", level: "i32.eqz i32.extend8_s", instructions: 2.0, x: 7 },
    Chain { name: "i64.popcnt + i64.ctz", value: "i64", level: "i64.popcnt i64.ctz", instructions: 2.0, x: 0xfedc_ba98_7654_3210 },
    Chain { name: "i32.eqz + i32.clz", value: "i32", level: "i32.eqz i32.clz", instructions: 2.0, x: 7 },
    Chain { name: "i32.extend8_s + i32.clz", value: "i32", level: "i32.extend8_s i32.clz", instructions: 2.0, x: 0x80 },
    Chain { name: "i32.extend16_s + i32.clz", value: "i32", level: "i32.extend16_s i32.clz", instructions: 2.0, x: 0x80 },
    Chain { name: "i64.extend8_s + i64.clz", value: "i64", level: "i64.extend8_s i64.clz", instructions: 2.0, x: 0x80 },
    Chain { name: "i64.extend16_s + i64.clz", value: "i64", level: "i64.extend16_s i64.clz", instructions: 2.0, x: 0x80 },
    Chain { name: "i64.extend32_s + i64.clz", value: "i64", level: "i64.extend32_s i64.clz", instructions: 2.0, x: 0x80 },
    Chain { name: "i64.eqz + i64.extend_i32_u + i64.clz", value: "i64", level: "i64.eqz i64.extend_i32_u i64.clz", instructions: 3.0, x: 7 },
    Chain { name: "i32.wrap_i64 + i64.extend_i32_s + i64.clz", value: "i64", level: "i32.wrap_i64 i64.extend_i32_s i64.clz", instructions: 3.0, x: 0x80 },
    Chain { name: "i32.wrap_i64 + i64.extend_i32_u + i64.clz", value: "i64", level: "i32.wrap_i64 i64.extend_i32_u i64.clz", instructions: 3.0, x: 0x80 },
];

fn value_of(chain: &Chain) -> Val {
    match chain.value {
        "i32" => Val::I32(chain.x as u32 as i32),
        _ => Val::I64(chain.x as i64),
    }
}

fn runner(chain: &Chain, depth: usize) -> Runner {
    let levels = vec![chain.level; depth].join("\n      ");
    let wat = format!(
        r#"(module (memory (export "memory") 1 1)
  (func (export "chain") (param $n i32) (param $x {t}) (result {t})
    (loop $l
      local.get $x
      {levels}
      local.set $x
      (br_if $l (local.tee $n (i32.sub (local.get $n) (i32.const 1)))))
    local.get $x))"#,
        t = chain.value,
    );
    let bytes = wat::parse_str(&wat).unwrap_or_else(|e| panic!("{}: {e}", chain.name));
    let rewritten = rewrite_as(&bytes, Faults::default(), Mode::Logic).expect("rewrites");
    Runner::new(&rewritten.bytes, EngineFaults::default(), true).expect("instantiates")
}

fn run(runner: &mut Runner, chain: &Chain) -> (i64, u64) {
    let call = Call {
        export: "chain".into(),
        args: vec![Val::I32(ITERATIONS), value_of(chain)],
        fuel: GIVEN_FUEL,
        stack: 1 << 20,
        deadline: None,
    };
    let start = cpu_ns();
    let outcome = runner.call(&call).expect("runs");
    let spent = cpu_ns() - start;
    assert!(outcome.trap.is_none(), "{}: {:?}", chain.name, outcome.trap);
    let left = match runner.global(FUEL) {
        Some(Val::I64(left)) => left,
        other => panic!("{}: {other:?}", chain.name),
    };
    (GIVEN_FUEL - left, spent)
}

fn best(chain: &Chain, depth: usize) -> (i64, f64) {
    let mut r = runner(chain, depth);
    let mut fuel = 0;
    let mut least = u64::MAX;
    for _ in 0..RUNS {
        let (f, ns) = run(&mut r, chain);
        fuel = f;
        least = least.min(ns);
    }
    (fuel, least as f64)
}

fn load() -> String {
    let out = Command::new("sysctl").args(["-n", "vm.loadavg"]).output();
    match out {
        Ok(o) if o.status.success() => String::from_utf8_lossy(&o.stdout).trim().to_string(),
        _ => std::fs::read_to_string("/proc/loadavg").unwrap_or_default().trim().to_string(),
    }
}

fn model() -> String {
    Command::new("sysctl")
        .args(["-n", "hw.model"])
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default()
}

#[test]
fn probe_unary_integer_chains() {
    println!("PROBE-5408 model {} record {} load-start {}", model(), ns_per_fuel("app"), load());
    for chain in &CHAINS {
        let [(f16, t16), (f64_, t64)] = DEPTHS.map(|d| best(chain, d));
        let levels = f64::from(ITERATIONS) * (DEPTHS[1] - DEPTHS[0]) as f64;
        let ns_level = (t64 - t16) / levels;
        let fuel_level = (f64_ - f16) as f64 / levels;
        let ns_instr = ns_level / chain.instructions;
        let units_needed = (ns_level / 0.24).ceil();
        println!(
            "PROBE-5408 {:<36} ns/instr {:.3} ns/level {:.3} fuel/level {:.2} ns/unit {:.3} d16 ns/level {:.3} least-units/level@0.24 {} load {}",
            chain.name,
            ns_instr,
            ns_level,
            fuel_level,
            ns_level / fuel_level,
            t16 / (f64::from(ITERATIONS) * 16.0),
            units_needed,
            load()
        );
    }
}
