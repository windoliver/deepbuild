use deep_canvas_sandbox::check::{check, operator, Limits};
use deep_canvas_sandbox::rewrite::{hash, rewrite_as, Faults, Mode, FUEL};
use deep_sandbox_wasmtime::{Call, Faults as EngineFaults, Runner, Val};
use serde_json::{json, Value};
use wasmparser::Operator;

const ID: &str = "#5367.3f970547";
const PROGRAMS: u64 = 300;
const GIVEN_FUEL: i64 = 1 << 40;
const RECORDING: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/acceptance/5367-redraft-5364b/base.json");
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
    fn float(&mut self) -> f64 {
        (self.below(1 << 20) as i64 - (1 << 19)) as f64 / 256.0
    }
}

fn statement(r: &mut Seeded) -> String {
    let c = r.below(1 << 20) as i64 - (1 << 19);
    let f = r.float();
    let o = r.below(0x7000) & !15;
    match r.below(28) {
        0 => format!("(local.set $a (i32.add (local.get $a) (i32.const {c})))"),
        1 => format!("(local.set $b (i64.sub (local.get $b) (i64.const {c})))"),
        2 => "(local.set $b (i64.add (local.get $b) (i64.popcnt (local.get $b))))".into(),
        3 => "(local.set $a (i32.xor (local.get $a) (i32.ctz (local.get $a))))".into(),
        4 => "(local.set $b (i64.sub (local.get $b) (i64.ctz (local.get $b))))".into(),
        5 => "(local.set $a (i32.add (local.get $a) (i32.clz (local.get $a))))".into(),
        6 => format!("(local.set $b (i64.rotr (local.get $b) (i64.const {})))", r.below(64)),
        7 => format!("(local.set $a (i32.and (local.get $a) (i32.shl (local.get $a) (i32.const {}))))", r.below(32)),
        8 => "(local.set $b (i64.xor (local.get $b) (i64.extend_i32_u (i32.wrap_i64 (i64.shr_s (local.get $b) (i64.const 5))))))".into(),
        9 => "(local.set $a (i32.add (local.get $a) (i32.extend16_s (local.get $a))))".into(),
        10 => format!("(local.set $f (f64.add (local.get $f) (f64.const {f})))"),
        11 => format!("(local.set $s (f32.mul (local.get $s) (f32.const {})))", f / 4096.0),
        12 => format!("(local.set $f (f64.div (local.get $f) (f64.const {})))", if f == 0.0 { 2.5 } else { f }),
        13 => "(local.set $s (f32.sqrt (f32.abs (local.get $s))))".into(),
        14 => "(local.set $f (f64.promote_f32 (f32.floor (local.get $s))))".into(),
        15 => format!("(local.set $a (i32.add (local.get $a) (f32.lt (local.get $s) (f32.const {f}))))"),
        16 => format!("(f64.store offset={o} (i32.and (local.get $a) (i32.const 0x7ff8)) (local.get $f))"),
        17 => format!("(local.set $b (i64.add (local.get $b) (i64.load offset={o} (i32.and (local.get $a) (i32.const 0x7ff8)))))"),
        18 => format!("(memory.fill (i32.const {o}) (local.get $a) (i32.const {}))", r.below(0x2000)),
        19 => format!("(memory.copy (i32.const {o}) (i32.const {}) (i32.const {}))", r.below(0x7000), r.below(0x2000)),
        20 => format!("(v128.store offset={o} (i32.const 0) (f32x4.mul (v128.load offset={o} (i32.const 0)) (f32x4.splat (local.get $s))))"),
        21 => format!("(local.set $a (i32.add (local.get $a) (i32x4.extract_lane 3 (i32x4.mul (i32x4.splat (local.get $a)) (i32x4.splat (i32.const {c}))))))"),
        22 => format!("(v128.store offset={o} (i32.const 0) (f32x4.convert_i32x4_s (i32x4.splat (local.get $a))))"),
        23 => "(local.set $a (call $h0 (local.get $a)))".into(),
        24 => "(local.set $a (call_indirect (type $t) (local.get $a) (i32.and (local.get $a) (i32.const 1))))".into(),
        25 => format!("(if (i32.and (local.get $a) (i32.const 16)) (then (local.set $s (f32.neg (local.get $s)))) (else (local.set $a (i32.or (local.get $a) (i32.const {c})))))"),
        26 => "(block $x (block $y (br_table $x $y $x (i32.and (local.get $a) (i32.const 3)))) (local.set $a (i64.eqz (local.get $b))))".into(),
        _ => format!("(local.set $s (select (local.get $s) (f32.const {f}) (i32.and (local.get $a) (i32.const 32))))"),
    }
}

fn seeded_program(seed: u64) -> String {
    let mut r = Seeded(seed.wrapping_mul(0xe703_7ed1_a0b4_28db) | 1);
    let iterations = 1 + r.below(48);
    let f = r.float();
    let s = r.float();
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
  (func $h0 (type $t) (i32.add (local.get 0) (i32.const 13)))
  (func $h1 (type $t) (i32.xor (local.get 0) (i32.shr_u (local.get 0) (i32.const 3))))
  (func $body (param $seed i64) (result i32) (local $a i32) (local $b i64) (local $n i32) (local $f f64) (local $s f32)
    (i64.store (i32.const 0xfff0) (local.get $seed))
    (local.set $a (i32.load (i32.const 0xfff4)))
    (local.set $b (local.get $seed))
    (local.set $f (f64.const {f}))
    (local.set $s (f32.const {s}))
    (local.set $n (i32.const {iterations}))
    (loop $l
      (local.set $a (i32.add (local.get $a) (i32.popcnt (i32.xor (local.get $a) (local.get $n)))))
      {}
      (br_if $l (local.tee $n (i32.sub (local.get $n) (i32.const 1)))))
    (i64.store (i32.const 0xfff0) (local.get $b))
    (i32.xor (local.get $a) (i32.load (i32.const 0xfff0))))
  (func (export "gen") (param $seed i64) (result i32) (call $body (local.get $seed)))
  (func (export "init") (param i64))
  (func (export "step") (param $seed i64) (drop (call $body (local.get $seed)))))"#,
        body.join("\n      ")
    )
}

fn charged_by_adr_0096(op: &Operator<'_>) -> bool {
    use Operator::*;
    matches!(
        op,
        I32Mul | I64Mul | I32DivS | I32DivU | I64DivS | I64DivU | I32RemS | I32RemU | I64RemS | I64RemU
            | I32TruncF32S | I32TruncF32U | I32TruncF64S | I32TruncF64U | I64TruncF32S | I64TruncF32U | I64TruncF64S | I64TruncF64U
            | I32TruncSatF32S | I32TruncSatF32U | I32TruncSatF64S | I32TruncSatF64U | I64TruncSatF32S | I64TruncSatF32U
            | I64TruncSatF64S | I64TruncSatF64U | F32ConvertI32S | F32ConvertI32U | F32ConvertI64S | F32ConvertI64U
            | F64ConvertI32S | F64ConvertI32U | F64ConvertI64S | F64ConvertI64U | I32ReinterpretF32 | I64ReinterpretF64
            | F32ReinterpretI32 | F64ReinterpretI64
    )
}

fn instructions_in(bytes: &[u8]) -> Vec<(String, bool)> {
    let mut found = Vec::new();
    for payload in wasmparser::Parser::new(0).parse_all(bytes) {
        if let Ok(wasmparser::Payload::CodeSectionEntry(body)) = payload {
            let mut ops = body.get_operators_reader().expect("a function's operators");
            while !ops.eof() {
                let op = ops.read().expect("an operator");
                found.push((operator(&op).1, charged_by_adr_0096(&op)));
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
fn criterion_3f970547_every_seeded_program_without_an_integer_multiply_divide_remainder_or_conversion_rewrites_to_the_bytes_and_is_charged_the_fuel_recorded_at_adr_0107s_units() {
    let mut now = Vec::new();
    for seed in 0..PROGRAMS {
        let bytes = wat::parse_str(seeded_program(seed)).unwrap_or_else(|e| panic!("{ID}: seeded program {seed} assembles: {e}"));
        let found = instructions_in(&bytes);
        let charged: Vec<&String> = found.iter().filter(|(_, charged)| *charged).map(|(name, _)| name).collect();
        assert!(charged.is_empty(), "{ID}: seeded program {seed} holds no integer multiply, divide, remainder or integer-float conversion, found {charged:?}");
        assert!(found.iter().any(|(name, _)| name == "i32.popcnt"), "{ID}: seeded program {seed} holds i32.popcnt, which the rewrite charges by its own class");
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
        "{ID}: {} of {PROGRAMS} programs without an integer multiply, divide, remainder or integer-float conversion rewrite to other bytes or are charged other fuel than recorded at {}, a base with ADR 0107's units:\n  {}",
        differ.len(),
        base["commit"],
        differ.iter().take(10).cloned().collect::<Vec<_>>().join("\n  ")
    );
}
