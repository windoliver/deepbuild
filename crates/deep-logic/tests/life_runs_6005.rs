use base64::{engine::general_purpose::STANDARD, Engine};
use deep_logic::{Logic, Planted};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const STATE: u32 = 8192;

fn program(units: u32, kinds: u32, trap_at: Option<u32>) -> String {
    let trap = trap_at.map_or(String::new(), |k| {
        format!("(if (i32.eq (global.get $k) (i32.const {k})) (then unreachable))")
    });
    let mut init = format!(
        "(i32.store (i32.const {STATE}) (i32.const 1397115212))
    (i32.store (i32.const {}) (i32.const {units}))
    (i32.store (i32.const {}) (i32.const 1))
    (i32.store (i32.const {}) (i32.const 60))",
        STATE + 8,
        STATE + 12,
        STATE + 20
    );
    for u in 0..units {
        let unit = STATE + 64 + 256 * u;
        init.push_str(&format!(
            "\n    (i32.store (i32.const {unit}) (i32.const {k}))
    (i32.store (i32.const {}) (i32.const {k}))
    (f64.store (i32.const {}) (f64.const 50))",
            unit + 8,
            unit + 32,
            k = u % kinds
        ));
    }
    format!(
        r#"(module (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 1024))
  (global (export "assets_at") i32 (i32.const 16384))
  (global $k (mut i32) (i32.const 0))
  (func (export "init") (param i64)
    {init})
  (func (export "step") (param i64)
    {trap}
    (global.set $k (i32.add (global.get $k) (i32.const 1)))))"#
    )
}

fn put(b: &mut Vec<u8>, at: usize, bytes: &[u8]) {
    if b.len() < at + bytes.len() {
        b.resize(at + bytes.len(), 0);
    }
    b[at..at + bytes.len()].copy_from_slice(bytes);
}

fn level(units: u32, kinds: u32, decay: f64) -> [Vec<u8>; 3] {
    let mut table = Vec::new();
    put(&mut table, 0, b"LIFT");
    put(&mut table, 4, &1u32.to_le_bytes());
    put(&mut table, 8, &24f64.to_le_bytes());
    put(&mut table, 24, &decay.to_le_bytes());
    put(&mut table, 40, &1u32.to_le_bytes());
    put(&mut table, 44, &kinds.to_le_bytes());
    put(&mut table, 48, &kinds.to_le_bytes());
    let offers = 64 + 24 + 144 * kinds as usize;
    table.resize(offers + 80 * kinds as usize, 0);
    for t in 0..kinds as usize {
        put(&mut table, 64 + 24 + 144 * t + 136, &24f64.to_le_bytes());
    }
    for o in 0..kinds as usize {
        put(&mut table, offers + 80 * o + 4, &1u32.to_le_bytes());
        put(&mut table, offers + 80 * o + 8, &1u32.to_le_bytes());
    }
    let mut graph = Vec::new();
    put(&mut graph, 0, b"NAVG");
    put(&mut graph, 4, &1u32.to_le_bytes());
    put(&mut graph, 64, &1u32.to_le_bytes());
    graph.resize(72 + 12, 0);
    let mut block = units.to_le_bytes().to_vec();
    block.resize(8 + 144 * units as usize, 0);
    [table, graph, block]
}

fn sha(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

struct Crowd {
    units: u32,
    kinds: u32,
    trap_at: Option<u32>,
    decay: f64,
}

const WHOLE: Crowd = Crowd {
    units: 4,
    kinds: 2,
    trap_at: None,
    decay: 0.0,
};

fn reply(c: &Crowd, rule: &str, params: Value) -> Value {
    let wasm = wat::parse_str(program(c.units, c.kinds, c.trap_at)).expect("a program");
    let mut assets = serde_json::Map::new();
    assets.insert(sha(&wasm), json!(STANDARD.encode(&wasm)));
    let mut held = Vec::new();
    for bytes in level(c.units, c.kinds, c.decay) {
        held.push(json!(sha(&bytes)));
        assets.insert(sha(&bytes), json!(STANDARD.encode(&bytes)));
    }
    let params_of_item = json!({"program": sha(&wasm), "writes": {"v": {"type": "f64", "count": 1}},
        "assets": held, "step_rate": 60, "budget": {"fuel": 1_000_000},
        "life": {"table": 0, "graph": 1, "units": 2, "state": STATE}});
    let piece = json!({"seed": 6005, "assets": assets,
        "items": {"crowd": {"kind": "logic@1", "params": params_of_item}}});
    Logic::new(Planted::default()).handle(&json!({"call": "judge", "piece": piece,
        "track": [], "steps": 100, "rules": {rule: params}}))
}

fn judged(c: &Crowd, rule: &str, params: Value) -> Value {
    let reply = reply(c, rule, params);
    assert_eq!(reply["ok"], true, "{reply}");
    reply["items"]["crowd"]["rules"][rule].clone()
}

fn refused(c: &Crowd, rule: &str, params: Value) -> String {
    let reply = reply(c, rule, params);
    assert_ne!(reply["ok"], true, "{reply}");
    reply.to_string()
}

fn bound() -> Value {
    json!({"runs": 2, "seed": 1, "below": 20, "for": 1})
}

fn apart() -> Value {
    json!({"runs": 2, "seed": 1})
}

#[test]
fn life_bound_and_life_apart_pass_whole_runs_that_meet_them() {
    let one = Crowd {
        units: 1,
        kinds: 1,
        ..WHOLE
    };
    let got = judged(&one, "life.bound", bound());
    assert_eq!(got["verdict"], "PASS", "{got}");
    let got = judged(&WHOLE, "life.apart", apart());
    assert_eq!(got["verdict"], "PASS", "{got}");
}

#[test]
fn life_bound_and_life_apart_read_blocked_when_a_run_traps_part_way() {
    let one = Crowd {
        units: 1,
        kinds: 1,
        trap_at: Some(3),
        ..WHOLE
    };
    let got = judged(&one, "life.bound", bound());
    assert_eq!(got["verdict"], "BLOCKED", "{got}");
    assert!(
        got["why"].as_str().is_some_and(|w| w.contains("trapped")),
        "{got}"
    );
    let crowd = Crowd {
        trap_at: Some(3),
        ..WHOLE
    };
    let got = judged(&crowd, "life.apart", apart());
    assert_eq!(got["verdict"], "BLOCKED", "{got}");
    assert!(
        got["why"].as_str().is_some_and(|w| w.contains("trapped")),
        "{got}"
    );
}

#[test]
fn life_apart_reads_blocked_when_every_unit_has_one_temperament() {
    let got = judged(&Crowd { kinds: 1, ..WHOLE }, "life.apart", apart());
    assert_eq!(got["verdict"], "BLOCKED", "{got}");
}

#[test]
fn the_life_checks_refuse_a_table_life_table_at_1_refuses() {
    for decay in [-1.0, f64::NAN] {
        let why = refused(&Crowd { decay, ..WHOLE }, "life.bound", bound());
        assert!(why.contains("affinity.decay"), "{why}");
    }
}

#[test]
fn life_bound_and_life_apart_refuse_ill_typed_or_negative_params() {
    let runs = [
        (json!({"runs": "20"}), "runs is 1 or more"),
        (json!({"runs": 0}), "runs is 1 or more"),
        (json!({"seed": -1}), "seed is a u64"),
    ];
    for rule in ["life.apart", "life.bound"] {
        for (params, reason) in &runs {
            let why = refused(&WHOLE, rule, params.clone());
            assert!(why.contains(reason), "{rule} {params}: {why}");
        }
    }
    for (params, reason) in [
        (json!({"below": "20"}), "life.bound.below is a number"),
        (json!({"for": "1"}), "life.bound.for is a number"),
        (json!({"for": -1}), "life.bound.for is 0 or more"),
    ] {
        let why = refused(&WHOLE, "life.bound", params.clone());
        assert!(why.contains(reason), "{params}: {why}");
    }
}
