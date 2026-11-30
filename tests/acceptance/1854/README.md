# Acceptance tests for #1854: a pi session's builds and test suites run under the heavy-command lease

Written first, blind, from the issue, `docs/technical-design.md` and base commit `2bfff4c16`, by a job that never saw an
implementation of #1854; none existed. Never edit these; a dispute goes to this job's blind redraft (design: Dogfooding).

What was read:

- Issue #1854 as of 2026-11-29: the body, Scope, the three acceptance criteria, Proof ("pi in RPC mode against a running
  hub, shown failing first") and Depends on (#1015, #40).
- `docs/technical-design.md`: Lease, What each agent gives us (the pi row), Hooks are evidence, Dogfooding.
- At the base: `packages/pi/src/index.ts` (the long-lived `deep-hook match`, `Ruling`, the `tool_call` handler and the
  `hook.request` line it sends, with no `heavy` field), `crates/deep-hook/src/matching.rs` (`deep-hook match`'s reply:
  `matched`, `denials` and the read fields, no heavy entry), `crates/deep-hook/src/main.rs` (`heavy_call` and the
  `heavy` field of deep-hook's own hook request), `crates/deep-hook/src/heavy.rs` and `heavy.json` (the shipped
  entries, `form`, `denial`, a line already under `deep lease` matching nothing), `packages/hub/src/hookmap.ts` (pi's
  `tool_call` is `PreToolUse`; `request.heavy` read into the meta), `packages/hub/src/server.ts` (`leased`, `rewrites`),
  `packages/hub/src/hook-replies.ts` (`heavyReply`: a rewrite, or one deny with the leased form for an adapter that
  can't rewrite), `packages/adapters/src/shipped.ts` (pi's `caps.rewrite: false`), `packages/hub/src/heavy.ts`
  (`heavyDenial`, the memory-pressure seam, the disk floor), `packages/hub/src/paths.ts` (`deepHook`), the suites
  `tests/acceptance/1015` (heavy commands, deny once, leases in the record), `40` (real pi in RPC mode, the scripted
  provider), `1850` (pi with deep-hook recorded) and `18/mapping` (deep-hook's build), `packages/pi/test/guards.test.ts`,
  `scripts/proof-change.mjs` (criterion IDs and tags), `scripts/proof-runs.mjs` and `scripts/twins-lint.mjs` (twins in
  their line form).

What the base does: the hub already leases a heavy call whose `hook.request` carries `heavy` (#1015), and denies it once
with its `deep lease` form for an agent it can't rewrite, which pi is. But `deep-hook match` answers with no heavy entry
and the package sends none, so a pi session's `cargo test --workspace` runs as typed, unleased, with the hub up. A call
already under `deep lease` runs and leases as it should, and a focused `cargo test -p one` runs as written, since
nothing is matched at all.

## Run them

```sh
npm ci && npm run build --workspaces          # once; the hub and `deep lease` run from packages/cli/dist
cargo build --locked -p deep-hook --features env-plants   # the tests build it too, as #18's helper does
DEEP_PI_CLI=<dir>/node_modules/@earendil-works/pi-coding-agent/dist/cli.js \
  node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/1854/
node node_modules/typescript/bin/tsc -p tests/acceptance/1854/tsconfig.json
```

Keep the trailing slash: without it vitest also runs suites 18540 and up. Node 24. Install pi anywhere with
`npm i @earendil-works/pi-coding-agent@1.4.0`. A missing `DEEP_PI_CLI`, pi of another version, an unbuilt hub or a
deep-hook that won't build fails with `BLOCKED: ...` and never skips. Each test takes 5 to 20 s once deep-hook is
built; the first build in a fresh checkout takes minutes, so each test's limit is 20 min.

Machine notes: at `2bfff4c16` with Rust 1.99.1, `cargo build --locked` refuses to run because `Cargo.lock` lacks the
`[[patch.unused]]` entry for the `rquickjs` patch, so `deepHook()` (tests/acceptance/18/mapping) reads BLOCKED. For the
base run here `Cargo.lock` was given that entry for the run (what `cargo metadata --offline` writes) and put back after.
`deep lease` waits while the volume has under 30 GB free (#1017), which a nearly full disk would turn into a timeout;
the failure then names no lease and the call.

Nothing needs the network, a model, a sign-in, a real `cargo` or `~/.pi`. Folders are `/tmp/dh40-*` (#40's helpers).
Every process is stopped by its PID (#40's `cleanup`); the stand-in ends by its go file or after 120 s.

### The world

- **The hub**: `deep hub run` for a scratch home, with #40's settings for asks, `hook.binary` in
  `<HOME>/.deepbuild/config.json` set to `target/debug/deep-hook` and `rules.json` holding
  `crates/deep-hook/default-rules.json`, as `deep setup` records them. The hub and the session get
  `DEEP_TEST_MEMORY_PRESSURE_FILE` (reading `normal`) and `DEEP_HUB_TEST_CORES=12`, so the shared machine's own
  pressure doesn't make a leased command wait for what isn't under test.
- **The session**: real pi 1.4.0, `--mode rpc`, with `-e packages/pi` and #40's scripted provider, in a cargo workspace
  (`Cargo.toml` with member `one`). Its model's steps are a file it reads per request; a step is a `bash` call.
- **Commands**: on the session's `PATH`, `cargo` is a stand-in that marks its start with its PID and arguments, waits
  for its go file and prints `test result: ok`; `deep` is the built CLI, so the session can run `deep lease`. The
  test watches the stand-ins' log (`fs.watch`, no polling), reads the record's leases (`lease.acquired`,
  `lease.released`) when each stand-in starts, then lets it end.
- **Code comments**: the suite's code carries none (the comment ratchet gives a new blind suite a ceiling of 0); what
  they said is here. The one exception is the `// deadline:` marker on the timer that bounds the hub's ready line,
  which turns a hub that never starts into `BLOCKED` instead of a hang (the wait ratchet). "Under the lease" is a `cpu.slot`
  lease held then by `session:<the pi session's ID>`, as #1015's suite reads it.

## Criteria to tests

All three are in `lease.test.ts`; each name starts with its tag, `AC<n> #1854.<first 8 hex of the SHA-256 of the
criterion's text>`, as `scripts/proof-change.mjs` computes it.

| ID | Criterion | What the test does |
|---|---|---|
| AC1 `#1854.ea8692c6` | `cargo test --workspace` denied once with its `deep lease` form; the retry runs under the lease; the base fails naming the call | The session calls `cargo test --workspace`. That call's result must be an error holding, in backticks, a `deep lease` command that contains `cargo test --workspace`, and the stand-in must not have run. The session's next call is that command, as the deny gave it: it must not be denied, must run the stand-in once with `test --workspace` while its session holds a `cpu.slot`, and its output must reach the session. On the base it fails at the first assertion: "the pi session's call call_1_0 `cargo test --workspace` ran unleased with the hub up ..." |
| AC2 `#1854.583d86b2` | `cargo test -p one` from the same session runs as written | The session calls `cargo test --workspace`, then `cargo test -p one`. The focused call must not be denied, must run the stand-in once with `test -p one`, with no `cpu.slot` held by its session, and its output must reach the session. |
| AC3 `#1854.332ee0ee` | A call already under `deep lease` is let through | The session calls `deep lease -- cargo test --workspace`. It must not be denied, must run the stand-in once with `test --workspace` under a `cpu.slot` of its session, and its output must reach the session. |

## Wrong programs

| AC | Wrong program | What catches it |
|---|---|---|
| AC1 | the package sends no heavy entry, so the call runs unleased | the base (`BASE-FAILURE.txt`) |
| AC2 | every `cargo` call taken for a heavy one, a focused one too | twin `leases-focused-cargo`: the hub sets a `cargo` heavy entry on any call starting `cargo` |
| AC3 | a call already under `deep lease` denied again | twin `denies-leased-form`: the hub denies any `deep lease` call from an agent it can't rewrite |

AC2 and AC3 pass on the base, since it matches nothing, so each needs its twin. Both twins are lines of
`packages/hub/src/hook-replies.ts` (`twins/<name>/lines.json`), a file #1854's scope doesn't name, so their lines should
still apply to the change. They are the hub's halves of #1015's `leases-every-cargo` and `denies-every-retry` plants,
made unconditional: a deep-hook twin would need the change's own matcher lines, which this job can't see.

## Open points (choices the issue leaves open; the tests assert the least they can)

1. **"Scripted pi session".** #40's scripted provider: each model request takes the next step of a file. The retry is
   the session's next prompt, its step written from the deny the test read, so the session runs the form it was given.
2. **"Denied once".** The first call's result is an error with the form, and the retry isn't denied; that the hub
   recorded one deny isn't read.
3. **"Under the lease".** A `cpu.slot` of the session's, when the command started (#1015's reading). Its kinds,
   priority and release aren't asserted.
4. **"Matches no shipped entry".** Only `cargo test -p one`; no other focused form.
5. **The commands are stand-ins**, as in #1015: a real `cargo test --workspace` would load the shared machine for what
   the lease alone decides.

## How far these tests were checked

Type-checked under `tsconfig.json`. Run on the base against real pi 1.4.0 and the real hub (`BASE-FAILURE.txt`): AC1
fails at its first assertion naming the call; AC2 and AC3 pass. Each twin was laid on the base as the before lane lays
it (its `find` lines matched at one place), the hub rebuilt, the suite run and the file put back byte for byte: AC2
fails on `leases-focused-cargo` at its first assertion, and AC3 on `denies-leased-form`. With `leases-focused-cargo`,
whose hub leases every `cargo` call as heavy, AC1 passed: the deny reaches a pi session and the retry runs leased, so
AC1 is reachable by a package that sends the entry. Never run against an implementation, since none exists.
