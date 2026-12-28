# Blind redraft of #4375 criterion 1, after the 2026-12-04 amendment

Written blind: this job saw only issue #4375 (body and its `### Amendments`, read live on December 4, 2026),
`AGENTS.md` (Proof), the base commit `5aee25592` and, as text handed to it, the original
`tests/acceptance/4375/removed.test.mjs` for its form. It never saw an implementation, a pull request or a branch for
#4375. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this
job. This folder imports nothing from `tests/acceptance/4375/`.

## What it replaces

It is the redraft of `tests/acceptance/4375/removed.test.mjs`. The 2026-12-04 amendment moves `gpui-component` from
"absent from `Cargo.lock`" to "absent from `vendor/` and from the workspace's build, and any `Cargo.lock` entry for it
is depended on by `gpui-kit` alone": gpui-kit's `test-support` feature names `gpui-component?/test-support`, and cargo
writes that disabled weak optional dependency into the lock (rust-lang/cargo#10801). The original fails a correct
program on that lock entry, so this suite reads the build through `cargo tree` instead.

## Criterion lines to tests

Each test's title starts with `#4375.20ae6c75`: `#4375.` and the first 8 hex digits of SHA-256 of criterion 1's live
text as amended, trimmed and whitespace collapsed (`criterionId` in `scripts/proof-change.mjs`), recomputed from the
issue body on December 4, 2026. The original suite's `#4375.3f5a0861` was the ID of the text before the amendment.

| Line | Test | Planted twin |
|---|---|---|
| `Cargo.lock` holds no `gpui-shell`, `quickjs-jit*`, `rquickjs*`, `llrt_*` or `cranelift-codegen@0.116.1` | `Cargo.lock holds no …` | the base's lock is found holding `gpui-shell@0.11.0`, `quickjs-jit-runtime@0.14.1`, `quickjs-jit-stdlib@0.14.1`, `cranelift-codegen@0.116.1` and not `cranelift-codegen@0.136.5` |
| `vendor/` holds no `quickjs-jit*`, `rquickjs*`, `llrt_*`, `gpui-shell` or `gpui-component` folder | `vendor/ holds no …` | the base's `vendor/` is found holding exactly `quickjs-jit-runtime` and `quickjs-jit-stdlib` |
| `cargo tree -i gpui-component --workspace --all-features --target all -e all --locked` prints no tree | `cargo tree -i gpui-component … prints no tree` | the base's workspace, extracted with `git archive`, is found with gpui-component under `gpui-kit v0.11.0`; and a cargo that fails (no `Cargo.toml`) is `BLOCKED`, never "absent" |
| any `Cargo.lock` entry for `gpui-component` is depended on by `gpui-kit` alone | `no Cargo.lock package but gpui-kit lists gpui-component …` | the base's lock is found with `gpui-shell@0.11.0` listing it |

The package-drop count is not tested; the PR records it.

## How the build check reads cargo

`gpui-component` is "not in the build" when `cargo tree` prints no line starting `gpui-component v` and either exits
0 or says ``package ID specification `gpui-component` did not match any packages`` (cargo 1.99.1 exits 101 there).
Any other non-zero exit, a missing `cargo` or a stale lock under `--locked` fails the test as `BLOCKED: cargo tree
failed …`. The test uses `cargo` from `PATH`, else `~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin`, and runs it
under `nice -n 15`. It doesn't pass `--offline`, so a cold cargo cache may fetch the git dependencies once.

## How to run

```sh
node --test tests/acceptance/4375-redraft-lock/
```

It reads files, runs `git show`/`git ls-tree`/`git archive` against the base commit (which must be in the checkout's
object store) and runs `cargo tree` twice without building; the run took about 5 s, so there is no `lane.json`.

## Base run

`BASE-FAILURE.txt` (home folders written as `~`): at the base the four real-repo tests fail for the expected reason
(the lock holds `gpui-shell` and the `quickjs-jit*` crates and `cranelift-codegen@0.116.1`; `vendor/` holds
`quickjs-jit-runtime` and `quickjs-jit-stdlib`; `cargo tree` prints gpui-component under gpui-kit's default `assets`
feature from `deep-app`; `gpui-shell` lists gpui-component), and the five planted tests pass.

## Files

`removed.test.mjs`, `README.md`, `BASE-FAILURE.txt`.
