# Blind redraft of #1847 for #4375: a panel's imports are refused however their name is spelled, loaded in the app's process

This folder redrafts `tests/acceptance/1847/imports.rs` against #4375's runtime. Its old "load" was `deep-panel-host serve`, and that host retires. Each criterion keeps its ID, its tests, its fixtures (copied unchanged into `fixtures/`), its seeds (`18475000…` and `18470000…`, 300 cases each) and its lines (`reach.js` 4, 6, 5 and 3). Only the load changes, along with the merge-base tree it compares, which was a `debug_tree`-format capture. The old suite stays as it is.

## What was read

- The brief, issue #4375 with its Amendments, #4701, #4702, #4703 and #4375's suite README.
- Issue #1847's two criteria.
- `tests/acceptance/1847/` (README, `imports.rs`, `fixtures/`, `base-trees/plain-imports.txt`, the head of `BASE-FAILURE.txt`).
- At the base: `crates/deep-app/src/panel_check.rs` (`run_check`, the report's `trees` and `hostPid`, exit codes), `lib.rs` (`mount_panel`, `admit`, which runs `panel_module::check`), `crates/deep-replica/src/kit.rs` (`kit::panel`, `Verdict`) and `crates/deep-replica/Cargo.toml` (the `acceptance_1847` target).
- `crates/deep-panel-runtime` was not read.

## Old test → new test → criterion

All the tests are in `imports.rs`, and each title is unchanged.

| Old test | New test | Criterion | What changed |
|---|---|---|---|
| `AC1_PACK` | `AC1_PACK` | `#1847.675d2963` | fixtures path only |
| `AC1_LOAD` | `AC1_LOAD` | `#1847.675d2963` | load is `deep-app panel-check` in process |
| `AC1_OWNER_PACK` | `AC1_OWNER_PACK` | `#1847.675d2963` | fixtures path only |
| `AC1_OWNER_LOAD` | `AC1_OWNER_LOAD` | `#1847.675d2963` | load as above |
| `AC1_OWNER_SPELLING` | `AC1_OWNER_SPELLING` | `#1847.675d2963` | none |
| `AC1_PROPERTY` | `AC1_PROPERTY` | `#1847.675d2963` | none |
| `AC2_PACK` | `AC2_PACK` | `#1847.fc64718b` | fixtures path only |
| `AC2_LOAD` | `AC2_LOAD` | `#1847.fc64718b` | load as above; "unchanged" is now the typed tree's kinds and texts against `base-trees/plain-imports.json` |
| `AC2_SHIPPED` | `AC2_SHIPPED` | `#1847.fc64718b` | load as above; `claude-code` and `codex` still excluded |
| `AC2_PROPERTY` | `AC2_PROPERTY` | `#1847.fc64718b` | none |

Planted twins are unchanged. The four planted fixtures are AC2's twins, and the plain panel and the shipped panels are AC1's.

`base-trees/plain-imports.json`, `{"kind":"div","children":[{"kind":"text","text":"plain imports 5","children":[]}]}`, is the old `plain-imports.txt` capture (`div .size_full .p[…]` with one `text "plain imports 5"`), reread as kinds and texts. Style ops are left out: the text form is retired and has no counterpart in the typed tree.

## The surface the implementer provides

- **The pack check:** `deep_replica::kit::panel(dir)`, with `pass` and `names`, unchanged.
- **The check the issue names:** `deep_app::panel_module::check(dir) -> Result<(), String>`, unchanged.
- **The load:** `deep-app panel-check --origin agent_built --window 1512x982 --panel-area 40,40,1400,900 --updates 1 --out <file> --panel <dir>`, with no `--host`. It is #4375's surface (its README, section 2), run from the same target folder as the test binary (`target/<profile>/deep-app`), with HOME and nothing else of the environment.
  - **Loaded:** it exits 0 or 1 and its report's `trees[0]` is the typed tree `{kind, text?, children}`.
  - **Refused:** a non-zero exit with no tree. The refusal is its stderr, and it names the file and the line as `panel_module::check` does (`admit` runs it before the mount).
  - A report with a `hostPid` number fails the test: a second process ran the panel.
  - The binary must be no older than `crates/deep-app/src`, `crates/deep-app/panel-catalog.json` and `crates/deep-panel-runtime/src`, or the load tests say BLOCKED. Those paths are only timestamped, never read.
- **Kinds:** a `div` node's kind is `div`, and a text node's kind is `text`, with `text` holding its string.

### Test target

The implementer adds this to `crates/deep-replica/Cargo.toml`. It takes no new dependency, since `serde_json` and `deep-app` are already there.

```toml
# Issue #1847, redrafted blind for #4375 in tests/acceptance/1847-redraft-4375: the load runs the panel in the app's process. No harness.
[[test]]
name = "acceptance_1847_redraft_4375"
path = "../../tests/acceptance/1847-redraft-4375/imports.rs"
harness = false
```

## How to run

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
sh scripts/lease cargo build --locked -p deep-panel-runtime -p deep-app --features deep-app/panel-check
sh scripts/lease cargo test --locked -p deep-replica --test acceptance_1847_redraft_4375
```

## Registration

The implementer adds these lines to `scripts/lanes-lists.mjs`:

```js
redrafted['tests/acceptance/1847/imports.rs'] = 'tests/acceptance/1847-redraft-4375/';
byHand.push('tests/acceptance/1847/imports.rs');
```

When #4703 retires the host, the old `acceptance_1847` `[[test]]` entry goes with it. Removing it is the implementer's call, and this job didn't edit it. No `lane.json` is needed: the suite ran in its crate's tests before, and nothing here is timed.

## Base run

`BASE-FAILURE.txt` says BLOCKED, not run. The target can't be registered by this job, and the timebox was spent. From the code: the four load tests would fail, because `panel-check` with no `--host` exits 2 with `--host PATH` at this base. The other six read as in `tests/acceptance/1847` at this base.

## What a reviewer may revisit

- **"Loads unchanged" as kinds and texts.** The old capture also held style ops (`.size_full`, `.p[8]`). The typed tree's ops are #4375's to define, so they aren't compared.
- **The load through `deep-app panel-check`, not `deep_app::mount_panel` called in the test.** The brief allows `mount_panel` by name, but calling it needs a window and the types around it, which may change. The CLI is the smaller surface that already exists and that #4375 names.
