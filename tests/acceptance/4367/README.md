# Acceptance tests for #4367: feature-split streaming codecs in deep-contracts

Written first and blind at base `cf8c2e466` (origin/main, December 2, 2026) by a job that saw no implementation, from:

- issue #4367's text: Scope, the four checkbox criteria, Proof;
- the design sections it links, read through `node scripts/design-section.mjs`: Hook protocol (deep-hook and the hub),
  Socket roles and contract versions (outline), and Numbers version 0 has to hold (its Hook overhead and Memory rows, and
  Every task carries its own budgets);
- AGENTS.md (Proof), and at the base: `crates/deep-contracts` (`Cargo.toml`, `src/main.rs`, `src/lib.rs`'s `members`,
  `check` and `ulid`, the head and `roundtrip` of `src/generated.rs`), `crates/deep-hook/Cargo.toml`,
  `packages/contracts/src/generate.ts` and `index.ts`, the `hook.*` schemas and fixtures, and for conventions
  `tests/acceptance/311`, `2470`, `3421`, `21`, `1015` and `307/lane.json`.

The implementing agent does not edit these files. A dispute goes to a blind redraft of this job.

## How to run

```sh
npm ci   # once, if node_modules is missing
node node_modules/vitest/vitest.mjs run --no-file-parallelism --root tests/acceptance/4367
```

It needs cargo (on PATH, or rustup's proxies in `/opt/homebrew/opt/rustup/bin`, which the helpers put first), `cc` and
`strip` (Xcode's command line tools) and git with `origin/main` fetched. Every build goes to
`target/acceptance-4367/target`; binaries are copied out beside it. The merge base, `git merge-base HEAD origin/main`,
is exported there with `git archive` (no `.git`). Nothing in the checkout is written. `lane.json` runs the folder alone.

## Files and criteria

IDs are `#4367.<first 8 hex of SHA-256 of the criterion's text>` as `scripts/proof-change.mjs` reads them.

| ID | Criterion (short) | File | Tests |
|---|---|---|---|
| `#4367.1e827a90` | generated Rust ≤ 30,000 LOC and ≤ 1.2 MB, no runtime `parse()` in `to_json` / serialization | `generated.test.ts` | "generateRust over all contract schemas writes at most 30,000 lines and 1.2 MB of Rust"; "no to_json or write_json body generateRust writes calls parse()" |
| `#4367.9f3e7f15` | deep-hook builds with `--no-default-features --features hook`; stripped release size and cold compile below the merge base's; start median < 1 ms, peak RSS < 5 MB | `hook.test.ts` | "deep-hook builds with --no-default-features --features hook, and its stripped release binary is smaller than the merge base's"; "deep-hook's cold release compile with --features hook takes less time than the merge base's"; "deep-hook built with --features hook starts in under 1 ms at the median and peaks under 5 MB resident" |
| `#4367.fe34650e` | existing suites pass unchanged; a decoder that takes an unlisted field or a malformed ULID fails at the exact JSON Pointer | `refusals.test.ts` | "deep-contracts check refuses an unlisted field at the top and one nested in an object, each at its exact pointer"; "deep-contracts check refuses a malformed ULID at /id and at /ack" |
| `#4367.78f4aabe` | zero allocation per constant field in serialization; ≥ 3× decode/encode throughput against the merge base | `throughput.test.ts` | "each generated constant field serializes as a literal: no parse(), String::from, to_string, to_owned or format! in its to_json or write_json"; "deep-contracts roundtrip decodes and encodes at least 3 times as many lines a second as the merge base's, release builds" |

`helpers.ts` holds the builds, the merge-base export, the body reader for generated Rust and the timers.
`start-timer.c` is compiled by the test: it spawns a program with no shell, 20 warm-ups then 200 timed runs, and
prints the median wall time and the largest `ru_maxrss`.

## Readings where the issue leaves a choice

- **AC1, "generated Rust across all contract schemas"** is what `generateRust(listSchemas())` returns, the public entry
  of `@deepbuild/contracts`: one string at the base, or, if the change makes it return files, every string value of
  that object. Lines are newline-terminated lines. **"Zero runtime parse() calls inside generated to_json /
  serialization paths"** is read as: no body of a generated `fn to_json` or `fn write_json` calls `parse(` or
  `parse_lossy(`. The `roundtrip` entry point's decode of its input is not a serialization path and is not counted.
- **AC2, the merge base's deep-hook** is built as the base builds it, `cargo build --release -p deep-hook` (no
  `hook` feature exists there); the change's with `--no-default-features --features hook`. **Stripped size** is
  `strip -o` of each release binary. **Cold compile time** is the wall time of the release build after `cargo clean
  --release -p deep-hook -p deep-contracts` in the shared target folder, so both sides compile those two crates from
  nothing over the same warm registry crates. **Start** is `deep-hook --version`, the `hook-startup` task's command in
  `benchmarks/tasks/0001-hook-startup.json`. One reading each (AGENTS.md, Delivery): a start median or compile time
  that misses while the one-minute load is above the core count is skipped as `INCONCLUSIVE` with its reading; a peak
  RSS or size miss always fails.
- **AC3, "every existing … test passes unchanged"** is held by those suites themselves (`tests/acceptance/311`,
  `3421`, `crates/deep-contracts/tests`, the `@deepbuild/contracts` tests); nothing here repeats them. **"A planted
  decoder … fails with the exact expected JSON Pointer"** is read through `deep-contracts check <schema>`, the
  binary's public surface: real fixtures of `hook.request@3`, `hook.request@1` and `hook.ack@2` with an unlisted field
  at the top (`/unlisted`), one nested in `heavy` (`/heavy/unlisted`), and a malformed ULID (a lower-case-only letter
  `I`, a 25-character ID, and a first character past `7`) must print the base's refusal texts exactly. These pass on
  the base, so the criterion's twins are in `twins/` (named in `twins.json`), each a `lines.json` edit of
  `crates/deep-contracts/src/lib.rs` as the base holds it:
  - `unlisted-field-taken`: refuses an unlisted key only at the top level. The nested test line prints `ok` where
    `refused /heavy/unlisted: field is not listed` is expected.
  - `any-ulid-taken`: takes any 26-character string as a ULID. The `/id` line with `I` prints `ok`.
  The change moves this code, so the lane will report these twins stale against the change's files. A blind twin
  redraft writes the same two wrong programs against the change's validators then.
- **AC4, "zero allocation per constant field"** is read on the generated text, the surface the issue names: every
  `to_json` / `write_json` of a generated unit type (`pub struct X;`, how the generator spells a `const` field) must
  call no `parse(`, `String::from("…")`, `"…".to_string()` / `.to_owned()` / `.into()` or `format!("…")`. A heap
  counter in a Rust test was not chosen: no allocation-counting surface exists at the base. **Throughput** is wall
  time of `deep-contracts roundtrip <schema>` (decode and encode in one) in release builds, change against merge base,
  over 100,000 lines of the `hook.request@3` fixture and 1,000 of `adapter.facts@14` (the largest fixture), each side
  run once to warm and once timed. Both schemas must reach 3×. There's no `INCONCLUSIVE` skip, because both sides run
  back to back on the same load.

## On the base

`BASE-FAILURE.txt` is the run at `cf8c2e466`, where HEAD is the merge base. AC1, AC2 and AC4's tests fail at their
assertions (135,911 lines and 5,725,467 bytes; 1,177 `to_json` bodies call `parse(`; cargo refuses `--features hook`
on deep-hook; throughput about 1×). AC3's two pass, as the base's decoder refuses all these lines, and each fails on
its twin, laid by hand over the base and then removed (`git status` clean after).
