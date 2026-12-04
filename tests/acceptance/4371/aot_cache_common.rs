#![allow(dead_code)]

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

use deep_sandbox_wasmtime::{cranelift_compiles, drop_memory_cache, Faults, Runner, Tier};

use crate::common::*;

pub const ID: &str = "#4371.caf0e569";
pub const FUNCTIONS: usize = 20;
pub const SEED: i64 = 3;

pub fn files_under(dir: &Path) -> BTreeSet<PathBuf> {
    let mut out = BTreeSet::new();
    let mut todo = vec![dir.to_path_buf()];
    while let Some(d) = todo.pop() {
        for entry in std::fs::read_dir(&d).into_iter().flatten().flatten() {
            let path = entry.path();
            if path.is_dir() {
                todo.push(path);
            } else {
                out.insert(path);
            }
        }
    }
    out
}

pub struct Ran {
    pub answer: Option<i32>,
    pub cranelift: u64,
}

pub fn run_from_cold_memory(bytes: &[u8], faults: Faults) -> Result<Ran, String> {
    drop_memory_cache();
    let before = cranelift_compiles();
    let mut runner = Runner::tiered(bytes, None, faults, true, Tier::Optimized)?;
    let out = runner.call(&gen_call(SEED, 10_000_000))?;
    Ok(Ran { answer: i32_result(&out.results), cranelift: cranelift_compiles() - before })
}

pub struct Cached {
    pub bytes: Vec<u8>,
    pub artifact: PathBuf,
    pub answer: i32,
}

pub fn compile_into_disk_cache(dir: &Path, nonce: i32, faults: Faults) -> Cached {
    let bytes = rewritten(&assembled(&provider_text(FUNCTIONS, nonce)));
    let answer = provider_answer(FUNCTIONS, nonce, SEED);
    let before = files_under(dir);
    let first = run_from_cold_memory(&bytes, faults).unwrap_or_else(|e| panic!("{ID}: program {nonce} runs: {e}"));
    assert_eq!(first.answer, Some(answer), "{ID}: program {nonce} gives its answer");
    assert_eq!(first.cranelift, 1, "{ID}: program {nonce}'s first run compiles it once with Cranelift");
    let new: Vec<PathBuf> = files_under(dir).difference(&before).cloned().collect();
    assert_eq!(new.len(), 1, "{ID}: program {nonce}'s compile writes one artifact under the disk cache directory {}: {new:?}", dir.display());
    let again = run_from_cold_memory(&bytes, faults).unwrap_or_else(|e| panic!("{ID}: program {nonce} runs again: {e}"));
    assert_eq!(again.answer, Some(answer), "{ID}: program {nonce} gives its answer from the disk cache");
    assert_eq!(again.cranelift, 0, "{ID}: program {nonce} loads from the disk cache with no Cranelift compile, after the in-memory cache is dropped");
    Cached { bytes, artifact: new[0].clone(), answer }
}

pub fn version_changed(artifact: &[u8]) -> Option<Vec<u8>> {
    let version = deep_sandbox_wasmtime::WASMTIME.as_bytes();
    let at = artifact.windows(version.len()).position(|w| w == version)?;
    let mut out = artifact.to_vec();
    out[at] = if out[at] == b'4' { b'3' } else { b'4' };
    Some(out)
}

pub fn byte_flipped(artifact: &[u8]) -> Vec<u8> {
    let mut out = artifact.to_vec();
    let at = out.len() / 2;
    out[at] ^= 0x5a;
    out
}

pub fn rejection_problems(faults: Faults) -> Vec<String> {
    let dir = suite_disk_cache_dir();
    let a = compile_into_disk_cache(dir, 1, faults);
    let b = compile_into_disk_cache(dir, 2, faults);
    let good = std::fs::read(&b.artifact).unwrap_or_else(|e| panic!("{ID}: {} reads: {e}", b.artifact.display()));
    let other = std::fs::read(&a.artifact).unwrap_or_else(|e| panic!("{ID}: {} reads: {e}", a.artifact.display()));
    let versioned = version_changed(&good)
        .unwrap_or_else(|| panic!("{ID}: the artifact {} names no wasmtime version {}", b.artifact.display(), deep_sandbox_wasmtime::WASMTIME));
    let cases: Vec<(&str, Vec<u8>)> = vec![
        ("a byte flipped in its middle", byte_flipped(&good)),
        ("truncated to half its length", good[..good.len() / 2].to_vec()),
        ("emptied", Vec::new()),
        ("its wasmtime version changed", versioned),
        ("swapped for another program's valid artifact", other),
    ];
    let mut problems = Vec::new();
    for (what, bad) in cases {
        std::fs::write(&b.artifact, &bad).unwrap_or_else(|e| panic!("{ID}: {} is written: {e}", b.artifact.display()));
        let caught = std::panic::catch_unwind(|| run_from_cold_memory(&b.bytes, faults));
        match caught {
            Err(_) => problems.push(format!("the artifact {what}: the runner panicked")),
            Ok(Err(e)) => problems.push(format!("the artifact {what}: the run failed instead of recompiling: {e}")),
            Ok(Ok(ran)) if ran.answer != Some(b.answer) => {
                problems.push(format!("the artifact {what}: gen gave {:?}, not the program's {}", ran.answer, b.answer))
            }
            Ok(Ok(ran)) if ran.cranelift != 1 => {
                problems.push(format!("the artifact {what}: the run made {} Cranelift compiles, not the one recompile", ran.cranelift))
            }
            Ok(Ok(_)) => {}
        }
    }
    problems
}
