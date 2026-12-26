use deep_canvas_sandbox::check::{check, operator, Limits};
use deep_canvas_sandbox::rewrite::{hash, rewrite_as, Faults, Mode, FUEL};
use deep_sandbox_wasmtime::{Call, Faults as EngineFaults, Runner, Val};
use serde_json::{json, Value};

const ID: &str = "#5365.5c0bb7ec";
const PROGRAMS: u64 = 300;
const GIVEN_FUEL: i64 = 1 << 40;
const RECORDING: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/acceptance/5365-redraft-5364b/base.json");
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
        (self.below(1 << 20) as i64 - (1 << 19)) as f64 / 512.0
    }
}

fn statement(r: &mut Seeded) -> String {
    let c = r.below(1 << 20) as i64 - (1 << 19);
    let f = r.float();
    let o = r.below(0x7000) & !15;
    match r.below(30) {
        0 => format!("(local.set $a (i32.add (local.get $a) (i32.const {c})))"),
        1 => format!("(local.set $b (i64.sub (local.get $b) (i64.const {c})))"),
        2 => format!("(local.set $a (i32.mul (local.get $a) (i32.const {})))", c | 1),
        3 => format!("(local.set $b (i64.rem_s (local.get $b) (i64.const {})))", r.below(1 << 24) + 2),
        4 => "(local.set $a (i32.div_u (local.get $a) (i32.or (i32.shr_u (local.get $a) (i32.const 9)) (i32.const 1))))".into(),
        5 => "(local.set $a (i32.add (local.get $a) (i32.popcnt (local.get $a))))".into(),
        6 => "(local.set $b (i64.add (local.get $b) (i64.ctz (local.get $b))))".into(),
        7 => "(local.set $b (i64.xor (local.get $b) (i64.clz (local.get $b))))".into(),
        8 => format!("(local.set $f (f64.add (local.get $f) (f64.const {f})))"),
        9 => format!("(local.set $s (f32.sub (local.get $s) (f32.const {f})))"),
        10 => format!("(local.set $f (f64.mul (local.get $f) (f64.const {})))", if f == 0.0 { 0.75 } else { f / 4096.0 }),
        11 => format!("(local.set $s (f32.div (local.get $s) (f32.const {})))", if f == 0.0 { 3.0 } else { f }),
        12 => "(local.set $f (f64.sqrt (f64.abs (local.get $f))))".into(),
        13 => "(local.set $s (f32.nearest (f32.mul (local.get $s) (f32.const 1.5))))".into(),
        14 => "(local.set $f (f64.max (f64.floor (local.get $f)) (f64.neg (f64.promote_f32 (local.get $s)))))".into(),
        15 => "(local.set $s (f32.demote_f64 (f64.copysign (local.get $f) (f64.promote_f32 (local.get $s)))))".into(),
        16 => "(local.set $f (f64.add (local.get $f) (f64.convert_i64_s (local.get $b))))".into(),
        17 => "(local.set $a (i32.xor (local.get $a) (i32.trunc_sat_f32_u (local.get $s))))".into(),
        18 => "(local.set $b (i64.add (local.get $b) (i64.reinterpret_f64 (local.get $f))))".into(),
        19 => format!("(f64.store offset={o} (i32.and (local.get $a) (i32.const 0x7ff8)) (local.get $f))"),
        20 => format!("(local.set $s (f32.min (local.get $s) (f32.load offset={o} (i32.and (local.get $a) (i32.const 0x7ffc)))))"),
        21 => format!("(local.set $a (i32.add (local.get $a) (f64.ge (local.get $f) (f64.const {f}))))"),
        22 => format!("(memory.fill (i32.const {o}) (local.get $a) (i32.const {}))", r.below(0x2000)),
        23 => format!("(memory.copy (i32.const {o}) (i32.const {}) (i32.const {}))", r.below(0x7000), r.below(0x2000)),
        24 => format!("(i32.store offset={o} (i32.and (local.get $a) (i32.const 0x7ffc)) (local.get $a))"),
        25 => "(local.set $a (call $h0 (local.get $a)))".into(),
        26 => "(local.set $a (call_indirect (type $t) (local.get $a) (i32.and (local.get $a) (i32.const 1))))".into(),
        27 => format!("(if (i32.and (local.get $a) (i32.const 4)) (then (local.set $f (f64.trunc (local.get $f)))) (else (local.set $a (i32.rotl (local.get $a) (i32.const {})))))", r.below(32)),
        28 => "(block $x (block $y (br_table $x $y $x (i32.and (local.get $a) (i32.const 3)))) (local.set $s (f32.ceil (local.get $s))))".into(),
        _ => format!("(local.set $b (select (local.get $b) (i64.const {c}) (i32.and (local.get $a) (i32.const 8))))"),
    }
}

fn seeded_program(seed: u64) -> String {
    let mut r = Seeded(seed.wrapping_mul(0xa076_1d64_78bd_642f) | 1);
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
  (func $h0 (type $t) (i32.sub (local.get 0) (i32.const 11)))
  (func $h1 (type $t) (i32.shl (local.get 0) (i32.const 2)))
  (func $body (param $seed i64) (result i32) (local $a i32) (local $b i64) (local $n i32) (local $f f64) (local $s f32)
    (local.set $a (i32.wrap_i64 (local.get $seed)))
    (local.set $b (i64.rotl (local.get $seed) (i64.const 17)))
    (local.set $f (f64.const {f}))
    (local.set $s (f32.const {s}))
    (local.set $n (i32.const {iterations}))
    (loop $l
      (local.set $f (f64.add (f64.mul (local.get $f) (f64.const 0.5)) (f64.const 1.25)))
      {}
      (br_if $l (local.tee $n (i32.sub (local.get $n) (i32.const 1)))))
    (f64.store (i32.const 0xfff0) (local.get $f))
    (f32.store (i32.const 0xfff8) (local.get $s))
    (i32.xor (i32.xor (local.get $a) (i32.wrap_i64 (local.get $b))) (i32.xor (i32.load (i32.const 0xfff0)) (i32.load (i32.const 0xfff8)))))
  (func (export "gen") (param $seed i64) (result i32) (call $body (local.get $seed)))
  (func (export "init") (param i64))
  (func (export "step") (param $seed i64) (drop (call $body (local.get $seed)))))"#,
        body.join("\n      ")
    )
}

fn proposals_and_names_in(bytes: &[u8]) -> Vec<(&'static str, String)> {
    let mut found = Vec::new();
    for payload in wasmparser::Parser::new(0).parse_all(bytes) {
        if let Ok(wasmparser::Payload::CodeSectionEntry(body)) = payload {
            let mut ops = body.get_operators_reader().expect("a function's operators");
            while !ops.eof() {
                found.push(operator(&ops.read().expect("an operator")));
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
fn criterion_5c0bb7ec_every_seeded_program_without_a_vector_instruction_rewrites_to_the_bytes_and_is_charged_the_fuel_recorded_at_adr_0107s_units() {
    let mut now = Vec::new();
    for seed in 0..PROGRAMS {
        let bytes = wat::parse_str(seeded_program(seed)).unwrap_or_else(|e| panic!("{ID}: seeded program {seed} assembles: {e}"));
        let found = proposals_and_names_in(&bytes);
        let vectors: Vec<&String> = found.iter().filter(|(proposal, _)| *proposal == "simd").map(|(_, name)| name).collect();
        assert!(vectors.is_empty(), "{ID}: seeded program {seed} holds no vector instruction, found {vectors:?}");
        assert!(
            found.iter().any(|(_, name)| name == "f64.add") && found.iter().any(|(_, name)| name == "f64.mul"),
            "{ID}: seeded program {seed} holds scalar float arithmetic, which the rewrite charges by its own class"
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
        "{ID}: {} of {PROGRAMS} programs without a vector instruction rewrite to other bytes or are charged other fuel than recorded at {}, a base with ADR 0107's units:\n  {}",
        differ.len(),
        base["commit"],
        differ.iter().take(10).cloned().collect::<Vec<_>>().join("\n  ")
    );
}
