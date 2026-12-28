use std::env;

fn main() {
    println!("cargo:rerun-if-changed=src/pty_bridge.c");
    println!("cargo:rerun-if-changed=../../packages/supervisor/native/pty.c");

    if env::var("CARGO_CFG_UNIX").is_ok() {
        let mut build = cc::Build::new();
        build
            .file("src/pty_bridge.c")
            .flag_if_supported("-Wno-unused-parameter")
            .compile("deep_supervisor_pty");
        let target_os = env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
        let target_env = env::var("CARGO_CFG_TARGET_ENV").unwrap_or_default();
        if target_os == "linux" && target_env != "musl" {
            println!("cargo:rustc-link-lib=util");
        }
    }
}
