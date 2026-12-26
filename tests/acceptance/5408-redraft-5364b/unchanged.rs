use deep_canvas_sandbox::check::{check, operator, Limits};
use deep_canvas_sandbox::rewrite::{hash, rewrite_as, Faults, Mode, FUEL};
use deep_sandbox_wasmtime::{Call, Faults as EngineFaults, Runner, Val};
use serde_json::{json, Value};
use wasmparser::Operator;

const ID: &str = "#5408.6998cf51";
const PROGRAMS: u64 = 300;
const GIVEN_FUEL: i64 = 1 << 40;
const RECORDING: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/acceptance/5408-redraft-5364b/base.json");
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
        (self.below(1 << 20) as i64 - (1 << 19)) as f64 / 128.0
    }
}

fn statement(r: &mut Seeded) -> String {
    let c = r.below(1 << 20) as i64 - (1 << 19);
    let f = r.float();
    let o = r.below(0x7000) & !15;
    match r.below(32) {
        0 => format!("(local.set $a (i32.add (local.get $a) (i32.const {c})))"),
        1 => format!("(local.set $b (i64.sub (local.get $b) (i64.const {c})))"),
        2 => "(local.set $a (i32.add (local.get $a) (i32.clz (local.get $a))))".into(),
        3 => "(local.set $b (i64.xor (local.get $b) (i64.clz (local.get $b))))".into(),
        4 => "(local.set $a (i32.add (local.get $a) (i32.eqz (local.get $a))))".into(),
        5 => "(local.set $a (i32.xor (local.get $a) (i32.extend8_s (local.get $a))))".into(),
        6 => "(local.set $b (i64.add (local.get $b) (i64.extend16_s (i64.extend_i32_s (local.get $a)))))".into(),
        7 => "(local.set $b (i64.sub (local.get $b) (i64.extend32_s (i64.extend_i32_u (i32.wrap_i64 (local.get $b))))))".into(),
        8 => format!("(local.set $a (i32.mul (local.get $a) (i32.const {})))", c | 1),
        9 => format!("(local.set $b (i64.div_u (local.get $b) (i64.const {})))", r.below(1 << 16) + 2),
        10 => "(local.set $a (i32.rem_u (local.get $a) (i32.or (local.get $a) (i32.const 1))))".into(),
        11 => "(local.set $f (f64.add (local.get $f) (f64.convert_i32_u (local.get $a))))".into(),
        12 => "(local.set $b (i64.xor (local.get $b) (i64.trunc_sat_f64_s (local.get $f))))".into(),
        13 => format!("(local.set $f (f64.sub (local.get $f) (f64.const {f})))"),
        14 => format!("(local.set $s (f32.div (local.get $s) (f32.const {})))", if f == 0.0 { 1.5 } else { f }),
        15 => "(local.set $f (f64.sqrt (f64.abs (local.get $f))))".into(),
        16 => "(local.set $s (f32.trunc (f32.demote_f64 (local.get $f))))".into(),
        17 => format!("(v128.store offset={o} (i32.const 0) (i8x16.popcnt (v128.load offset={o} (i32.const 0))))"),
        18 => format!("(v128.store offset={o} (i32.const 0) (f64x2.add (v128.load offset={o} (i32.const 0)) (f64x2.splat (local.get $f))))"),
        19 => format!("(v128.store offset={o} (i32.const 0) (v128.bitselect (v128.load offset={o} (i32.const 0)) (i32x4.splat (local.get $a)) (v128.const i64x2 {c} -1)))"),
        20 => format!("(local.set $a (i32.add (local.get $a) (i8x16.bitmask (v128.load offset={o} (i32.const 0)))))"),
        21 => format!("(local.set $a (i32.add (local.get $a) (i16x8.extract_lane_s 5 (i16x8.sub_sat_u (i16x8.splat (local.get $a)) (i16x8.splat (i32.const {c}))))))"),
        22 => format!("(i32.store offset={o} (i32.and (local.get $a) (i32.const 0x7ffc)) (local.get $a))"),
        23 => format!("(local.set $b (i64.add (local.get $b) (i64.load32_s offset={o} (i32.and (local.get $a) (i32.const 0x7ffc)))))"),
        24 => format!("(memory.fill (i32.const {o}) (local.get $a) (i32.const {}))", r.below(0x2000)),
        25 => format!("(memory.copy (i32.const {o}) (i32.const {}) (i32.const {}))", r.below(0x7000), r.below(0x2000)),
        26 => "(local.set $a (call $h0 (local.get $a)))".into(),
        27 => "(local.set $a (call_indirect (type $t) (local.get $a) (i32.and (local.get $a) (i32.const 1))))".into(),
        28 => format!("(if (i32.and (local.get $a) (i32.const 2)) (then (local.set $b (i64.rotl (local.get $b) (i64.const {})))) (else (local.set $f (f64.neg (local.get $f)))))", r.below(64)),
        29 => "(block $x (block $y (br_table $x $y $x (i32.and (local.get $a) (i32.const 3)))) (local.set $a (i32.shr_s (local.get $a) (i32.const 3))))".into(),
        30 => format!("(local.set $a (i32.add (local.get $a) (i64.gt_s (local.get $b) (i64.const {c}))))"),
        _ => format!("(local.set $b (select (local.get $b) (i64.const {c}) (i32.and (local.get $a) (i32.const 64))))"),
    }
}

fn seeded_program(seed: u64) -> String {
    let mut r = Seeded(seed.wrapping_mul(0x8ebc_6af0_9c88_c6e3) | 1);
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
  (func $h0 (type $t) (i32.or (local.get 0) (i32.const 0x100)))
  (func $h1 (type $t) (i32.sub (i32.const 0) (local.get 0)))
  (func $body (param $seed i64) (result i32) (local $a i32) (local $b i64) (local $n i32) (local $f f64) (local $s f32)
    (local.set $a (i32.wrap_i64 (i64.shr_u (local.get $seed) (i64.const 3))))
    (local.set $b (local.get $seed))
    (local.set $f (f64.const {f}))
    (local.set $s (f32.const {s}))
    (local.set $n (i32.const {iterations}))
    (loop $l
      (v128.store (i32.const 0x8000) (i32x4.add (v128.load (i32.const 0x8000)) (i32x4.splat (local.get $n))))
      {}
      (br_if $l (local.tee $n (i32.sub (local.get $n) (i32.const 1)))))
    (i32.add (i32.add (local.get $a) (i32.wrap_i64 (local.get $b))) (i32.load (i32.const 0x8004))))
  (func (export "gen") (param $seed i64) (result i32) (call $body (local.get $seed)))
  (func (export "init") (param i64))
  (func (export "step") (param $seed i64) (drop (call $body (local.get $seed)))))"#,
        body.join("\n      ")
    )
}

fn popcnt_or_ctz(op: &Operator<'_>) -> bool {
    matches!(op, Operator::I32Popcnt | Operator::I64Popcnt | Operator::I32Ctz | Operator::I64Ctz)
}

fn instructions_in(bytes: &[u8]) -> Vec<(String, bool)> {
    let mut found = Vec::new();
    for payload in wasmparser::Parser::new(0).parse_all(bytes) {
        if let Ok(wasmparser::Payload::CodeSectionEntry(body)) = payload {
            let mut ops = body.get_operators_reader().expect("a function's operators");
            while !ops.eof() {
                let op = ops.read().expect("an operator");
                found.push((operator(&op).1, popcnt_or_ctz(&op)));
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
fn criterion_6998cf51_every_seeded_program_without_popcnt_or_ctz_rewrites_to_the_bytes_and_is_charged_the_fuel_recorded_at_adr_0107s_units() {
    let mut now = Vec::new();
    for seed in 0..PROGRAMS {
        let bytes = wat::parse_str(seeded_program(seed)).unwrap_or_else(|e| panic!("{ID}: seeded program {seed} assembles: {e}"));
        let found = instructions_in(&bytes);
        let charged: Vec<&String> = found.iter().filter(|(_, charged)| *charged).map(|(name, _)| name).collect();
        assert!(charged.is_empty(), "{ID}: seeded program {seed} holds no i32.popcnt, i64.popcnt, i32.ctz or i64.ctz, found {charged:?}");
        assert!(found.iter().any(|(name, _)| name == "i32x4.add"), "{ID}: seeded program {seed} holds i32x4.add, which the rewrite charges by its own class");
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
        "{ID}: {} of {PROGRAMS} programs without i32.popcnt, i64.popcnt, i32.ctz or i64.ctz rewrite to other bytes or are charged other fuel than recorded at {}, a base with ADR 0107's units:\n  {}",
        differ.len(),
        base["commit"],
        differ.iter().take(10).cloned().collect::<Vec<_>>().join("\n  ")
    );
}
