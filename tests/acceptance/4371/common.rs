#![allow(dead_code)]

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use deep_canvas_sandbox::rewrite::{rewrite, Faults as RewriteFaults};
use deep_sandbox_wasmtime::{Call, Val};

pub const CACHE_DIR_VARIABLE: &str = "DEEP_WASM_CACHE_DIR";
pub const PAIRS: usize = 72;

pub fn suite_disk_cache_dir() -> &'static Path {
    static DIR: OnceLock<PathBuf> = OnceLock::new();
    DIR.get_or_init(|| {
        let dir = std::env::temp_dir().join(format!("deep-4371-wasm-cache-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap_or_else(|e| panic!("{} is made: {e}", dir.display()));
        std::env::set_var(CACHE_DIR_VARIABLE, &dir);
        dir
    })
}

fn xor_constant(function: usize, j: usize) -> i32 {
    ((function * PAIRS + j) as u32).wrapping_mul(2_654_435_761) as i32
}

pub fn provider_text(functions: usize, nonce: i32) -> String {
    let mut text = String::from(
        "(module (memory (export \"memory\") 1 1) (global (export \"params_at\") i32 (i32.const 61440)) (global (export \"assets_at\") i32 (i32.const 62464)) (global (export \"out_at\") i32 (i32.const 63488))",
    );
    text.push_str(&format!(
        " (func (export \"gen\") (param $seed i64) (result i32) (i32.add (call $f0 (i32.wrap_i64 (local.get $seed))) (i32.const {nonce})))"
    ));
    for n in 0..functions {
        text.push_str(&format!(" (func $f{n} (param i32) (result i32) local.get 0"));
        for j in 0..PAIRS {
            text.push_str(&format!(" i32.const {} i32.xor", xor_constant(n, j)));
        }
        if n + 1 < functions {
            text.push_str(&format!(" call $f{}", n + 1));
        }
        text.push(')');
    }
    text.push(')');
    text
}

pub fn provider_answer(functions: usize, nonce: i32, seed: i64) -> i32 {
    let mut x = seed as i32;
    for n in 0..functions {
        for j in 0..PAIRS {
            x ^= xor_constant(n, j);
        }
    }
    x.wrapping_add(nonce)
}

pub fn assembled(text: &str) -> Vec<u8> {
    wat::parse_str(text).unwrap_or_else(|e| panic!("the program assembles: {e}"))
}

pub fn rewritten(bytes: &[u8]) -> Vec<u8> {
    rewrite(bytes, RewriteFaults::default())
        .unwrap_or_else(|e| panic!("the program is rewritten: {e}"))
        .bytes
}

pub fn fixture_238(name: &str) -> Vec<u8> {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tests/acceptance/238/fixtures").join(name);
    std::fs::read(&path).unwrap_or_else(|e| panic!("{} reads: {e}", path.display()))
}

pub fn gen_call(seed: i64, fuel: i64) -> Call {
    Call {
        export: "gen".into(),
        args: vec![Val::I64(seed)],
        fuel,
        stack: 262_144,
        deadline: Some(std::time::Duration::from_secs(5)),
    }
}

pub fn i32_result(results: &[Val]) -> Option<i32> {
    match results.first() {
        Some(Val::I32(v)) => Some(*v),
        _ => None,
    }
}

pub fn p95(mut samples: Vec<u128>) -> u128 {
    samples.sort_unstable();
    samples[(samples.len() * 95).div_ceil(100) - 1]
}

pub fn p50(mut samples: Vec<u128>) -> u128 {
    samples.sort_unstable();
    samples[samples.len() / 2]
}

pub fn load_one_minute() -> f64 {
    let text = std::fs::read_to_string("/proc/loadavg").ok().or_else(|| {
        std::process::Command::new("sysctl")
            .args(["-n", "vm.loadavg"])
            .output()
            .ok()
            .map(|o| String::from_utf8_lossy(&o.stdout).into_owned())
    });
    text.as_deref()
        .and_then(|t| t.split_whitespace().find_map(|w| w.parse::<f64>().ok()))
        .unwrap_or(f64::INFINITY)
}

pub fn cores() -> f64 {
    std::thread::available_parallelism().map_or(1, |n| n.get()) as f64
}

pub fn judge_budget(id: &str, met: bool, reading: &str) {
    let (load, cores) = (load_one_minute(), cores());
    eprintln!("{id}: {reading} (one-minute load {load:.2} on {cores} cores)");
    if met {
        return;
    }
    if load > cores {
        panic!("INCONCLUSIVE: {id}: {reading}, read under a one-minute load of {load:.2} on {cores} cores");
    }
    panic!("{id}: {reading} (one-minute load {load:.2} on {cores} cores)");
}
