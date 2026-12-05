#![allow(dead_code)]

use std::time::Instant;

use deep_sandbox_wasmtime::{Faults, Runner};

use crate::common::*;

pub const ID: &str = "#4371.d276c1b7";
pub const FUNCTIONS: usize = 450;
pub const NONCE: i32 = 4371;
pub const SEED: i64 = 7;
pub const BUDGET_US: u128 = 100;

pub fn one_mb_rewritten_module() -> Vec<u8> {
    let bytes = rewritten(&assembled(&provider_text(FUNCTIONS, NONCE)));
    assert!(
        (1_000_000..1_200_000).contains(&bytes.len()),
        "{ID}: the rewritten module is about 1 MB, not {} bytes",
        bytes.len()
    );
    bytes
}

pub fn answers_right(runner: &mut Runner) -> bool {
    let out = runner.call(&gen_call(SEED, 10_000_000)).unwrap_or_else(|e| panic!("{ID}: gen runs: {e}"));
    out.trap.is_none() && i32_result(&out.results) == Some(provider_answer(FUNCTIONS, NONCE, SEED))
}

pub fn reinstantiations_us(bytes: &[u8], faults: Faults, samples: usize) -> Vec<u128> {
    (0..samples)
        .map(|_| {
            let started = Instant::now();
            let runner = Runner::sized(bytes, None, faults, true);
            let took = started.elapsed().as_micros();
            runner.unwrap_or_else(|e| panic!("{ID}: the runner is made: {e}"));
            took
        })
        .collect()
}
