# Upstream files in this folder

Copied unchanged, at the commits the #3977 Oracle page pins, each with its project's licence file. Only the files the
suite's README cites are here. No GPL file is copied.

| Folder | Project | Commit | Licence | Upstream paths |
|---|---|---|---|---|
| `wasm-spec-fffc6e12fa/` | WebAssembly/spec | `fffc6e12fa454e475455a7b58d3b5dc343980c10` | Apache-2.0, `test/LICENSE` copied as `LICENSE` | `test/core/simd/<file>` |
| `wasmtime-3c8a3e79aa/` | bytecodealliance/wasmtime | `3c8a3e79aa3188a1a12b3aebbaa097abccceac92` | Apache-2.0 WITH LLVM-exception, `LICENSE` | `tests/misc_testsuite/simd/<file>` |

`../wast/` reads each `.wast` file into one provider program per `assert_return` and `assert_trap`. The README says
how.
