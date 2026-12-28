# Blind redraft of #338's fork check, after #4375 retires gpui-shell

This folder redrafts the "no fork" scope check of #338: the one `canvasProblems` → `forkProblems` runs in `tests/acceptance/338/spike.test.mjs` (`scope: the canvas is a component in gpui-shell's registry … with no fork`), and an earlier redraft's `tests/acceptance/338-redraft-4375/fork.test.mjs`, which asked for `gpui-component` gone from `Cargo.lock`. It was drafted blind from #4375's body and its amendments, #338's criteria and its judge (`tests/acceptance/338/README.md`, `validate.mjs`, `spike.test.mjs`, `validator.test.mjs`, `docs/spikes/338/record.json`) at the base `5aee25592`.

#338's scope says gpui-kit comes from upstream at a commit, with no fork. #4375 retires gpui-shell, so the old check's `UPSTREAM_CRATES = ['gpui-kit', 'gpui-shell']` would fail once gpui-shell is gone. #4375's amendment of 2026-12-04 ("Amend AC1 + blind redraft") keeps a `Cargo.lock` entry for `gpui-component` when gpui-kit alone lists it, because cargo writes a disabled weak optional dependency into the lock (rust-lang/cargo#10801). So the earlier redraft, which wanted no `gpui-component` in the lock at all, asks for more than the amended criterion does.

## What it checks

At the real repo root, resolved from this file's location:

- `Cargo.lock` holds exactly one `gpui-kit` package, with a source starting `git+https://github.com/longbridge/gpui-kit?rev=`.
- `Cargo.lock` holds no `gpui-shell` package.
- No lock package other than `gpui-kit` lists `gpui-component` in its `dependencies`. The `gpui-component` package itself may stay.
- No `Cargo.toml` at the root or in `crates/*/` has a `[patch]` table, or a `path =` dependency named `gpui`, `gpui-kit`, `gpui-shell` or `gpui-component`. These are the same manifest rules as `forkProblems` in `../338/validate.mjs`, with `gpui-component` added. They're copied rather than imported, because `forkProblems` also asks the lock for `gpui-shell`.

The planted twin feeds in-memory locks and manifests to the same judge. Each wrong plant must be refused, with its problem named: a forked gpui-kit URL, a path gpui-kit, a `[patch]` table, a left-over `gpui-shell`, and a `gpui-component` that a package other than gpui-kit depends on. A clean plant must pass: gpui-kit from upstream, plus a `gpui-component` that only gpui-kit lists.

| Old test | New test | Criterion |
|---|---|---|
| `tests/acceptance/338/spike.test.mjs`: `scope: the canvas is a component in gpui-shell's registry … gpui-kit and gpui-shell come from upstream at a commit, with no fork` (its `forkProblems` part) | `fork.test.mjs`: `#338 scope after #4375: Cargo.lock pins one gpui-kit from upstream at a commit, holds no gpui-shell, lists gpui-component under gpui-kit alone, and no crate manifest patches gpui-kit or takes a gpui crate from a path` | #338 scope: no fork. #4375 AC1 as amended 2026-12-04 (no gpui-shell in the lock; gpui-component listed by gpui-kit alone) |
| `tests/acceptance/338/validator.test.mjs`: `gpui-shell from a fork`, `gpui-shell vendored into the workspace`, `a [patch] table`, `a path dependency` | `fork.test.mjs`: `#338 scope after #4375: planted locks and manifests … are each refused by name, and a clean plant passes` | the same, planted twin |
| `tests/acceptance/338-redraft-4375/fork.test.mjs` (gpui-component gone from the lock) | both tests above | the same; the amendment lets gpui-kit's weak `gpui-component` entry stay |

Out of scope here: `vendor/` and `cargo tree -i gpui-component`. Those belong to #4375's own AC1 tests. This folder only judges the lock and the manifests.

## How to run

```
node --test tests/acceptance/338-redraft-4375-lock/
```

It's fast and reads files only. It builds nothing and needs no `lane.json`.

## Registration

```js
redrafted['tests/acceptance/338-redraft-4375/fork.test.mjs'] = 'tests/acceptance/338-redraft-4375-lock/'; byHand.push('tests/acceptance/338-redraft-4375/fork.test.mjs');
```

## Base run

At the base `5aee25592`, the real-repo test fails, for the expected reason. The lock still holds `gpui-shell` (from the same upstream commit as gpui-kit), and `gpui-shell` lists `gpui-component`. Nothing else fails: gpui-kit is pinned upstream at `e97fe438…`, and no crate manifest has a `[patch]` table or a gpui path dependency. The `[patch]` tables in `.cargo/config.toml` (for `gpui-pre*` and mitex) are outside the manifests #338 names. The planted twin passes, all six plants. `BASE-FAILURE.txt` holds that run.
