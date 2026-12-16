# Blind redraft for #4382: the stripped `deep-app` built with the `dist` profile is at most 25 MB

Written blind, by a job that never saw an implementation. It read issue #4382's body, the three design sections it links, printed one by one with `node scripts/design-section.mjs docs/technical-design.md#<anchor>` since `--issue 4382` reads only open issues and #4382 is closed (the Decided rows "The app's toolkit" and "The canvas's GPU layer", the Trusted ring, Keymap, placement, window), and the base `73e882a79`: `AGENTS.md`, the root `Cargo.toml`'s profiles, `tests/acceptance/4382/budgets.test.mjs` and `helpers.mjs` (the first draft), `known-failures/acceptance-4382.json`, `scripts/benchmark.mjs`, `docs/spikes/337/measure.mjs` (#337's size method: a copy of the binary, `strip`, its bytes), `scripts/lease`, `scripts/throttle.mjs`, `scripts/alone-lint.mjs`, and `tests/acceptance/4382-redraft-c70930bc/` for form. Per AGENTS.md the implementer doesn't edit these files; a dispute goes to a blind redraft.

It covers one clause of criterion 2: "stripped binary <= 25 MB (vs 49.8 MB)". It replaces the first draft's `tests/acceptance/4382/budgets.test.mjs › #4382 AC2 the stripped release deep-app is at most 25 MB`, which builds with `--release`. Criterion 2's cold start, idle CPU and idle RSS clauses are not this folder's.

## The ruling it is written from

On 2026-12-15, on PR #5796 (for #4457), the owner approved this, given to this job as a fact of the work:

- The shipped binaries build with a new cargo profile, `dist`, declared in the root `Cargo.toml` as `[profile.dist]` with `inherits = "release"`, `lto = "fat"`, `codegen-units = 1` and `opt-level = "s"`, plus `[profile.dist.package.naga] opt-level = "z"`: the settings `[profile.release]` holds at the base.
- `[profile.release]` goes back to cargo's defaults.
- AC2's size clause reads the `deep-app` built by `cargo build --profile dist --locked -p deep-app --bin deep-app`, at `target/dist/deep-app` under its target folder, then stripped with `strip`.

## Surfaces it uses

- `cargo build --profile dist --locked -p deep-app --bin deep-app`, through `scripts/lease` with `DEEP_LEASE_WAIT=60`, in the checkout the suite runs in, with `CARGO_TARGET_DIR` set to that checkout's own `target`, so no other tree's target folder is built into.
- `target/dist/deep-app`, copied to a fresh temp folder, the copy stripped with `strip`, and its size in bytes.
- The limit: 25 MB read as 25 × 1024 × 1024 = 26,214,400 bytes, as the first draft read it; the issue gives no other reading.

## How to run

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test tests/acceptance/4382-redraft-4457/
```

## Criterion, tests and planted twin

| Clause | Test | Planted twin it must reject |
|---|---|---|
| #4382 AC2: stripped binary <= 25 MB, the `deep-app` built with the `dist` profile | `#4382 AC2 the deep-app built with the dist profile is at most 25 MB once stripped` | `#4382 AC2 planted: a program carrying 27 MiB of constant bytes is over 25 MB once stripped and fails the size judgment`: a C program compiled in the test with a 27 MiB constant array it reads, so `strip` can't remove it. It goes through the same copy, `strip` and judgment as the app, and the test passes only when that judgment fails it with "over 25 MB". It needs no cargo build. |

Results: `PASS` only when the dist build succeeds and its stripped copy is at most 26,214,400 bytes. A build that fails, an undefined `dist` profile included, or leaves no `target/dist/deep-app`, or a `strip` that fails, reads `BLOCKED`. No build grant in 60 minutes reads `INCONCLUSIVE … this is not a pass`.

## Runs

`BASE-RUN.txt` is the suite's one run at the base `73e882a79`, where the root `Cargo.toml` declares no `dist` profile: the size test reads `BLOCKED` (cargo: "profile `dist` is not defined"), and the planted twin, run once there, passes, its program 28,549,568 B once stripped and failed by the judgment.

## Assumptions a redraft may revisit

- **The target folder is the checkout's own `target`**, whatever `CARGO_TARGET_DIR` the caller's environment names, so a build never lands in a target folder another tree uses.
- **The size is the stripped copy's file size**, as #337's `measure.mjs` read it, not the size of an app bundle or a signed, notarized package.
