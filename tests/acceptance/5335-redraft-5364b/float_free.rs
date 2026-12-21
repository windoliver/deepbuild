use deep_canvas_sandbox::check::{check, operator, Limits};
use deep_canvas_sandbox::rewrite::{hash, rewrite_as, Faults, Mode, FUEL};
use deep_sandbox_wasmtime::{Call, Faults as EngineFaults, Runner, Val};
use serde_json::{json, Value};

const ID: &str = "#5335.c99400df";
const PROGRAMS: u64 = 300;
const GIVEN_FUEL: i64 = 1 << 40;
const RECORDING: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/acceptance/5335-redraft-5364b/base.json");
const PRINT: &str = "DEEP_5364B_RECORD";

struct Seeded(u64);

impl Seeded {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
    fn below(&mut self, n: u64) -> u64 {
        self.next() % n
    }
}

fn statement(r: &mut Seeded) -> String {
    let c = r.below(1 << 20) as i64 - (1 << 19);
    let o = r.below(0x7000) & !15;
    match r.below(24) {
        0 => format!("(local.set $a (i32.sub (local.get $a) (i32.const {c})))"),
        1 => format!("(local.set $b (i64.add (local.get $b) (i64.const {c})))"),
        2 => format!("(local.set $a (i32.mul (local.get $a) (i32.const {})))", c | 1),
        3 => format!("(local.set $b (i64.mul (local.get $b) (i64.const {c})))"),
        4 => "(local.set $a (i32.div_u (local.get $a) (i32.or (local.get $a) (i32.const 1))))".into(),
        5 => format!("(local.set $b (i64.div_s (local.get $b) (i64.const {})))", r.below(1000) + 2),
        6 => "(local.set $a (i32.rem_s (local.get $a) (i32.const 977)))".into(),
        7 => format!("(local.set $b (i64.rem_u (local.get $b) (i64.const {})))", r.below(1 << 30) + 1),
        8 => "(local.set $a (i32.add (local.get $a) (i32.popcnt (local.get $a))))".into(),
        9 => "(local.set $b (i64.xor (local.get $b) (i64.ctz (local.get $b))))".into(),
        10 => "(local.set $a (i32.xor (local.get $a) (i32.clz (local.get $a))))".into(),
        11 => format!("(local.set $b (i64.rotl (local.get $b) (i64.const {})))", r.below(64)),
        12 => format!("(i64.store offset={o} (i32.and (local.get $a) (i32.const 0x7ff8)) (local.get $b))"),
        13 => format!("(local.set $a (i32.add (local.get $a) (i32.load16_u offset={o} (i32.and (local.get $a) (i32.const 0x7ffe)))))"),
        14 => format!("(memory.fill (i32.const {o}) (local.get $a) (i32.const {}))", r.below(0x2000)),
        15 => format!("(memory.copy (i32.const {o}) (i32.const {}) (i32.const {}))", r.below(0x7000), r.below(0x2000)),
        16 => format!("(if (i32.lt_s (local.get $a) (i32.const {c})) (then (local.set $a (i32.shr_s (local.get $a) (i32.const 2)))) (else (local.set $b (i64.shl (local.get $b) (i64.const 1)))))"),
        17 => "(local.set $a (call $h0 (local.get $a)))".into(),
        18 => "(local.set $a (call_indirect (type $t) (local.get $a) (i32.and (local.get $a) (i32.const 1))))".into(),
        19 => "(block $x (block $y (br_table $x $y $x (i32.and (local.get $a) (i32.const 3)))) (local.set $a (i32.eqz (local.get $a))))".into(),
        20 => format!("(v128.store offset={o} (i32.const 0) (i16x8.add_sat_s (v128.load offset={o} (i32.const 0)) (i16x8.splat (local.get $a))))"),
        21 => format!("(local.set $a (i32.add (local.get $a) (i32x4.extract_lane 2 (i32x4.mul (i32x4.splat (local.get $a)) (i32x4.splat (i32.const {c}))))))"),
        22 => "(local.set $b (i64.add (local.get $b) (i64.extend_i32_s (i32.extend8_s (local.get $a)))))".into(),
        _ => format!("(local.set $a (select (local.get $a) (i32.wrap_i64 (local.get $b)) (i32.ge_u (local.get $a) (i32.const {}))))", r.below(1 << 20)),
    }
}

fn seeded_program(seed: u64) -> String {
    let mut r = Seeded(seed.wrapping_mul(0xd1b5_4a32_d192_ed03) | 1);
    let iterations = 1 + r.below(48);
    let divisor = r.below(50) + 3;
    let body: Vec<String> = (0..1 + r.below(10)).map(|_| statement(&mut r)).collect();
    format!(
        r#"(module
  (type $t (func (param i32) (result i32)))
  (memory (export "memory") 1 1)
  (table 2 2 funcref)
  (elem (i32.const 0) $h0 $h1)
  (global (export "params_at") i32 (i32.const 0))
  (global (export "assets_at") i32 (i32.const 0))
  (global (export "out_at") i32 (i32.const 0))
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 1024))
  (func $h0 (type $t) (i32.xor (local.get 0) (i32.const 0x55)))
  (func $h1 (type $t) (i32.rotr (local.get 0) (i32.const 7)))
  (func $body (param $seed i64) (result i32) (local $a i32) (local $b i64) (local $n i32)
    (local.set $a (i32.wrap_i64 (i64.shr_u (local.get $seed) (i64.const 7))))
    (local.set $b (local.get $seed))
    (local.set $n (i32.const {iterations}))
    (loop $l
      (local.set $b (i64.add (i64.div_s (local.get $b) (i64.const {divisor})) (i64.extend_i32_u (local.get $n))))
      {}
      (br_if $l (local.tee $n (i32.sub (local.get $n) (i32.const 1)))))
    (i32.add (local.get $a) (i32.wrap_i64 (local.get $b))))
  (func (export "gen") (param $seed i64) (result i32) (call $body (local.get $seed)))
  (func (export "init") (param i64))
  (func (export "step") (param $seed i64) (drop (call $body (local.get $seed)))))"#,
        body.join("\n      ")
    )
}

fn instruction_names_in(bytes: &[u8]) -> Vec<String> {
    let mut found = Vec::new();
    for payload in wasmparser::Parser::new(0).parse_all(bytes) {
        if let Ok(wasmparser::Payload::CodeSectionEntry(body)) = payload {
            let mut ops = body.get_operators_reader().expect("a function's operators");
            while !ops.eof() {
                found.push(operator(&ops.read().expect("an operator")).1);
            }
        }
    }
    found
}

fn rewritten_and_charged(bytes: &[u8], mode: Mode, export: &str, seed: u64) -> Value {
    let rewritten = rewrite_as(bytes, Faults::default(), mode).unwrap_or_else(|e| panic!("{ID}: seeded program {seed} rewrites as {mode:?}: {e}"));
    let mut runner = Runner::new(&rewritten.bytes, EngineFaults::default(), true)
        .unwrap_or_else(|e| panic!("{ID}: the runner instantiates seeded program {seed} rewritten as {mode:?}: {e}"));
    let outcome = runner
        .call(&Call { export: export.into(), args: vec![Val::I64(seed as i64)], fuel: GIVEN_FUEL, stack: 1 << 20, deadline: None })
        .unwrap_or_else(|e| panic!("{ID}: seeded program {seed} runs {export} rewritten as {mode:?}: {e}"));
    assert!(outcome.trap.is_none(), "{ID}: seeded program {seed} runs {export} rewritten as {mode:?} without a trap: {:?}", outcome.trap);
    let left = match runner.global(FUEL) {
        Some(Val::I64(left)) => left,
        other => panic!("{ID}: seeded program {seed} rewritten as {mode:?} holds its fuel in {FUEL}: {other:?}"),
    };
    json!({"rewritten": rewritten.hash, "fuel": GIVEN_FUEL - left})
}

fn recording_at_the_base() -> Value {
    let text = std::fs::read_to_string(RECORDING).unwrap_or_else(|e| panic!("BLOCKED: {ID}: the recording {RECORDING} reads: {e}"));
    serde_json::from_str(&text).unwrap_or_else(|e| panic!("BLOCKED: {ID}: the recording is JSON: {e}"))
}

#[test]
fn c99400df_every_seeded_program_without_a_float_instruction_rewrites_to_the_bytes_and_is_charged_the_fuel_recorded_at_adr_0107s_units() {
    let mut now = Vec::new();
    for seed in 0..PROGRAMS {
        let bytes = wat::parse_str(seeded_program(seed)).unwrap_or_else(|e| panic!("{ID}: seeded program {seed} assembles: {e}"));
        let names = instruction_names_in(&bytes);
        let floats: Vec<&String> = names.iter().filter(|n| n.contains("f32") || n.contains("f64")).collect();
        assert!(floats.is_empty(), "{ID}: seeded program {seed} holds no float instruction, found {floats:?}");
        assert!(
            names.iter().any(|n| n == "i64.div_s"),
            "{ID}: seeded program {seed} holds an integer divide, which the rewrite charges by its own class"
        );
        check(&bytes, &Limits::default()).unwrap_or_else(|r| panic!("{ID}: the subset admits seeded program {seed}: {r:?}"));
        now.push(json!({
            "seed": seed,
            "program": hash(&bytes),
            "provider": rewritten_and_charged(&bytes, Mode::Plain, "gen", seed),
            "logic": rewritten_and_charged(&bytes, Mode::Logic, "step", seed),
        }));
    }
    if std::env::var_os(PRINT).is_some() {
        println!("RECORDING {}", json!({"programs": now}));
    }
    let base = recording_at_the_base();
    let recorded = base["programs"].as_array().unwrap_or_else(|| panic!("BLOCKED: {ID}: the recording lists its programs"));
    assert_eq!(recorded.len(), now.len(), "{ID}: the recording holds each seeded program");
    let differ: Vec<String> = recorded
        .iter()
        .zip(&now)
        .filter(|(b, n)| b != n)
        .map(|(b, n)| format!("seeded program {}: recorded {b}, now {n}", n["seed"]))
        .collect();
    assert!(
        differ.is_empty(),
        "{ID}: {} of {PROGRAMS} programs without a float instruction rewrite to other bytes or are charged other fuel than recorded at {}, a base with ADR 0107's units:\n  {}",
        differ.len(),
        base["commit"],
        differ.iter().take(10).cloned().collect::<Vec<_>>().join("\n  ")
    );
}
