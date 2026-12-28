use std::io::Read;
use std::path::PathBuf;

fn main() {
    let out = PathBuf::from(std::env::var("OUT_DIR").expect("OUT_DIR"));
    let guest = PathBuf::from("guest");
    for file in [
        "guest/panel.wasm2c.c.gz",
        "guest/panel.wasm2c.h",
        "guest/host.c",
        "../../vendor/wasm2c",
    ] {
        println!("cargo:rerun-if-changed={file}");
    }
    let mut source = Vec::new();
    flate2::read::GzDecoder::new(
        std::fs::File::open(guest.join("panel.wasm2c.c.gz")).expect("the guest's C"),
    )
    .read_to_end(&mut source)
    .expect("the guest's C unpacks");
    std::fs::write(out.join("panel.wasm2c.c"), source).expect("OUT_DIR is writable");
    std::fs::copy(guest.join("panel.wasm2c.h"), out.join("panel.h")).expect("the guest's header");
    let runtime = PathBuf::from("../../vendor/wasm2c");
    cc::Build::new()
        .file(out.join("panel.wasm2c.c"))
        .file(guest.join("host.c"))
        .file(runtime.join("wasm-rt-impl.c"))
        .file(runtime.join("wasm-rt-mem-impl.c"))
        .file(runtime.join("wasm-rt-exceptions-impl.c"))
        .include(&out)
        .include(&guest)
        .include(&runtime)
        .define("WASM_RT_MEMCHECK_BOUNDS_CHECK", "1")
        .define("WASM_RT_STACK_DEPTH_COUNT", "1")
        .define("WASM_RT_MAX_CALL_STACK_DEPTH", "4000")
        .opt_level(2)
        .warnings(false)
        .compile("deep_panel_guest");
}
