# Acceptance tests for #4817: one copy of each crate our own manifests ask for

Written blind from issue #4817 (its problem, Scope, five criteria and Proof line), the design it links
(`docs/technical-design.md`: Built to be hard to get wrong; Dogfooding) and the base commit `a6fed84d0`, by a job that
never saw an implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

The issue says every criterion reads `cargo metadata` and the manifests and builds nothing. These tests hold to that:
they run `cargo metadata --offline` (with `--locked` wherever the tree is unplanted), git and plain node, and never
build, test or check Rust.

## What was read

- Issue #4817: problem, Scope, the five criteria, Proof.
- `docs/technical-design.md`: Built to be hard to get wrong; Dogfooding. `AGENTS.md`.
- At the base, for surfaces only: `Cargo.toml`, `.cargo/config.toml` (the `[patch.crates-io]` trees under `vendor/`),
  `vendor/README.md`, `scripts/lanes.mjs` (the lint lane's commands), `scripts/size-ratchet.mjs` and
  `scripts/size-ceilings.json` (a lint-lane check with its list beside it, judged against the merge base with
  `origin/main`), `scripts/repo-rules.mjs` / `scripts/repo-rules.json` (`singleVersion`, the hand-named crates),
  `crates/deep-canvas-marks` and `crates/deep-shell` (the two taffy users), `tests/acceptance/375/` (auto layout's
  suite) and `tests/acceptance/4370-redraft-amended/` (conventions).

## What the base already holds

The issue was written at `705300a61`. Between it and this base, #4382 removed the app's toolkit forks, among them
the carried `vendor/accesskit_macos`. At `a6fed84d0`, `cargo metadata --filter-platform aarch64-apple-darwin` lists
one taffy (0.14.0, asked by `deep-canvas-marks` and `deep-shell`) and no crate of the objc2 0.5 generation. So
`#4817.13ab612d` holds on this base; its first test passes here, and its second test shows the same reading failing
`705300a61`, naming taffy 0.14.0 and 0.15.1 and the nine crates the issue lists. The ten crates the Layout and
Bindings items would have removed are already gone, so `#4817.56b948fa`'s ten fewer must come from elsewhere.

## Surfaces this suite chose (the issue leaves them unnamed)

- **The check** is `node scripts/crate-copies.mjs`, a plain node script in the lint lane (a command in
  `scripts/lanes.mjs`'s lint lane, like `size-ratchet.mjs`). It builds nothing. It finds the tree from its own
  path (`new URL('../', import.meta.url)`), as `size-ratchet.mjs` does, so a copy of the checkout runs its own copy.
- **The list** is `scripts/crate-copies.json`, beside the check: a JSON array of crate names, or a JSON object keyed
  by crate name (its values are the check's own; a planted key gets a copy of the first entry's value). The tests
  read and write only its names.
- **The merge base** the list is judged against is `git merge-base HEAD origin/main`, as `size-ratchet.mjs` reads
  it. A merge base with no list (this base) has none to shrink from.
- **Output.** One finding per line, starting `PASS crate-copies:`, `FAIL crate-copies:`, `BLOCKED crate-copies:`,
  `INVALID crate-copies:` or `INCONCLUSIVE crate-copies:`; indented lines after one (such as `  Fix: …`) belong to
  it. A finding the tests look for may be anywhere in its block. Exit 0 with no FAIL line on a passing tree,
  non-zero on any FAIL. Every run that reads the metadata also prints, for the Mac, the text
  `crate-copies: aarch64-apple-darwin builds <n> crates` inside one of its lines, once, for example
  `PASS crate-copies: aarch64-apple-darwin builds 467 crates from outside crates/, 8 names in two copies, each listed`.
- **Names are whole words** (`taffy` doesn't match `taffy-x`); versions and the manifest are plain substrings
  (`0.13.0`, `crates/deep-canvas-marks/Cargo.toml`, the path from the repo root).

## The count

"The crates built for this Mac" is read as the issue's own count: the packages of `cargo metadata --offline --locked
--format-version 1 --filter-platform aarch64-apple-darwin` reachable from the workspace members over normal and build
edges (dev edges left out), the workspace members themselves not counted ("crates from outside `crates/`"; a crate
under `vendor/` counts). This reading gives 892 at `705300a61`, the issue's number, with 77 names in 89 extra
copies, as the issue says. At this base, `a6fed84d0`, it gives 477, recorded in `build.test.mjs` as `BASE_COUNT`
(`git archive a6fed84d0 Cargo.toml Cargo.lock .cargo crates vendor rust-toolchain.toml` into an empty folder, then
the command above there). So the change builds at most 467, and the check prints the same number the test counts.
The merge base is pinned to `a6fed84d0`, the base this suite was written at, so the test keeps its meaning after the
change lands on main; a later merge base with the same manifests and lock counts the same.

## Criteria to tests

| ID | Criterion | Test (file › name) and what it asserts |
|---|---|---|
| `#4817.13ab612d` | `cargo metadata` for this Mac lists one taffy and no crate of the older bindings generation … | `build.test.mjs` (1) "cargo metadata --filter-platform aarch64-apple-darwin for this tree lists one taffy and no objc2 0.5, block2 0.5, objc-sys or objc2-* 0.2 crate": every package of the filtered metadata. The older generation is `objc-sys`, `objc2` and `block2` at 0.5, and every `objc2-*` but `objc2-encode` at 0.2. (2) "the same reading of the issue's merge base names two taffy and the nine crates …": the same judge on `git archive 705300a61` names exactly taffy 0.14.0 and 0.15.1 and the nine crates. Catches: a second taffy or an objc2 0.5 crate coming back; a judge that names nothing |
| `#4817.68b33721` | The check fails a planted manifest of ours that asks for an older version of a crate the build already holds, naming the crate, both versions and the manifest. It passes the tree after the change | `check.test.mjs` (1) "the check passes this tree": the check run in the checkout exits 0, prints a PASS line and no FAIL line. (2) "with crates/deep-canvas-marks/Cargo.toml planted …": in a copy of the checkout, `crates/deep-canvas-marks/Cargo.toml` gets `planted-older-copy = { package = "<X>", version = "=<older>", default-features = false }` in `[dependencies]`, and `cargo metadata --offline` (unlocked) updates the copy's `Cargo.lock`. X is the first by name of the crates the Mac build holds at exactly two versions that only outside crates ask for (not on the list, not naga or sha2); on this base that is `block-buffer`. The check must exit non-zero with a FAIL line naming X, both versions and `crates/deep-canvas-marks/Cargo.toml`. Catches: no check; a check that reads only `Cargo.lock` or names no asker; one that misses our manifests |
| `#4817.6ff9f11e` | An entry on the check's list that the build no longer holds twice fails, naming it, and so does an entry added beside one the merge base's list lacks | `check.test.mjs` (1) "with taffy, which the build holds once, on the list at the merge base and in the tree, the check fails naming taffy": taffy is added to the list in the copy and committed as the merge base, so only the held-twice rule can fire. (2) "with an entry the tree needs taken off the merge base's list …": the copy's merge base holds the list without its first entry (by name), the tree holds the full list; that entry is still needed, so only the shrink rule can fire, and the check must fail naming it. Catches: a list that only grows; entries never re-checked |
| `#4817.4344b29e` | The layout fixtures and the accessibility suite give the base's results on the change. A fixture whose layout moved is on this issue with both layouts | `layout.test.mjs` "no layout fixture or accessibility test is re-recorded …": against `git merge-base HEAD origin/main`, every file under `tests/acceptance/375/` (auto layout by Taffy, through `deep-layout solve`), `crates/deep-shell/tests/access.rs` (the accessibility tree), `crates/deep-shell/tests/text_layout.rs` (deep-shell's Taffy layout) and the `#[cfg(test)]` module of `crates/deep-canvas-marks/src/layout.rs` is unchanged, none added or removed. Catches: a fixture or expected value re-recorded to fit a moved layout |
| `#4817.56b948fa` | The crates built for this Mac number at least ten fewer than on the merge base, counted by the check | `build.test.mjs` "this tree builds at most 467 crates …": the count above on the tree is at most 467, and the check prints `crate-copies: aarch64-apple-darwin builds <that count> crates` once. Catches: fewer than ten crates removed; a check that counts another way |

## Left for a build-backed run

`#4817.4344b29e`'s main half needs builds, which these tests don't do: run the layout fixtures and the accessibility
suite at the merge base and on the change and compare results, test by test:

```sh
npx vitest run --root tests/acceptance/375 --no-file-parallelism
cargo test --locked -p deep-canvas-marks layout
cargo test --locked -p deep-shell --test access --test text_layout
```

A fixture whose layout moved must be posted on #4817 with both layouts; that is read on the issue, not here.
`layout.test.mjs` only holds that no fixture or expected value was rewritten.

## Run them

```sh
node --test tests/acceptance/4817/build.test.mjs tests/acceptance/4817/check.test.mjs tests/acceptance/4817/layout.test.mjs
```

Node 22 or later, cargo on `PATH` and the crates the lock names in cargo's local registry (`--offline`): a test that
can't read the metadata, or can't plant, fails `INCONCLUSIVE:`. `build.test.mjs` and `check.test.mjs` write under
the OS temp folder: `git archive` exports of `705300a61` and a copy of the checkout (files cloned on APFS; tracked and
untracked, not ignored) with a fresh git repository in it, and delete them after. The copy's git sees no `GIT_*`
variables of the caller. `check.test.mjs` takes about 2 to 3 minutes; the others seconds. `lane.json` runs the folder
alone: cargo locks its package cache, and the copy is large.

## Base

`BASE-FAILURE.txt` is this folder run at the base, in a checkout with only this folder added.
