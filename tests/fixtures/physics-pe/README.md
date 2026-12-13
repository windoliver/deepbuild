# Two Windows builds for the physics-build check's reading (#4263)

Each `.exe` is a 64-bit Windows executable (PE32+, x86-64) with its `.pdb`, made on a Mac by Rust 1.99.1's
`x86_64-pc-windows-msvc` target and Rust's own linker. `tests/physics-build-host.test.mjs` reads them through
`scripts/physics-build.mjs`, laid out as cargo leaves a Windows build: `debug/deep-physics.exe` beside
`debug/deep_physics.pdb`.

- `linked.exe` links `sinf` and the C float remainder into itself from a static library, as every Windows program of this repo takes
  the C runtime's (`+crt-static` in `.cargo/config.toml`). Its import table holds only `kernel32.dll`'s `ExitProcess`;
  `sinf` and the remainder are among its PDB's public symbols.
- `remainder.exe` imports the remainder from `api-ms-win-crt-math-l1-1-0.dll`, calling it through its import address table,
  so the remainder is in its import table and its PDB names only its `__imp_` thunk.

`llvm-readobj --coff-imports` lists each file's imports as above. The sources below write `<remainder>` for the C
float remainder's name, `f` then `mod`; put the name in its place.

## How they were built

In one folder holding the sources below, with `rust-lld` from the toolchain's `lib/rustlib/<host>/bin` first on `PATH`:

```
rust-lld -flavor link /lib /def:kernel32.def /machine:x64 /out:kernel32.lib
rust-lld -flavor link /lib /def:math.def /machine:x64 /out:math.lib
rustc +1.99.1 --edition 2024 --target x86_64-pc-windows-msvc -C panic=abort -C opt-level=1 -C debuginfo=0 \
  --crate-type lib --emit=obj --remap-path-prefix=$PWD=C:/fixtures -o crt.obj crt.rs
rust-lld -flavor link /lib /out:crt.lib crt.obj
rustc +1.99.1 --edition 2024 --target x86_64-pc-windows-msvc -C panic=abort -C opt-level=1 -C debuginfo=0 \
  --crate-type bin --emit=obj --remap-path-prefix=$PWD=C:/fixtures -o <name>.obj <name>.rs
rust-lld -flavor link /entry:mainCRTStartup /subsystem:console /nodefaultlib /opt:ref,icf /debug /pdbaltpath:%_PDB% \
  /brepro /pdbsourcepath:C:/fixtures /out:<name>.exe <name>.obj <libraries>
```

`<libraries>` is `crt.lib kernel32.lib` for `linked` and `math.lib kernel32.lib` for `remainder`.

`kernel32.def`:

```
LIBRARY kernel32.dll
EXPORTS
  ExitProcess
```

`math.def`:

```
LIBRARY api-ms-win-crt-math-l1-1-0.dll
EXPORTS
  <remainder>
```

`crt.rs`:

```rust
#![no_std]
#[unsafe(no_mangle)]
pub extern "C" fn sinf(x: f32) -> f32 {
    x - x * x * x / 6.0
}
#[unsafe(no_mangle)]
pub extern "C" fn <remainder>(x: f64, y: f64) -> f64 {
    x - y * ((x / y) as i64 as f64)
}
```

`linked.rs`:

```rust
#![no_std]
#![no_main]
unsafe extern "C" {
    fn sinf(x: f32) -> f32;
    fn <remainder>(x: f64, y: f64) -> f64;
}
unsafe extern "system" {
    fn ExitProcess(code: u32) -> !;
}
#[unsafe(no_mangle)]
pub extern "C" fn mainCRTStartup() -> ! {
    unsafe { ExitProcess((sinf(core::hint::black_box(1.0)) as f64 + <remainder>(core::hint::black_box(3.0), 2.0)) as u32) }
}
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    loop {}
}
#[unsafe(no_mangle)]
pub static _fltused: i32 = 0;
```

`remainder.rs` is `linked.rs` without the `sinf` declaration, with `#[link(name = "api-ms-win-crt-math-l1-1-0")]` on
its `extern "C"` block, and with the entry point's body `unsafe { ExitProcess(<remainder>(core::hint::black_box(3.0), 2.0) as
u32) }`.

SHA-256: `linked.exe` `59904988fb70f5ca652eeac4716805e2dd07e4dbcd8136b1ce3d0d2b0800a4bb`, `linked.pdb`
`d3c752917ab7cb5a1414abffc4840bd331fef33793717919c1e33a8282c4660a`, `remainder.exe`
`0092a23e42bedc5645abe45573d95e3cd0a5eaa27d4264960bdcbfd9fed467ca`, `remainder.pdb`
`6688467e2585f87201c58a824b9979e94ab6910c897ef15f88294a1679c1d1fe`.
