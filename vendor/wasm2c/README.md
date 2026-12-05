# wasm2c runtime, wabt 1.0.42

The runtime that `crates/deep-panel-runtime` links with its wasm2c-translated QuickJS guest (#4375). `scripts/panel-guest.mjs` copies
each file byte for byte from the release `wabt-1.0.42-macos-arm64.tar.gz` (SHA-256
`3f654779b436c628db3ca4323c51538815f5fbc887a6d5f3bb1c18d36281e240`), and `LICENSE` from wabt at
`ff0ef7e0009402740c805a9744c09b05be063e48`. Nothing here is patched.

| File | Source | SHA-256 |
|---|---|---|
| `LICENSE` | wabt `LICENSE` | `cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30` |
| `wasm-rt.h` | release `include/wasm-rt.h` | `8905fa9c64101ca20702368d0202cd0172ea83a596c5568db135402f82fcde57` |
| `wasm-rt-exceptions.h` | release `include/wasm-rt-exceptions.h` | `c0609d52ecbac7bb29718b2b8e2b9d3ac6d52a3ef00095227c51e67756836a8d` |
| `wasm-rt-impl.h` | release `share/wabt/wasm2c/wasm-rt-impl.h` | `dd8fbe19ba42258bb3a235017b82399c63fead4c932ad45197e77ca75b00d562` |
| `wasm-rt-impl.c` | release `share/wabt/wasm2c/wasm-rt-impl.c` | `2f14845b510f331e48ffc747304b34ccd80b19d91b67fa3a568bcf0ebfde5301` |
| `wasm-rt-mem-impl.c` | release `share/wabt/wasm2c/wasm-rt-mem-impl.c` | `1deec12ce672fa17dcd35844a9f36b16b649c4eff3d984fcd1a62ea023ff9719` |
| `wasm-rt-mem-impl-helper.inc` | release `share/wabt/wasm2c/wasm-rt-mem-impl-helper.inc` | `cb830e338448fafb4fa09a2013ecb11b45c6ff5ffd09eca3f72bffaf1cf63583` |
| `wasm-rt-impl-tableops.inc` | release `share/wabt/wasm2c/wasm-rt-impl-tableops.inc` | `5debdc8ca347b7ca0fb763be3fdd3683e4824579f8f2eba84aa5de54ec040cd0` |
| `wasm-rt-exceptions-impl.c` | release `share/wabt/wasm2c/wasm-rt-exceptions-impl.c` | `4e5540848e153eaebd624ed18b48e1667afc53a5ecfa707c100bdfc97acf5380` |
