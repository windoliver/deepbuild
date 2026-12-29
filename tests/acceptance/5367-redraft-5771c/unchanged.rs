use deep_canvas_sandbox::check::{check, operator, Limits};
use deep_canvas_sandbox::rewrite::{hash, rewrite_as, Faults, Mode, FUEL};
use deep_sandbox_wasmtime::{Call, Faults as EngineFaults, Runner, Val};
use serde_json::{json, Value};
use wasmparser::Operator;

const ID: &str = "#5367.3f970547";
const PROGRAMS: u64 = 300;
const GIVEN_FUEL: i64 = 1 << 40;
const RECORDING: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/acceptance/5367-redraft-5771c/base.json");
const PRINT: &str = "DEEP_5771C_RECORD";
const ADDRESS: &str = "(i32.and (local.get $a) (i32.const 32752))";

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
    let o = r.below(0x7000);
    let at = ADDRESS;
    match r.below(61) {
        0 => format!("(local.set $a (i32.add (local.get $a) (i32.const {c})))"),
        1 => format!("(local.set $b (i64.sub (local.get $b) (i64.const {c})))"),
        2 => "(local.set $a (i32.add (local.get $a) (i32.clz (local.get $a))))".into(),
        3 => "(local.set $b (i64.xor (local.get $b) (i64.clz (local.get $b))))".into(),
        4 => "(local.set $a (i32.or (local.get $a) (i32.eqz (local.get $a))))".into(),
        5 => "(local.set $a (i32.xor (local.get $a) (i32.extend8_s (local.get $a))))".into(),
        6 => "(local.set $b (i64.add (local.get $b) (i64.extend16_s (i64.extend_i32_s (local.get $a)))))".into(),
        7 => format!("(local.set $f (f64.add (local.get $f) (f64.const {f})))"),
        8 => "(local.set $f (f64.mul (local.get $f) (f64.promote_f32 (local.get $s))))".into(),
        9 => "(local.set $a (i32.add (local.get $a) (f64.lt (local.get $f) (f64.const 0))))".into(),
        10 => "(local.set $a (i32.add (local.get $a) (i32.popcnt (local.get $a))))".into(),
        11 => "(local.set $b (i64.add (local.get $b) (i64.ctz (local.get $b))))".into(),
        12 => format!("(if (i32.and (local.get $a) (i32.const 2)) (then (local.set $b (i64.rotl (local.get $b) (i64.const {})))) (else (local.set $a (i32.shr_u (local.get $a) (i32.const 5)))))", r.below(64)),
        13 => "(block $x (block $y (br_table $x $y $x (i32.and (local.get $a) (i32.const 3)))) (local.set $a (i32.shr_s (local.get $a) (i32.const 3))))".into(),
        14 => format!("(local.set $a (i32.add (local.get $a) (i64.gt_s (local.get $b) (i64.const {c}))))"),
        15 => format!("(local.set $b (select (local.get $b) (i64.const {c}) (i32.and (local.get $a) (i32.const 64))))"),
        16 => "(global.set $g (i64.add (global.get $g) (local.get $b))) (local.set $b (i64.xor (local.get $b) (global.get $g)))".into(),
        17 => "(local.set $a (call $h0 (local.get $a)))".into(),
        18 => "(local.set $a (call_indirect (type $t) (local.get $a) (i32.and (local.get $a) (i32.const 1))))".into(),
        19 => format!("(memory.fill (i32.const {o}) (local.get $a) (i32.const {}))", r.below(0x2000)),
        20 => format!("(memory.copy (i32.const {o}) (i32.const {}) (i32.const {}))", r.below(0x7000), r.below(0x2000)),
        21 => "(local.set $v (i8x16.popcnt (local.get $v)))".into(),
        22 => "(local.set $v (i64x2.sub (local.get $v) (i64x2.splat (local.get $b))))".into(),
        23 => format!("(local.set $v (v128.bitselect (local.get $v) (i32x4.splat (local.get $a)) (v128.const i64x2 {c} -1)))"),
        24 => "(local.set $a (i32.add (local.get $a) (i8x16.bitmask (local.get $v))))".into(),
        25 => format!("(local.set $a (i32.add (local.get $a) (i16x8.extract_lane_s 5 (i16x8.sub_sat_u (i16x8.splat (local.get $a)) (i16x8.splat (i32.const {c}))))))"),
        26 => "(local.set $v (i32x4.replace_lane 2 (local.get $v) (local.get $a)))".into(),
        27 => "(local.set $v (i8x16.swizzle (local.get $v) (i8x16.shuffle 15 14 13 12 11 10 9 8 7 6 5 4 3 2 1 0 (local.get $v) (local.get $v))))".into(),
        28 => "(local.set $a (i32.add (local.get $a) (v128.any_true (local.get $v))))".into(),
        29 => "(local.set $b (i64.add (local.get $b) (i64x2.extract_lane 1 (local.get $v))))".into(),
        30 => format!("(local.set $a (i32.xor (local.get $a) (i32.load offset={o} {at})))"),
        31 => format!("(local.set $b (i64.add (local.get $b) (i64.load8_s offset={o} {at})))"),
        32 => format!("(local.set $a (i32.add (local.get $a) (i32.load16_u offset={o} {at})))"),
        33 => format!("(local.set $b (i64.xor (local.get $b) (i64.load32_u offset={o} {at})))"),
        34 => format!("(local.set $v (i32x4.add (local.get $v) (v128.load offset={o} {at})))"),
        35 => format!("(local.set $v (v128.xor (local.get $v) (v128.load8x8_s offset={o} {at})))"),
        36 => format!("(local.set $v (i64x2.add (local.get $v) (v128.load32_zero offset={o} {at})))"),
        37 => format!("(local.set $v (i16x8.add (local.get $v) (v128.load16_splat offset={o} {at})))"),
        38 => format!("(local.set $v (v128.load8_lane offset={o} 3 {at} (local.get $v)))"),
        39 => format!("(local.set $v (v128.load64_lane offset={o} 1 {at} (local.get $v)))"),
        40 => format!("(i32.store offset={o} {at} (local.get $a))"),
        41 => format!("(i64.store8 offset={o} {at} (local.get $b))"),
        42 => format!("(i32.store16 offset={o} {at} (local.get $a))"),
        43 => format!("(i64.store32 offset={o} {at} (local.get $b))"),
        44 => format!("(v128.store offset={o} {at} (local.get $v))"),
        45 => format!("(v128.store8_lane offset={o} 7 {at} (local.get $v))"),
        46 => format!("(v128.store32_lane offset={o} 2 {at} (local.get $v))"),
        47 => format!("(v128.store64_lane offset={o} 1 {at} (local.get $v))"),
        48 => format!("(i64.store offset={o} {at} (local.get $b)) (local.set $b (i64.rotr (i64.load offset={o} {at}) (i64.const 9)))"),
        49 => format!("(v128.store offset={o} {at} (local.get $v)) (local.set $v (v128.load16x4_u offset={o} {at}))"),
        50 => "(local.set $s (f32.trunc (f32.demote_f64 (local.get $f))))".into(),
        51 => "(local.set $v (f64x2.add (local.get $v) (f64x2.splat (local.get $f))))".into(),
        52 => format!("(local.set $f (f64.min (local.get $f) (f64.load offset={o} {at})))"),
        53 => format!("(local.set $s (f32.copysign (local.get $s) (f32.load offset={o} {at})))"),
        54 => format!("(f64.store offset={o} {at} (local.get $f))"),
        55 => format!("(f32.store offset={o} {at} (local.get $s))"),
        56 => "(local.set $v (f64x2.sqrt (f64x2.abs (local.get $v))))".into(),
        57 => format!("(local.set $f (f64.sub (local.get $f) (f64.const {f})))"),
        58 => format!("(local.set $s (f32.div (local.get $s) (f32.const {})))", if f == 0.0 { 1.5 } else { f }),
        59 => "(local.set $f (f64.sqrt (f64.abs (local.get $f))))".into(),
        _ => "(local.set $v (f32x4.mul (local.get $v) (f32x4.splat (local.get $s))))".into(),
    }
}

fn seeded_program(seed: u64) -> String {
    let mut r = Seeded(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1);
    let iterations = 1 + r.below(40);
    let f = r.float();
    let s = r.float();
    let stride = 16 * (1 + r.below(255));
    let stored_at = r.below(0x7000);
    let loaded_at = r.below(0x7000);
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
  (func $body (param $seed i64) (result i32) (local $a i32) (local $b i64) (local $n i32) (local $p i32) (local $f f64) (local $s f32) (local $v v128)
    (local.set $a (i32.wrap_i64 (i64.shr_u (local.get $seed) (i64.const 3))))
    (local.set $b (local.get $seed))
    (local.set $p (i32.and (local.get $a) (i32.const 32752)))
    (local.set $f (f64.const {f}))
    (local.set $s (f32.const {s}))
    (local.set $v (i64x2.splat (local.get $seed)))
    (local.set $n (i32.const {iterations}))
    (loop $l
      (local.set $p (i32.and (i32.add (local.get $p) (i32.const {stride})) (i32.const 32752)))
      (v128.store offset={stored_at} (local.get $p) (local.get $v))
      (local.set $a (i32.add (local.get $a) (i32.load offset={loaded_at} (local.get $p))))
      {}
      (br_if $l (local.tee $n (i32.sub (local.get $n) (i32.const 1)))))
    (i32.add (i32.add (local.get $a) (i32.wrap_i64 (local.get $b))) (i32x4.extract_lane 1 (local.get $v))))
  (func (export "gen") (param $seed i64) (result i32) (call $body (local.get $seed)))
  (func (export "init") (param i64))
  (func (export "step") (param $seed i64) (drop (call $body (local.get $seed)))))"#,
        body.join("\n      ")
    )
}

fn multiplies_divides_or_converts(name: &str) -> bool {
    let scalar_integer = name.starts_with("i32.") || name.starts_with("i64.");
    let arithmetic = name.ends_with(".mul") || name.contains(".div_") || name.contains(".rem_");
    (scalar_integer && arithmetic) || name.contains("convert") || name.contains("trunc_f") || name.contains("trunc_sat") || name.contains("reinterpret")
}

fn loads(op: &Operator<'_>) -> bool {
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

fn stores(op: &Operator<'_>) -> bool {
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

struct Instructions {
    names: Vec<String>,
    loads: usize,
    stores: usize,
}

fn instructions_in(bytes: &[u8]) -> Instructions {
    let mut found = Instructions { names: Vec::new(), loads: 0, stores: 0 };
    for payload in wasmparser::Parser::new(0).parse_all(bytes) {
        if let Ok(wasmparser::Payload::CodeSectionEntry(body)) = payload {
            let mut ops = body.get_operators_reader().expect("a function's operators");
            while !ops.eof() {
                let op = ops.read().expect("an operator");
                found.loads += usize::from(loads(&op));
                found.stores += usize::from(stores(&op));
                found.names.push(operator(&op).1);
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
fn criterion_3f970547_every_seeded_program_without_an_integer_multiply_divide_remainder_or_integer_float_conversion_holding_loads_and_stores_rewrites_to_the_recorded_bytes_and_is_charged_the_recorded_fuel() {
    let mut now = Vec::new();
    for seed in 0..PROGRAMS {
        let bytes = wat::parse_str(seeded_program(seed)).unwrap_or_else(|e| panic!("{ID}: seeded program {seed} assembles: {e}"));
        let found = instructions_in(&bytes);
        let charged: Vec<&String> = found.names.iter().filter(|name| multiplies_divides_or_converts(name)).collect();
        assert!(charged.is_empty(), "{ID}: seeded program {seed} holds no integer multiply, divide or remainder and no conversion between an integer and a float, found {charged:?}");
        assert!(found.loads > 0 && found.stores > 0, "{ID}: seeded program {seed} holds a load and a store");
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
        "{ID}: {} of {PROGRAMS} programs without an integer multiply, divide or remainder or a conversion between an integer and a float rewrite to other bytes or are charged other fuel than recorded at {}:\n  {}",
        differ.len(),
        base["commit"],
        differ.iter().take(10).cloned().collect::<Vec<_>>().join("\n  ")
    );
}
