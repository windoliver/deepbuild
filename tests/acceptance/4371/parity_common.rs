#![allow(dead_code)]

use deep_canvas_sandbox::rewrite::{rewrite_as, Faults as RewriteFaults, Mode, FUEL, PAGES, TRAP};
use deep_sandbox_wasmtime::{Call, Faults, Runner, Tier, Val};

use crate::common::*;

pub const ID: &str = "#4371.e96985ed";

pub const PROVIDERS_238: [&str; 16] = [
    "pass_subset.wat",
    "nan.wat",
    "table_call.wat",
    "fuel_loop.wat",
    "fuel_fill.wat",
    "stack_small.wat",
    "stack_large.wat",
    "trap_bounds.wat",
    "trap_call.wat",
    "trap_conversion.wat",
    "trap_divide.wat",
    "trap_grow.wat",
    "trap_overflow.wat",
    "trap_unreachable.wat",
    "table_65536.wat",
    "grid_validator.wat",
];

pub const NAN_PAYLOADS: &str = r#"(module
  (memory (export "memory") 1 1)
  (global (export "params_at") i32 (i32.const 61440))
  (global (export "assets_at") i32 (i32.const 62464))
  (global (export "out_at") i32 (i32.const 63488))
  (data (i32.const 256) "\01\00\00\00\00\00\f8\ff" "\00\00\00\00\00\00\f8\7f" "\01\00\c0\ff")
  (func (export "gen") (param $seed i64) (result i32)
    (f64.store (i32.const 0) (f64.add (f64.load (i32.const 256)) (f64.const 1)))
    (f64.store (i32.const 8) (f64.neg (f64.load (i32.const 264))))
    (f32.store (i32.const 16) (f32.mul (f32.load (i32.const 272)) (f32.const 2)))
    (f32.store (i32.const 20) (f32.neg (f32.demote_f64 (f64.load (i32.const 264)))))
    (i32.const 0)))"#;

pub const LOGIC_STEPS: i64 = 120;

pub const LOGIC_PROGRAM: &str = r#"(module (memory (export "memory") 4 4)
  (global (export "reads_at") i32 (i32.const 0)) (global (export "writes_at") i32 (i32.const 1024))
  (global $g (mut i64) (i64.const 1))
  (global $x (mut f64) (f64.const -1))
  (func (export "init") (param i64))
  (func (export "step") (param $k i64)
    (global.set $g (i64.add (i64.mul (global.get $g) (i64.const 6364136223846793005)) (local.get $k)))
    (global.set $x (f64.add (global.get $x) (f64.sqrt (f64.convert_i64_s (i64.sub (i64.rem_s (global.get $g) (i64.const 7)) (i64.const 3))))))
    (f64.store (i32.const 1024) (global.get $x))
    (f64.store (i32.const 1032) (f64.neg (global.get $x)))
    (i64.store (i32.add (i32.const 2048) (i32.mul (i32.wrap_i64 (i64.rem_u (local.get $k) (i64.const 64))) (i32.const 8))) (global.get $g))
    (i32.store (i32.mul (i32.wrap_i64 (i64.rem_u (global.get $g) (i64.const 4))) (i32.const 65536)) (i32.wrap_i64 (local.get $k)))
    (memory.fill (i32.add (i32.const 131072) (i32.wrap_i64 (i64.rem_u (local.get $k) (i64.const 1000)))) (i32.wrap_i64 (local.get $k)) (i32.const 40))))"#;

#[derive(Debug, PartialEq)]
pub struct Left {
    pub results: String,
    pub trap: Option<(String, u32, u32)>,
    pub fuel: String,
    pub code: String,
    pub memory: Vec<u8>,
}

fn val_text(v: Option<Val>) -> String {
    match v {
        Some(Val::I32(x)) => format!("i32 {x}"),
        Some(Val::I64(x)) => format!("i64 {x}"),
        Some(Val::F32(x)) => format!("f32 {x:#x}"),
        Some(Val::F64(x)) => format!("f64 {x:#x}"),
        Some(_) => "another value".into(),
        None => "none".into(),
    }
}

fn left_after(runner: &mut Runner, call: &Call) -> Left {
    match runner.call(call) {
        Ok(out) => Left {
            results: out.results.iter().cloned().map(Some).map(val_text).collect::<Vec<_>>().join(", "),
            trap: out.trap.map(|t| (t.kind, t.function, t.offset)),
            fuel: val_text(runner.global(FUEL)),
            code: val_text(runner.global(TRAP)),
            memory: runner.memory("memory").unwrap_or(&[]).to_vec(),
        },
        Err(e) => Left { results: format!("the call failed: {e}"), trap: None, fuel: String::new(), code: String::new(), memory: Vec::new() },
    }
}

fn runner_on(bytes: &[u8], faults: Faults, written: bool, tier: Tier) -> Result<Runner, String> {
    Runner::tiered(bytes, None, faults, written, tier)
}

pub fn provider_run(rewritten: &[u8], faults: Faults, written: bool, tier: Tier) -> Left {
    let mut runner = match runner_on(rewritten, faults, written, tier) {
        Ok(r) => r,
        Err(e) => return Left { results: format!("no runner: {e}"), trap: None, fuel: String::new(), code: String::new(), memory: Vec::new() },
    };
    if runner.exports("validate") {
        let input = fixture_238("grid_twin.bin");
        let at = match runner.global("in_at") {
            Some(Val::I32(a)) => a as usize,
            _ => 1024,
        };
        runner.write("memory", at, &input).unwrap_or_else(|e| panic!("{ID}: the validator's input is written: {e}"));
        let call = Call { export: "validate".into(), args: vec![Val::I64(input.len() as i64)], ..gen_call(0, 10_000_000) };
        return left_after(&mut runner, &call);
    }
    left_after(&mut runner, &gen_call(0, 10_000_000))
}

fn first_difference(a: &Left, b: &Left) -> String {
    if a.results != b.results {
        return format!("results {} against {}", a.results, b.results);
    }
    if a.trap != b.trap {
        return format!("trap {:?} against {:?}", a.trap, b.trap);
    }
    if a.fuel != b.fuel {
        return format!("fuel left {} against {}", a.fuel, b.fuel);
    }
    if a.code != b.code {
        return format!("trap code {} against {}", a.code, b.code);
    }
    let at = a.memory.iter().zip(&b.memory).position(|(x, y)| x != y);
    format!("memory of {} against {} bytes, first differing at byte {at:?}", a.memory.len(), b.memory.len())
}

pub fn provider_differences(names: &[&str], extra: &[(&str, &str)], fast_faults: Faults) -> Vec<String> {
    let mut programs: Vec<(String, Vec<u8>)> = names
        .iter()
        .map(|n| {
            let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tests/acceptance/238/fixtures").join(n);
            let text = std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{} reads: {e}", path.display()));
            (n.to_string(), assembled(&text))
        })
        .collect();
    programs.extend(extra.iter().map(|(n, t)| (n.to_string(), assembled(t))));
    let mut problems = Vec::new();
    for (name, bytes) in programs {
        let rewritten = rewritten(&bytes);
        for written in [true, false] {
            let optimized = provider_run(&rewritten, Faults::default(), written, Tier::Optimized);
            let fast = provider_run(&rewritten, fast_faults, written, Tier::Fast);
            if optimized.results.starts_with("no runner") || optimized.results.starts_with("the call failed") {
                problems.push(format!("{name}: the optimized tier didn't run it: {}", optimized.results));
            }
            if fast != optimized {
                let offsets = if written { "offsets as written" } else { "offsets in the rewritten program" };
                problems.push(format!("{name} ({offsets}): the fast tier left {}", first_difference(&fast, &optimized)));
            }
        }
    }
    problems
}

pub fn logic_step_differences(fast_faults: Faults) -> Vec<String> {
    let bytes = rewrite_as(&assembled(LOGIC_PROGRAM), RewriteFaults::default(), Mode::Logic)
        .unwrap_or_else(|e| panic!("{ID}: the logic program is rewritten: {e}"))
        .bytes;
    let mut optimized = runner_on(&bytes, Faults::default(), true, Tier::Optimized).unwrap_or_else(|e| panic!("{ID}: the optimized runner: {e}"));
    let mut fast = runner_on(&bytes, fast_faults, true, Tier::Fast).unwrap_or_else(|e| panic!("{ID}: the fast runner: {e}"));
    let init = Call { export: "init".into(), args: vec![Val::I64(4371)], ..gen_call(0, 1_000_000) };
    let mut problems = Vec::new();
    let (a, b) = (left_after(&mut optimized, &init), left_after(&mut fast, &init));
    if a != b {
        problems.push(format!("init: the fast tier left {}", first_difference(&b, &a)));
    }
    for k in 0..LOGIC_STEPS {
        for r in [&mut optimized, &mut fast] {
            r.set(&format!("{PAGES}0"), Val::I64(0)).unwrap_or_else(|e| panic!("{ID}: the page bitmap is cleared: {e}"));
        }
        let step = Call { export: "step".into(), args: vec![Val::I64(k)], ..gen_call(0, 1_000_000) };
        let (a, b) = (left_after(&mut optimized, &step), left_after(&mut fast, &step));
        let (pa, pb) = (val_text(optimized.global(&format!("{PAGES}0"))), val_text(fast.global(&format!("{PAGES}0"))));
        if a.trap.is_some() {
            problems.push(format!("step {k}: the optimized tier trapped {:?}", a.trap));
        }
        if a != b {
            problems.push(format!("step {k}: the fast tier left {}", first_difference(&b, &a)));
        } else if pa != pb {
            problems.push(format!("step {k}: the fast tier marked pages {pb} against {pa}"));
        }
        if problems.len() > 3 {
            break;
        }
    }
    problems
}
