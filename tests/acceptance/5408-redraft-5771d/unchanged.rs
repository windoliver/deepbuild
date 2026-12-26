use deep_canvas_sandbox::check::{check, operator, Limits};
use deep_canvas_sandbox::rewrite::{hash, rewrite_as, Faults, Mode, FUEL};
use deep_sandbox_wasmtime::{Call, Faults as EngineFaults, Runner, Val};
use serde_json::{json, Value};
use wasmparser::Operator;

const ID: &str = "#5408.6998cf51";
const PROGRAMS: u64 = 300;
const GIVEN_FUEL: i64 = 1 << 40;
const RECORDING: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/acceptance/5408-redraft-5771d/base.json");
const PRINT: &str = "DEEP_5771d_RECORD";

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

fn address(r: &mut Seeded) -> &'static str {
    if r.below(2) == 0 {
        "(i32.and (local.get $a) (i32.const 0xffe0))"
    } else {
        "(i32.wrap_i64 (i64.and (local.get $b) (i64.const 0xffe0)))"
    }
}

fn load(r: &mut Seeded) -> String {
    let at = address(r);
    let o = r.below(9);
    match r.below(20) {
        0 => format!("(local.set $a (i32.add (local.get $a) (i32.load offset={o} {at})))"),
        1 => format!("(local.set $b (i64.xor (local.get $b) (i64.load offset={o} {at})))"),
        2 => format!("(local.set $a (i32.sub (local.get $a) (i32.load8_s offset={o} {at})))"),
        3 => format!("(local.set $a (i32.xor (local.get $a) (i32.load16_u offset={o} {at})))"),
        4 => format!("(local.set $b (i64.add (local.get $b) (i64.load32_u offset={o} {at})))"),
        5 => format!("(local.set $b (i64.sub (local.get $b) (i64.load8_u offset={o} {at})))"),
        6 => format!("(local.set $b (i64.or (local.get $b) (i64.load16_s offset={o} {at})))"),
        7 => format!("(local.set $v (v128.xor (local.get $v) (v128.load offset={o} {at})))"),
        8 => format!("(local.set $v (i16x8.add (local.get $v) (v128.load8x8_s offset={o} {at})))"),
        9 => format!("(local.set $v (i32x4.sub (local.get $v) (v128.load16x4_u offset={o} {at})))"),
        10 => format!("(local.set $v (i64x2.add (local.get $v) (v128.load32x2_s offset={o} {at})))"),
        11 => format!("(local.set $v (v128.or (local.get $v) (v128.load8_splat offset={o} {at})))"),
        12 => format!("(local.set $v (v128.and (local.get $v) (v128.load64_splat offset={o} {at})))"),
        13 => format!("(local.set $v (i8x16.add (local.get $v) (v128.load32_zero offset={o} {at})))"),
        14 => format!("(local.set $v (v128.andnot (local.get $v) (v128.load64_zero offset={o} {at})))"),
        15 => format!("(local.set $v (v128.load8_lane {} {at} (local.get $v)))", r.below(16)),
        16 => format!("(local.set $v (v128.load16_lane {} {at} (local.get $v)))", r.below(8)),
        17 => format!("(local.set $f (f64.add (local.get $f) (f64.load offset={o} {at})))"),
        18 => format!("(local.set $s (f32.mul (local.get $s) (f32.load offset={o} {at})))"),
        _ => format!("(local.set $v (v128.load{} {at} (local.get $v)))", if r.below(2) == 0 { "32_lane 3" } else { "64_lane 1" }),
    }
}

fn store(r: &mut Seeded) -> String {
    let at = address(r);
    let o = r.below(9);
    match r.below(15) {
        0 => format!("(i32.store offset={o} {at} (local.get $a))"),
        1 => format!("(i64.store offset={o} {at} (local.get $b))"),
        2 => format!("(i32.store8 offset={o} {at} (local.get $a))"),
        3 => format!("(i32.store16 offset={o} {at} (local.get $a))"),
        4 => format!("(i64.store8 offset={o} {at} (local.get $b))"),
        5 => format!("(i64.store16 offset={o} {at} (local.get $b))"),
        6 => format!("(i64.store32 offset={o} {at} (local.get $b))"),
        7 => format!("(v128.store offset={o} {at} (local.get $v))"),
        8 => format!("(v128.store8_lane {} {at} (local.get $v))", r.below(16)),
        9 => format!("(v128.store16_lane {} {at} (local.get $v))", r.below(8)),
        10 => format!("(v128.store32_lane {} {at} (local.get $v))", r.below(4)),
        11 => format!("(v128.store64_lane {} {at} (local.get $v))", r.below(2)),
        12 => format!("(f64.store offset={o} {at} (local.get $f))"),
        13 => format!("(f32.store offset={o} {at} (local.get $s))"),
        _ => format!("(i32.store offset={o} {at} (local.get $a)) (local.set $a (i32.add (local.get $a) (i32.load offset={o} {at})))"),
    }
}

fn other(r: &mut Seeded) -> String {
    let c = r.below(1 << 20) as i64 - (1 << 19);
    let o = r.below(0x7000);
    let f = r.float();
    match r.below(44) {
        0 => format!("(local.set $a (i32.add (local.get $a) (i32.const {c})))"),
        1 => format!("(local.set $b (i64.sub (local.get $b) (i64.const {c})))"),
        2 => "(local.set $a (i32.add (local.get $a) (i32.clz (local.get $a))))".into(),
        3 => "(local.set $b (i64.xor (local.get $b) (i64.clz (local.get $b))))".into(),
        4 => "(local.set $a (i32.or (local.get $a) (i32.eqz (local.get $a))))".into(),
        5 => "(local.set $a (i32.xor (local.get $a) (i32.extend8_s (local.get $a))))".into(),
        6 => "(local.set $b (i64.add (local.get $b) (i64.extend16_s (i64.extend_i32_s (local.get $a)))))".into(),
        7 => format!("(local.set $a (i32.mul (local.get $a) (i32.const {})))", c | 1),
        8 => format!("(local.set $b (i64.div_u (local.get $b) (i64.const {})))", r.below(1 << 16) + 2),
        9 => "(local.set $a (i32.rem_u (local.get $a) (i32.or (local.get $a) (i32.const 1))))".into(),
        10 => format!("(local.set $v (v128.bitselect (local.get $v) (i32x4.splat (local.get $a)) (v128.const i64x2 {c} -1)))"),
        11 => "(local.set $a (i32.add (local.get $a) (i8x16.bitmask (local.get $v))))".into(),
        12 => format!("(local.set $a (i32.add (local.get $a) (i16x8.extract_lane_s 5 (i16x8.sub_sat_u (i16x8.splat (local.get $a)) (i16x8.splat (i32.const {c}))))))"),
        13 => "(local.set $v (i32x4.replace_lane 2 (local.get $v) (local.get $a)))".into(),
        14 => "(local.set $v (i8x16.swizzle (local.get $v) (i8x16.shuffle 15 14 13 12 11 10 9 8 7 6 5 4 3 2 1 0 (local.get $v) (local.get $v))))".into(),
        15 => "(local.set $v (i64x2.mul (local.get $v) (i64x2.splat (local.get $b))))".into(),
        16 => "(local.set $a (i32.add (local.get $a) (v128.any_true (local.get $v))))".into(),
        17 => "(local.set $b (i64.add (local.get $b) (i64x2.extract_lane 1 (local.get $v))))".into(),
        18 => format!("(memory.fill (i32.const {o}) (local.get $a) (i32.const {}))", r.below(0x2000)),
        19 => format!("(memory.copy (i32.const {o}) (i32.const {}) (i32.const {}))", r.below(0x7000), r.below(0x2000)),
        20 => "(local.set $a (call $h0 (local.get $a)))".into(),
        21 => "(local.set $a (call_indirect (type $t) (local.get $a) (i32.and (local.get $a) (i32.const 1))))".into(),
        22 => format!("(if (i32.and (local.get $a) (i32.const 2)) (then (local.set $b (i64.rotl (local.get $b) (i64.const {})))) (else (local.set $b (i64.rotr (local.get $b) (i64.const 5)))))", r.below(64)),
        23 => "(block $x (block $y (br_table $x $y $x (i32.and (local.get $a) (i32.const 3)))) (local.set $a (i32.shr_s (local.get $a) (i32.const 3))))".into(),
        24 => format!("(local.set $a (i32.add (local.get $a) (i64.gt_s (local.get $b) (i64.const {c}))))"),
        25 => format!("(local.set $b (select (local.get $b) (i64.const {c}) (i32.and (local.get $a) (i32.const 64))))"),
        26 => "(global.set $g (i64.add (global.get $g) (local.get $b))) (local.set $b (i64.xor (local.get $b) (global.get $g)))".into(),
        27 => format!("(local.set $f (f64.add (local.get $f) (f64.const {f})))"),
        28 => format!("(local.set $s (f32.div (local.get $s) (f32.const {})))", if f == 0.0 { 1.5 } else { f }),
        29 => "(local.set $f (f64.sqrt (f64.abs (local.get $f))))".into(),
        30 => "(local.set $s (f32.trunc (f32.demote_f64 (local.get $f))))".into(),
        31 => "(local.set $v (f64x2.add (local.get $v) (f64x2.splat (local.get $f))))".into(),
        32 => "(local.set $v (f32x4.mul (local.get $v) (f32x4.splat (local.get $s))))".into(),
        33 => "(local.set $v (f64x2.sqrt (f64x2.abs (local.get $v))))".into(),
        34 => format!("(local.set $a (i32.add (local.get $a) (f64.lt (local.get $f) (f64.const {f}))))"),
        35 => "(if (i32.and (local.get $a) (i32.const 8)) (then (local.set $f (f64.neg (local.get $f)))) (else (local.set $s (f32.nearest (local.get $s)))))".into(),
        36 => "(local.set $f (f64.mul (local.get $f) (f64.promote_f32 (local.get $s))))".into(),
        37 => "(local.set $f (f64.add (local.get $f) (f64.convert_i32_u (local.get $a))))".into(),
        38 => "(local.set $b (i64.xor (local.get $b) (i64.trunc_sat_f64_s (local.get $f))))".into(),
        39 => "(local.set $a (i32.xor (local.get $a) (i32.trunc_sat_f64_s (f64.convert_i32_s (local.get $a)))))".into(),
        40 => "(local.set $b (i64.add (local.get $b) (i64.reinterpret_f64 (local.get $f))))".into(),
        41 => format!("(local.set $b (i64.rem_s (local.get $b) (i64.const {})))", r.below(1 << 16) + 2),
        42 => "(local.set $v (i32x4.mul (local.get $v) (i32x4.splat (local.get $a))))".into(),
        _ => format!("(if (i32.and (local.get $a) (i32.const 4)) (then (local.set $a (i32.add (local.get $a) (i32.load16_s {})))) (else (i64.store16 {} (local.get $b))))", address(r), address(r)),
    }
}

fn statement(r: &mut Seeded) -> String {
    match r.below(4) {
        0 => load(r),
        1 => store(r),
        _ => other(r),
    }
}

fn seeded_program(seed: u64) -> String {
    let mut r = Seeded(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1);
    let iterations = 1 + r.below(40);
    let f = r.float();
    let s = r.float();
    let mut body: Vec<String> = (0..1 + r.below(12)).map(|_| statement(&mut r)).collect();
    let at = r.below(body.len() as u64 + 1) as usize;
    let loaded = load(&mut r);
    body.insert(at, loaded);
    let at = r.below(body.len() as u64 + 1) as usize;
    let stored = store(&mut r);
    body.insert(at, stored);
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
      {}
      (br_if $l (local.tee $n (i32.sub (local.get $n) (i32.const 1)))))
    (i32.add (i32.add (local.get $a) (i32.wrap_i64 (local.get $b))) (i32x4.extract_lane 1 (local.get $v))))
  (func (export "gen") (param $seed i64) (result i32) (call $body (local.get $seed)))
  (func (export "init") (param i64))
  (func (export "step") (param $seed i64) (drop (call $body (local.get $seed)))))"#,
        body.join("\n      ")
    )
}

fn popcnt_or_ctz(op: &Operator<'_>) -> bool {
    use Operator::*;
    matches!(op, I32Popcnt | I64Popcnt | I8x16Popcnt | I32Ctz | I64Ctz)
}

fn is_load(op: &Operator<'_>) -> bool {
    use Operator::*;
    matches!(
        op,
        I32Load { .. }
            | I64Load { .. }
            | F32Load { .. }
            | F64Load { .. }
            | I32Load8S { .. }
            | I32Load8U { .. }
            | I32Load16S { .. }
            | I32Load16U { .. }
            | I64Load8S { .. }
            | I64Load8U { .. }
            | I64Load16S { .. }
            | I64Load16U { .. }
            | I64Load32S { .. }
            | I64Load32U { .. }
            | V128Load { .. }
            | V128Load8x8S { .. }
            | V128Load8x8U { .. }
            | V128Load16x4S { .. }
            | V128Load16x4U { .. }
            | V128Load32x2S { .. }
            | V128Load32x2U { .. }
            | V128Load8Splat { .. }
            | V128Load16Splat { .. }
            | V128Load32Splat { .. }
            | V128Load64Splat { .. }
            | V128Load32Zero { .. }
            | V128Load64Zero { .. }
            | V128Load8Lane { .. }
            | V128Load16Lane { .. }
            | V128Load32Lane { .. }
            | V128Load64Lane { .. }
    )
}

fn is_store(op: &Operator<'_>) -> bool {
    use Operator::*;
    matches!(
        op,
        I32Store { .. }
            | I64Store { .. }
            | F32Store { .. }
            | F64Store { .. }
            | I32Store8 { .. }
            | I32Store16 { .. }
            | I64Store8 { .. }
            | I64Store16 { .. }
            | I64Store32 { .. }
            | V128Store { .. }
            | V128Store8Lane { .. }
            | V128Store16Lane { .. }
            | V128Store32Lane { .. }
            | V128Store64Lane { .. }
    )
}

struct Held {
    charged: Vec<String>,
    loads: usize,
    stores: usize,
}

fn instructions_in(bytes: &[u8]) -> Held {
    let mut held = Held { charged: Vec::new(), loads: 0, stores: 0 };
    for payload in wasmparser::Parser::new(0).parse_all(bytes) {
        if let Ok(wasmparser::Payload::CodeSectionEntry(body)) = payload {
            let mut ops = body.get_operators_reader().expect("a function's operators");
            while !ops.eof() {
                let op = ops.read().expect("an operator");
                let name = operator(&op).1;
                held.loads += is_load(&op) as usize;
                held.stores += is_store(&op) as usize;
                if popcnt_or_ctz(&op) {
                    held.charged.push(name);
                }
            }
        }
    }
    held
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
fn criterion_6998cf51_every_seeded_program_with_loads_and_stores_and_without_popcnt_or_ctz_rewrites_to_the_recorded_bytes_and_is_charged_the_recorded_fuel() {
    let mut now = Vec::new();
    for seed in 0..PROGRAMS {
        let bytes = wat::parse_str(seeded_program(seed)).unwrap_or_else(|e| panic!("{ID}: seeded program {seed} assembles: {e}"));
        let held = instructions_in(&bytes);
        assert!(held.charged.is_empty(), "{ID}: seeded program {seed} holds no popcnt or ctz, found {:?}", held.charged);
        assert!(held.loads > 0 && held.stores > 0, "{ID}: seeded program {seed} holds a load and a store, found {} and {}", held.loads, held.stores);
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
        "{ID}: {} of {PROGRAMS} programs without popcnt or ctz rewrite to other bytes or are charged other fuel than at the base ({}):\n  {}",
        differ.len(),
        base["commit"],
        differ.iter().take(10).cloned().collect::<Vec<_>>().join("\n  ")
    );
}
