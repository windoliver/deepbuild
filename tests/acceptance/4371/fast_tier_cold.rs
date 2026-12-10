mod common;

use std::time::{Duration, Instant};

use common::*;
use deep_sandbox_wasmtime::service::{Budget, Offsets, Sandbox};
use deep_sandbox_wasmtime::{cranelift_compiles, Faults, Runner, Tier};

const ID: &str = "#4371.a5dafe82";
const FUNCTIONS: usize = 200;
const SAMPLES: i32 = 50;
const SEED: i64 = 11;
const BUDGET_US: u128 = 2_000;

fn cold_provider(nonce: i32) -> Vec<u8> {
    rewritten(&assembled(&provider_text(FUNCTIONS, nonce)))
}

#[test]
fn ac2_a_cold_100_kb_provider_compiles_and_runs_on_the_fast_tier_under_2_ms_p95_with_no_cranelift_compile() {
    suite_disk_cache_dir();
    let written = assembled(&provider_text(FUNCTIONS, 0)).len();
    assert!((100_000..110_000).contains(&written), "{ID}: the provider is about 100 KB as written, not {written} bytes");
    let programs: Vec<Vec<u8>> = (0..SAMPLES).map(cold_provider).collect();
    let sandbox = Sandbox::default();
    let budget = Budget::of("provider", None, 0);

    let before = cranelift_compiles();
    let mut samples = Vec::new();
    let mut wrong = Vec::new();
    for (nonce, bytes) in (0..SAMPLES).zip(&programs) {
        let started = Instant::now();
        let ran = sandbox.run(bytes, "provider", SEED, &budget, &[], &[], Duration::from_secs(20), Offsets::Written);
        samples.push(started.elapsed().as_micros());
        match ran {
            Ok(r) if r.trap.is_none() && r.result == Some(i64::from(provider_answer(FUNCTIONS, nonce, SEED))) => {}
            Ok(r) => wrong.push(format!("provider {nonce} left result {:?} and trap {:?}", r.result, r.trap)),
            Err(e) => wrong.push(format!("provider {nonce} didn't run: {e}")),
        }
    }
    let cranelift = cranelift_compiles() - before;
    assert!(wrong.is_empty(), "{ID}: each cold provider gives its answer: {wrong:?}");
    assert_eq!(cranelift, 0, "{ID}: {SAMPLES} cold check-time provider runs invoked {cranelift} Cranelift compiles");

    let counted_before = cranelift_compiles();
    for nonce in [SAMPLES, SAMPLES + 1] {
        let mut runner = Runner::tiered(&cold_provider(nonce), None, Faults::default(), true, Tier::Optimized)
            .unwrap_or_else(|e| panic!("{ID}: the optimized runner is made: {e}"));
        let out = runner.call(&gen_call(SEED, 10_000_000)).unwrap_or_else(|e| panic!("{ID}: gen runs: {e}"));
        assert_eq!(i32_result(&out.results), Some(provider_answer(FUNCTIONS, nonce, SEED)), "{ID}: the optimized tier gives the answer");
    }
    assert_eq!(
        cranelift_compiles() - counted_before,
        2,
        "{ID}: cranelift_compiles counts the optimized tier's two cold compiles"
    );

    let (median, high) = (p50(samples.clone()), p95(samples));
    judge_budget(
        ID,
        high < BUDGET_US,
        &format!("{SAMPLES} cold runs of a {written}-byte provider on the check-time runner: p50 {median} us, p95 {high} us, budget under {BUDGET_US} us p95"),
    );
}
