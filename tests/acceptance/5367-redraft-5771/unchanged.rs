use deep_canvas_sandbox::check::{check, operator, Limits};
use deep_canvas_sandbox::rewrite::{hash, rewrite_as, Faults, Mode, FUEL};
use deep_sandbox_wasmtime::{Call, Faults as EngineFaults, Runner, Val};
use serde_json::{json, Value};
use wasmparser::Operator;

const ID: &str = "#5367.3f970547";
const PROGRAMS: u64 = 300;
const GIVEN_FUEL: i64 = 1 << 40;
const RECORDING: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/acceptance/5367-redraft-5771/base.json");
const PRINT: &str = "DEEP_57715771RECORD";
const AT: &str = "(i32.add (i32.const 32768) (i32.and (local.get $a) (i32.const 16368)))";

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

fn kinds(r: &mut Seeded) -> Vec<String> {
    let c = r.below(1 << 20) as i64 - (1 << 19);
    let f = r.float();
    let o = r.below(0x7000);
    let from = r.below(0x7000);
    let n = r.below(0x2000);
    let shift = r.below(64);
    let lane = r.below(8);
    let d = if f == 0.0 { 1.5 } else { f };
    vec![
        format!("(local.set $a (i32.add (local.get $a) (i32.const {c})))"),
        format!("(local.set $b (i64.sub (local.get $b) (i64.const {c})))"),
        "(local.set $a (i32.add (local.get $a) (i32.clz (local.get $a))))".into(),
        "(local.set $b (i64.xor (local.get $b) (i64.clz (local.get $b))))".into(),
        "(local.set $a (i32.or (local.get $a) (i32.eqz (local.get $a))))".into(),
        "(local.set $a (i32.xor (local.get $a) (i32.extend8_s (local.get $a))))".into(),
        "(local.set $b (i64.add (local.get $b) (i64.extend16_s (i64.extend_i32_s (local.get $a)))))".into(),
        format!("(local.set $a (i32.add (local.get $a) (i64.gt_s (local.get $b) (i64.const {c}))))"),
        format!("(local.set $b (select (local.get $b) (i64.const {c}) (i32.and (local.get $a) (i32.const 64))))"),
        "(global.set $g (i64.add (global.get $g) (local.get $b))) (local.set $b (i64.xor (local.get $b) (global.get $g)))".into(),
        "(local.set $a (call $h0 (local.get $a)))".into(),
        "(local.set $a (i32.add (local.get $a) (i32.popcnt (local.get $a))))".into(),
        "(local.set $b (i64.add (local.get $b) (i64.ctz (local.get $b))))".into(),
        "(local.set $v (i8x16.popcnt (local.get $v)))".into(),
        "(local.set $a (call_indirect (type $t) (local.get $a) (i32.and (local.get $a) (i32.const 1))))".into(),
        "(block $x (block $y (br_table $x $y $x (i32.and (local.get $a) (i32.const 3)))) (local.set $a (i32.shr_s (local.get $a) (i32.const 3))))".into(),
        format!("(memory.fill (i32.const {o}) (local.get $a) (i32.const {n}))"),
        format!("(memory.copy (i32.const {o}) (i32.const {from}) (i32.const {n}))"),
        format!("(local.set $f (f64.sub (local.get $f) (f64.const {f})))"),
        format!("(local.set $s (f32.div (local.get $s) (f32.const {d})))"),
        "(local.set $f (f64.sqrt (f64.abs (local.get $f))))".into(),
        "(local.set $s (f32.trunc (f32.demote_f64 (local.get $f))))".into(),
        format!("(if (i32.and (local.get $a) (i32.const 2)) (then (local.set $b (i64.rotl (local.get $b) (i64.const {shift})))) (else (local.set $f (f64.neg (local.get $f)))))"),
        "(local.set $v (f64x2.add (local.get $v) (f64x2.splat (local.get $f))))".into(),
        format!("(local.set $v (v128.bitselect (local.get $v) (i32x4.splat (local.get $a)) (v128.const i64x2 {c} -1)))"),
        "(local.set $a (i32.add (local.get $a) (i8x16.bitmask (local.get $v))))".into(),
        format!("(local.set $a (i32.add (local.get $a) (i16x8.extract_lane_s 5 (i16x8.sub_sat_u (i16x8.splat (local.get $a)) (i16x8.splat (i32.const {c}))))))"),
        "(local.set $v (i32x4.replace_lane 2 (local.get $v) (local.get $a)))".into(),
        "(local.set $v (f32x4.mul (local.get $v) (f32x4.splat (local.get $s))))".into(),
        "(local.set $v (i8x16.swizzle (local.get $v) (i8x16.shuffle 15 14 13 12 11 10 9 8 7 6 5 4 3 2 1 0 (local.get $v) (local.get $v))))".into(),
        "(local.set $a (i32.add (local.get $a) (v128.any_true (local.get $v))))".into(),
        "(local.set $b (i64.add (local.get $b) (i64x2.extract_lane 1 (local.get $v))))".into(),
        "(local.set $v (f64x2.sqrt (f64x2.abs (local.get $v))))".into(),
        format!("(local.set $a (i32.add (local.get $a) (i32.load {AT})))"),
        format!("(local.set $b (i64.add (local.get $b) (i64.load offset=8 {AT})))"),
        format!("(local.set $a (i32.xor (local.get $a) (i32.load8_u {AT})))"),
        format!("(local.set $a (i32.sub (local.get $a) (i32.load8_s offset=3 {AT})))"),
        format!("(local.set $a (i32.add (local.get $a) (i32.load16_u {AT})))"),
        format!("(local.set $a (i32.xor (local.get $a) (i32.load16_s offset=6 {AT})))"),
        format!("(local.set $b (i64.add (local.get $b) (i64.load8_u {AT})))"),
        format!("(local.set $b (i64.xor (local.get $b) (i64.load16_s {AT})))"),
        format!("(local.set $b (i64.sub (local.get $b) (i64.load32_u {AT})))"),
        format!("(local.set $b (i64.add (local.get $b) (i64.load32_s offset=4 {AT})))"),
        "(local.set $a (i32.load (i32.and (local.get $a) (i32.const 65532))))".into(),
        format!("(local.set $f (f64.add (local.get $f) (f64.load {AT})))"),
        format!("(local.set $s (f32.load offset=12 {AT}))"),
        format!("(local.set $v (v128.load {AT}))"),
        format!("(local.set $v (v128.load8x8_s {AT}))"),
        format!("(local.set $v (v128.load16x4_u {AT}))"),
        format!("(local.set $v (v128.load32x2_s {AT}))"),
        format!("(local.set $v (v128.load8_splat {AT}))"),
        format!("(local.set $v (v128.load32_splat {AT}))"),
        format!("(local.set $v (v128.load64_splat {AT}))"),
        format!("(local.set $v (v128.load32_zero {AT}))"),
        format!("(local.set $v (v128.load64_zero {AT}))"),
        format!("(local.set $v (v128.load8_lane {} {AT} (local.get $v)))", lane * 2),
        format!("(local.set $v (v128.load16_lane {lane} {AT} (local.get $v)))"),
        format!("(local.set $v (v128.load32_lane {} {AT} (local.get $v)))", lane / 2),
        format!("(local.set $v (v128.load64_lane {} {AT} (local.get $v)))", lane / 4),
        format!("(i32.store {AT} (local.get $a))"),
        format!("(i64.store offset=8 {AT} (local.get $b))"),
        format!("(i32.store8 {AT} (local.get $a))"),
        format!("(i32.store16 offset=2 {AT} (local.get $a))"),
        format!("(i64.store8 {AT} (local.get $b))"),
        format!("(i64.store16 {AT} (local.get $b))"),
        format!("(i64.store32 offset=4 {AT} (local.get $b))"),
        format!("(f64.store {AT} (local.get $f))"),
        format!("(f32.store offset=8 {AT} (local.get $s))"),
        format!("(v128.store {AT} (local.get $v))"),
        format!("(v128.store8_lane {} {AT} (local.get $v))", lane * 2),
        format!("(v128.store32_lane {} {AT} (local.get $v))", lane / 2),
        format!("(v128.store64_lane {} {AT} (local.get $v))", lane / 4),
    ]
}

fn statement(r: &mut Seeded) -> String {
    let mut all = kinds(r);
    let at = r.below(all.len() as u64) as usize;
    all.swap_remove(at)
}

fn seeded_program(seed: u64) -> String {
    let mut r = Seeded(seed.wrapping_mul(0x8ebc_6af0_9c88_c6e3) | 1);
    let iterations = 1 + r.below(40);
    let f = r.float();
    let s = r.float();
    let body: Vec<String> = (0..1 + r.below(12)).map(|_| statement(&mut r)).collect();
    format!(
        r#"(module
  (type $t (func (param i32) (result i32)))
  (memory (export "memory") 1 1)
  (table 2 2 funcref)
  (elem (i32.const 0) $h0 $h1)
  (global $g (mut i64) (i64.const 7))
  (global (export "params_at") i32 (i32.const 0))
  (global (export "assets_at") i32 (i32.const 0))
  (global (export "out_at") i32 (i32.const 0))
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 1024))
  (func $h0 (type $t) (i32.or (local.get 0) (i32.const 0x100)))
  (func $h1 (type $t) (i32.sub (i32.const 0) (local.get 0)))
  (func $body (param $seed i64) (result i32) (local $a i32) (local $b i64) (local $n i32) (local $f f64) (local $s f32) (local $v v128)
    (local.set $a (i32.wrap_i64 (i64.shr_u (local.get $seed) (i64.const 3))))
    (local.set $b (local.get $seed))
    (local.set $f (f64.const {f}))
    (local.set $s (f32.const {s}))
    (local.set $v (i64x2.splat (local.get $seed)))
    (local.set $n (i32.const {iterations}))
    (loop $l
      (local.set $v (i32x4.add (local.get $v) (i32x4.splat (local.get $n))))
      (i32.store (i32.const 40960) (i32.add (i32.load (i32.const 40960)) (local.get $n)))
      {}
      (br_if $l (local.tee $n (i32.sub (local.get $n) (i32.const 1)))))
    (i32.add (i32.add (local.get $a) (i32.wrap_i64 (local.get $b))) (i32x4.extract_lane 1 (local.get $v))))
  (func (export "gen") (param $seed i64) (result i32) (call $body (local.get $seed)))
  (func (export "init") (param i64))
  (func (export "step") (param $seed i64) (drop (call $body (local.get $seed)))))"#,
        body.join("\n      ")
    )
}

fn multiply_divide_remainder_or_conversion(op: &Operator<'_>) -> bool {
    let name = operator(op).1;
    let integer = ["i32.", "i64.", "i8x16.", "i16x8.", "i32x4.", "i64x2."].iter().any(|prefix| name.starts_with(prefix));
    let arithmetic = ["mul", "dot", "div", "rem"].iter().any(|part| name.contains(part));
    let crossing = ["convert", "trunc_", "reinterpret"].iter().any(|part| name.contains(part));
    (integer && arithmetic) || crossing
}

fn instructions_in(bytes: &[u8]) -> Vec<(String, bool)> {
    let mut found = Vec::new();
    for payload in wasmparser::Parser::new(0).parse_all(bytes) {
        if let Ok(wasmparser::Payload::CodeSectionEntry(body)) = payload {
            let mut ops = body.get_operators_reader().expect("a function's operators");
            while !ops.eof() {
                let op = ops.read().expect("an operator");
                found.push((operator(&op).1, multiply_divide_remainder_or_conversion(&op)));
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
    let text = std::fs::read_to_string(RECORDING).unwrap_or_else(|e| panic!("BLOCKED: {ID}: the recording at the base {RECORDING} reads: {e}"));
    serde_json::from_str(&text).unwrap_or_else(|e| panic!("BLOCKED: {ID}: the recording at the base is JSON: {e}"))
}

#[test]
fn criterion_3f970547_every_seeded_program_with_loads_and_stores_and_without_an_integer_multiply_divide_remainder_or_conversion_rewrites_to_the_recorded_bytes_and_is_charged_the_recorded_fuel() {
    let mut now = Vec::new();
    for seed in 0..PROGRAMS {
        let bytes = wat::parse_str(seeded_program(seed)).unwrap_or_else(|e| panic!("{ID}: seeded program {seed} assembles: {e}"));
        let found = instructions_in(&bytes);
        let charged: Vec<&String> = found.iter().filter(|(_, excluded)| *excluded).map(|(name, _)| name).collect();
        assert!(charged.is_empty(), "{ID}: seeded program {seed} holds no integer multiply, divide, remainder or conversion between an integer and a float, found {charged:?}");
        assert!(found.iter().any(|(name, _)| name.contains(".load")), "{ID}: seeded program {seed} holds a load");
        assert!(found.iter().any(|(name, _)| name.contains(".store")), "{ID}: seeded program {seed} holds a store");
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
    let recorded = base["programs"].as_array().unwrap_or_else(|| panic!("BLOCKED: {ID}: the recording at the base lists its programs"));
    assert_eq!(recorded.len(), now.len(), "{ID}: the recording at the base holds each seeded program");
    let differ: Vec<String> = recorded
        .iter()
        .zip(&now)
        .filter(|(b, n)| b != n)
        .map(|(b, n)| format!("seeded program {}: the base {b}, now {n}", n["seed"]))
        .collect();
    assert!(
        differ.is_empty(),
        "{ID}: {} of {PROGRAMS} programs without an integer multiply, divide, remainder or conversion rewrite to other bytes or are charged other fuel than at the base ({}):\n  {}",
        differ.len(),
        base["commit"],
        differ.iter().take(10).cloned().collect::<Vec<_>>().join("\n  ")
    );
}
