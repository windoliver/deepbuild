# #4375: a panel runtime with no JIT, measured against today's panel host

PR 1 of #4375 adds `crates/deep-panel-runtime`. An agent-built panel's `main.js` runs there in quickjs-ng v0.18.0. That engine is compiled once to WebAssembly with wasi-sdk 27, then translated ahead of time to C by wabt 1.0.42's wasm2c (`scripts/panel-guest.mjs`), and the result is linked into the binary as signed code. Each update comes back as a `panel.tree@1` tree. This folder records the readings that compare the runtime with today's `deep-panel-host` on #358's 443-node panel. `record.json` holds every number below.

## How it was measured

- Machine: Mac17,10, 18 cores, on AC power. The thermal state was `fair`, and the one-minute load was 14.4 to 14.6 for every run. Because the state wasn't `nominal`, `judgeLimit` reads the timed acceptance test as `INCONCLUSIVE`.
- Base: `5aee25592`. Today's side is `deep-app panel-bench` driving `deep-panel-host`, both release builds of that commit.
- Panel: `gridPanel()` from `tests/acceptance/4375/panels.mjs`. It is gpui-shell's TEMPLATE, 40 × 5 cells plus a Button, 443 nodes.
- Procedure: 5 runs a side, alternating today, new, today, new. Each run had 64 untimed updates, then 200 timed ones.
- Today's time is `totalNs`: from invalidation to the text tree back in the app, across the host's pipe.
- The runtime's time is `updateNs`: from render to the decoded `panel.tree@1` tree, in one process. The runtime ran ad hoc signed with the hardened runtime and no entitlements.

## Results

| run | today p50 | today p95 | runtime p50 | runtime p95 | runtime p99 |
|---|---|---|---|---|---|
| 1 | 2.224 | 2.765 | 0.913 | 1.100 | 1.161 |
| 2 | 2.132 | 2.683 | 0.944 | 1.408 | 1.510 |
| 3 | 1.883 | 2.195 | 0.870 | 0.959 | 1.004 |
| 4 | 2.054 | 2.826 | 0.946 | 1.434 | 2.389 |
| 5 | 1.915 | 2.123 | 0.869 | 0.997 | 1.237 |

All times are in ms.

- **Update time.** Every runtime run's p95 is under the 1.93 ms budget and under the same run's reading for today's host. The tree holds 443 nodes in 19,472 bytes; today's host sends 20,436 bytes of text.
- **Memory.** Peak RSS is 5.70 MB for the whole process with one panel and 10.17 MB with nine, so a panel adds 0.56 MB. A process holding one panel has a 2.3 MB physical footprint. Today's host is a second process of about 40 MB.
- **No JIT.** `vmmap` of a running bench shows no region whose current protection is executable apart from the `__TEXT` of the binary and the system libraries. A program signed the same way that asks for a `MAP_JIT` page is refused (`tests/acceptance/4375/bench.test.mjs`, planted).
- **Trust rules.** These hold in `crates/deep-panel-runtime/tests/runtime.rs`, and each test fails on a mutant of the runtime:
  - fuel stops `for (;;)`, including one wrapped in `try`, while a 100,000-step loop finishes;
  - deep recursion and a full heap are refused;
  - a panel can import only `@deepbuild/panel`;
  - a focus move is granted only on a press serial newer than the last one granted;
  - a malformed tree is refused.

## Engines tried on the same guest

These readings came from scratch harnesses earlier on Dec 3, at loads of 17 to 150. They are 443-node p95 values in ms and are less controlled than the table above.

| engine | p95 |
|---|---|
| sandbox@1 optimized tier (wasmtime 49 Cranelift, over the rewrite) | 5.45 |
| sandbox@1 fast tier (wasmi 1.1.0) | panics: `failed to create cmp+branch fallback instruction for: BranchI32AndImm16` |
| wasmi 2.0.5 | 7.3 to 7.7 |
| wasmtime Pulley interpreter | 41 to 54 |
| wasmtime Cranelift (a JIT, so ruled out) | 0.78 to 0.80 |
| native QuickJS, no WebAssembly (no isolation) | 0.47 to 0.51 |
| wasm2c, guard pages (installs a signal handler) | 0.49 to 0.51 |
| wasm2c, bounds check and stack-depth count, interrupt fuel (this runtime) | 0.74 to 0.77 |

## Landed with it

The owner folded the rest of the split into the same PR (#4701, #4702, #4703):
- the app and replica run panels through this runtime in process (`deep-app panel-check` with no `--host`);
- `panel.tree@1` carries data-bound `List` and `DataTable` rows, which scroll with no script call a frame;
- gpui-shell, quickjs-jit and deep-panel-host are gone, and gpui-component is out of the build;
- the Decided row "Where agent-built panels run" names this runtime.
