# Oracle tests for #3976: upstream's edge-of-memory rule on a block's slice

Written blind beside `tests/acceptance/3976/`, from the same inputs (that folder's README, What was read), and the
issue's Oracle page `doneright/oracles/issues/3976.md`, which pins one upstream test for criterion 1 and none for
criteria 2, 3 and 4. A linked test counts only when it runs against our output (#136), and this one runs against
`deep-logic`'s bakes and the web player's. The implementing agent doesn't edit these files.

## Source

| Criterion | Upstream, pinned | File | Use | License |
|---|---|---|---|---|
| 1 (`#3976.e10d79c8`) | wasmtime, commit `3c8a3e79aa3188a1a12b3aebbaa097abccceac92` | `tests/misc_testsuite/simd/edge-of-memory.wast` | port | Apache-2.0 WITH LLVM-exception |

No upstream code is copied. The rule is re-expressed in the receiving files, `edge-of-slice.test.ts` and
`programs.ts`, whose headers name the upstream file, the commit and the license. Upstream runs, on a one-page memory,
every load and store of 1, 2, 4 and 8 bytes at the last address it fits (65535, 65534, 65532, 65528) and asserts each
returns. Our subset refuses vector instructions, so the port keeps the rule and the widths with scalar stores and bulk
writes, and moves the edge from the end of memory to the end of block 3's slice, `out[3]`, at 4352:

- at step 1, block 3 writes n bytes ending at 4351, the slice's last byte, and the step must run;
- at step 2, block 3 writes n bytes starting one byte later, so exactly one byte lands in `out[4]`, and the bake must
  trap `block_write` naming block 3 and offset 4352, the same under `worker_buffers` on 4 threads, `one_instance` and
  the web player in headless Chrome.

Widths: `i32.store8` (1), `i32.store16` (2), `i32.store` and `f32.store` (4), `i64.store` and `f64.store` (8), and
`memory.fill` and `memory.copy` of 8 bytes. Upstream's loads at the edge stay as one `i64.load` at 4352 at step 1, which
must not trap: a block may read outside its slices. Left out: upstream's lane and splat instructions, which the subset
refuses, and its second module, an `f64.load` at the edge, which has no store.

## Files

| File | Criterion | What it runs |
|---|---|---|
| `edge-of-slice.test.ts` (9) | `#3976.e10d79c8` | the eight programs in Node's engine; 4-step bakes of each under `worker_buffers` on 4 threads and `one_instance`, and the web player in headless Chrome |
| `programs.ts`, `programs.json`, `assemble.mjs` | | the eight programs' text, built on `../3976/programs.ts`'s, and their bytes |
| `BASE-FAILURE.txt` | | the file's run at the base |

## Run them

Node 24, a debug `deep-logic` from `DEEP_BIN_DIR` or built as #212's helpers build it, and headless Chrome at
`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` or `CHROME_BIN`. Either missing is `BLOCKED`.

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/3976-oracle/tsconfig.json
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/3976-oracle --testTimeout=600000 --hookTimeout=600000
rm -rf tests/acceptance/3976-oracle/node_modules
```

To assemble `programs.json` again, build #544's assembler (`tests/acceptance/3976/README.md`) and run
`node tests/acceptance/3976-oracle/assemble.mjs`.

## What this job ran, and what it didn't

Ran the type check, and the file once at the base against a debug `deep-logic` built at the base commit
(`BASE-FAILURE.txt`): the Node-engine test passes and each of the eight widths fails, its trap naming offset 1024, the
base's post-block diff's lowest changed byte, not 4352. `programs.json` was assembled with wabt 1.0.39 outside the
checkout. No test was seen to pass: there is no implementation.
