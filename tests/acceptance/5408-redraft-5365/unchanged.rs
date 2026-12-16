use deep_canvas_sandbox::check::{check, operator, Limits};
use deep_canvas_sandbox::rewrite::{hash, rewrite_as, Faults, Mode, FUEL};
use deep_sandbox_wasmtime::{Call, Faults as EngineFaults, Runner, Val};
use serde_json::{json, Value};

const ID: &str = "#5408.6998cf51";
const PROGRAMS: u64 = 300;
const GIVEN_FUEL: i64 = 1 << 40;
const RECORDING: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/acceptance/5408-redraft-5365/base.json");
const CHARGED_BY_ADR_0099: [&str; 4] = ["i32.popcnt", "i64.popcnt", "i32.ctz", "i64.ctz"];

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
        (self.below(1 << 20) as i64 - (1 << 19)) as f64 / 1024.0
    }
}

fn statement(r: &mut Seeded) -> String {
    let c = r.below(1 << 20) as i64 - (1 << 19);
    let f = r.float();
    match r.below(42) {
        0 => format!("(local.set $a (i32.add (local.get $a) (i32.const {c})))"),
        1 => format!("(local.set $b (i64.sub (local.get $b) (i64.const {c})))"),
        2 => format!("(local.set $a (i32.xor (local.get $a) (i32.rotl (local.get $a) (i32.const {}))))", r.below(32)),
        3 => format!("(i32.store offset={} (i32.and (local.get $a) (i32.const 0x7ffc)) (local.get $a))", r.below(0x7000) & !3),
        4 => format!("(local.set $b (i64.add (local.get $b) (i64.load offset={} (i32.and (local.get $a) (i32.const 0x7ff8)))))", r.below(0x7000) & !7),
        5 => format!("(memory.fill (i32.const {}) (local.get $a) (i32.const {}))", r.below(0x8000), r.below(0x4000)),
        6 => format!("(memory.copy (i32.const {}) (i32.const {}) (i32.const {}))", r.below(0x8000), r.below(0x8000), r.below(0x4000)),
        7 => format!("(if (i32.and (local.get $a) (i32.const 1)) (then (local.set $a (i32.shr_u (local.get $a) (i32.const 1)))) (else (local.set $a (i32.sub (local.get $a) (i32.const {c})))))"),
        8 => "(local.set $a (call $h0 (local.get $a)))".into(),
        9 => "(local.set $a (call_indirect (type $t) (local.get $a) (i32.and (local.get $a) (i32.const 1))))".into(),
        10 => "(block $x (block $y (br_table $x $y $x (i32.and (local.get $a) (i32.const 3)))) (local.set $a (i32.shl (local.get $a) (i32.const 5))))".into(),
        11 => format!("(global.set $g (i64.add (global.get $g) (i64.load offset={} (i32.const 0))))", r.below(0x7000) & !7),
        12 => {
            let o = r.below(0xff0) * 16;
            format!("(v128.store offset={o} (i32.const 0) (i32x4.add (v128.load offset={o} (i32.const 0)) (i32x4.splat (local.get $a))))")
        }
        13 => format!("(local.set $a (select (local.get $a) (i32.const {c}) (i32.and (local.get $a) (i32.const 2))))"),
        14 => format!("(local.set $b (i64.xor (i64.shl (local.get $b) (i64.const {})) (i64.shr_u (local.get $b) (i64.const 3))))", r.below(64)),
        15 => format!("(local.set $a (i32.add (local.get $a) (i32.load offset={} (i32.and (local.get $a) (i32.const 0x7ffc)))))", r.below(0x7000) & !3),
        16 => format!("(local.set $a (i32.add (local.get $a) (i32x4.extract_lane 1 (i32x4.sub (i32x4.splat (local.get $a)) (i32x4.splat (i32.const {c}))))))"),
        17 => format!("(local.set $f (f64.add (local.get $f) (f64.const {f})))"),
        18 => format!("(local.set $f (f64.div (local.get $f) (f64.const {})))", if f == 0.0 { 1.5 } else { f }),
        19 => format!("(local.set $s (f32.mul (local.get $s) (f32.const {f})))"),
        20 => "(local.set $f (f64.sqrt (f64.abs (local.get $f))))".into(),
        21 => "(local.set $s (f32.demote_f64 (f64.sub (local.get $f) (f64.promote_f32 (local.get $s)))))".into(),
        22 => format!("(f64.store offset={} (i32.and (local.get $a) (i32.const 0x7ff8)) (local.get $f))", r.below(0x7000) & !7),
        23 => format!("(local.set $s (f32.add (local.get $s) (f32.load offset={} (i32.and (local.get $a) (i32.const 0x7ffc)))))", r.below(0x7000) & !3),
        24 => format!("(local.set $a (i32.add (local.get $a) (f64.lt (local.get $f) (f64.const {f}))))"),
        25 => "(local.set $f (f64.min (f64.floor (local.get $f)) (f64.nearest (f64.neg (local.get $f)))))".into(),
        26 => format!("(local.set $s (f32.copysign (f32.ceil (local.get $s)) (f32.max (local.get $s) (f32.const {f}))))"),
        27 => format!("(local.set $a (i32.mul (local.get $a) (i32.const {})))", c | 1),
        28 => format!("(local.set $b (i64.rem_u (local.get $b) (i64.or (local.get $b) (i64.const {}))))", r.below(1 << 20) | 1),
        29 => "(local.set $f (f64.add (local.get $f) (f64.convert_i32_s (local.get $a))))".into(),
        30 => "(local.set $a (i32.xor (local.get $a) (i32.trunc_sat_f64_s (local.get $f))))".into(),
        31 => format!("(local.set $a (i32.add (local.get $a) (i64.ne (local.get $b) (i64.const {c}))))"),
        32 => format!("(local.set $b (i64.rotr (local.get $b) (i64.const {})))", r.below(64)),
        33 => "(local.set $a (i32.add (local.get $a) (i32.clz (local.get $a))))".into(),
        34 => "(local.set $b (i64.xor (local.get $b) (i64.clz (local.get $b))))".into(),
        35 => "(local.set $a (i32.add (local.get $a) (i32.eqz (local.get $a))))".into(),
        36 => "(local.set $a (i32.add (local.get $a) (i64.eqz (local.get $b))))".into(),
        37 => "(local.set $a (i32.xor (local.get $a) (i32.extend8_s (i32.extend16_s (local.get $a)))))".into(),
        38 => "(local.set $b (i64.add (local.get $b) (i64.extend32_s (i64.extend_i32_u (i32.wrap_i64 (local.get $b))))))".into(),
        39 => "(local.set $b (i64.sub (local.get $b) (i64.extend_i32_s (local.get $a))))".into(),
        40 => {
            let o = r.below(0xff0) * 16;
            format!("(v128.store offset={o} (i32.const 0) (i8x16.popcnt (v128.load offset={o} (i32.const 0))))")
        }
        _ => format!("(local.set $a (i32.or (i32.and (local.get $a) (i32.const {c})) (i32.ge_u (local.get $a) (i32.const {}))))", r.below(1 << 20)),
    }
}

fn seeded_program(seed: u64) -> String {
    let mut r = Seeded(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1);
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
  (global $g (mut i64) (i64.const 0))
  (global (export "params_at") i32 (i32.const 0))
  (global (export "assets_at") i32 (i32.const 0))
  (global (export "out_at") i32 (i32.const 0))
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 1024))
  (func $h0 (type $t) (i32.add (local.get 0) (i32.const 7)))
  (func $h1 (type $t) (i32.rotl (local.get 0) (i32.const 3)))
  (func $body (param $seed i64) (result i32) (local $a i32) (local $b i64) (local $n i32) (local $f f64) (local $s f32)
    (i64.store (i32.const 0xfff0) (local.get $seed))
    (local.set $a (i32.load (i32.const 0xfff0)))
    (local.set $b (local.get $seed))
    (local.set $f (f64.const {f}))
    (local.set $s (f32.const {s}))
    (local.set $n (i32.const {iterations}))
    (loop $l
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

fn popcnt_and_ctz_in(bytes: &[u8]) -> Vec<String> {
    let mut found = Vec::new();
    for payload in wasmparser::Parser::new(0).parse_all(bytes) {
        if let Ok(wasmparser::Payload::CodeSectionEntry(body)) = payload {
            let mut ops = body.get_operators_reader().expect("a function's operators");
            while !ops.eof() {
                let name = operator(&ops.read().expect("an operator")).1;
                if CHARGED_BY_ADR_0099.contains(&name.as_str()) {
                    found.push(name);
                }
            }
        }
    }
    found
}

fn rewritten_and_charged(bytes: &[u8], mode: Mode, export: &str, seed: u64) -> Value {
    let rewritten = rewrite_as(bytes, Faults::default(), mode)
        .unwrap_or_else(|e| panic!("{ID}: seeded program {seed} rewrites as {mode:?}: {e}"));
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

fn recording_at_a_base_with_5365s_vector_units() -> Value {
    let text = std::fs::read_to_string(RECORDING).unwrap_or_else(|e| panic!("BLOCKED: {ID}: the recording {RECORDING} reads: {e}"));
    serde_json::from_str(&text).unwrap_or_else(|e| panic!("BLOCKED: {ID}: the recording is JSON: {e}"))
}

#[test]
fn criterion_6998cf51_every_seeded_program_without_popcnt_or_ctz_rewrites_to_the_recorded_bytes_and_is_charged_the_recorded_fuel_at_5365s_vector_units() {
    let mut now = Vec::new();
    for seed in 0..PROGRAMS {
        let bytes = wat::parse_str(seeded_program(seed)).unwrap_or_else(|e| panic!("{ID}: seeded program {seed} assembles: {e}"));
        assert_eq!(popcnt_and_ctz_in(&bytes), Vec::<String>::new(), "{ID}: seeded program {seed} holds no i32.popcnt, i64.popcnt, i32.ctz or i64.ctz");
        check(&bytes, &Limits::default()).unwrap_or_else(|r| panic!("{ID}: the subset admits seeded program {seed}: {r:?}"));
        now.push(json!({
            "seed": seed,
            "program": hash(&bytes),
            "provider": rewritten_and_charged(&bytes, Mode::Plain, "gen", seed),
            "logic": rewritten_and_charged(&bytes, Mode::Logic, "step", seed),
        }));
    }
    println!("RECORDING {}", json!({"programs": now}));
    let base = recording_at_a_base_with_5365s_vector_units();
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
        "{ID}: {} of {PROGRAMS} programs without i32.popcnt, i64.popcnt, i32.ctz or i64.ctz rewrite to other bytes or are charged other fuel than recorded at {}, a base with #5365's vector units:\n  {}",
        differ.len(),
        base["commit"],
        differ.iter().take(10).cloned().collect::<Vec<_>>().join("\n  ")
    );
}
