#![cfg(target_os = "macos")]

use deep_supervisor::{sha256_hex, token_of, TokenRead};
use std::process::{Command, Stdio};

#[test]
fn a_run_token_is_read_however_long_the_command_line_is() {
    for length in [100, 17_000, 1_045_000] {
        let mut child = Command::new(env!("CARGO_BIN_EXE_deep-supervisor"))
            .args(["serve", &"x".repeat(length)])
            .env_clear()
            .env("DEEP_RUN_TOKEN", "a-run")
            .stdin(Stdio::piped())
            .spawn()
            .unwrap();
        let read = token_of(child.id() as i32);
        drop(child.stdin.take());
        child.wait().unwrap();
        assert_eq!(
            read,
            TokenRead::Present(sha256_hex(b"a-run")),
            "a command line of {length} bytes"
        );
    }
}
