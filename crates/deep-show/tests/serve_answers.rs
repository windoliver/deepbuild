//! Issue #990: a program that asks its terminal more than its input holds, and never reads the
//! answers, stalls only those answers: `deep-show serve` still answers you about its terminal.
#![cfg(unix)]

mod common;

use std::thread;
use std::time::Duration;

use serde_json::{json, Value};

#[test]
fn a_program_that_never_reads_its_answers_leaves_the_terminal_answering() {
    let mut served = common::Served::with_terminal_panel();
    // 30,000 device-attribute queries, 270 KB of answers: far more than a PTY's input holds.
    // Raw and without echo, as a busy full-screen program is: its input fills, nothing is dropped
    // or echoed.
    let asks = "stty raw -echo; printf '\\033[c%.0s' $(seq 30000); echo ASKED; sleep 120";
    let opened = served.open(asks);
    assert_eq!(opened["opened"], true, "{opened}");
    let mut outcome = "the screen never showed the program past its queries in 30 s";
    for _ in 0..60 {
        thread::sleep(Duration::from_millis(500));
        let Some(cells) = served.call(json!({"call": "cells", "terminal": "T1"}), 20) else {
            outcome = "serve stopped answering about the terminal once its program's input filled with answers";
            break;
        };
        let rows = cells["text"].as_array().cloned().unwrap_or_default();
        if rows
            .iter()
            .filter_map(Value::as_str)
            .any(|r| r.contains("ASKED"))
        {
            outcome = "answered";
            break;
        }
    }
    assert_eq!(outcome, "answered");
}
