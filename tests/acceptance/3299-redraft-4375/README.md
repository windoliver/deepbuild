# #3299 blind redraft for #4375: the files a panel load writes leave deep-show's next build fresh

A blind redraft of `tests/acceptance/3299/`. #4375 retires the panel host and gpui-shell. The redraft job read only issue #4375 with its `### Amendments`, its follow-ups #4701, #4702 and #4703, #4375's blind suite (`tests/acceptance/4375/`, its README's "The surface the implementer provides"), the brief, and the base. Per AGENTS.md the implementer doesn't edit these files. A dispute goes to a blind redraft.

## What was read

- Issue #3299 (`gh issue view 3299`): its three criteria and its Proof line.
- The old suite: `tests/acceptance/3299/` (README, `helpers.mjs`, the three test files, `twins.json`, both twins, `lane.json`, `BASE-FAILURE.txt`).
- At the base: `crates/deep-show/build.rs` (`source_digest`, `walk`; since #3299 it watches each file it digests, never a folder, and skips hidden entries and whatever `.gitignore` names), `.gitignore` lines 15-29, `crates/deep-app/src/panel_module.rs` (`SERVED = "@deepbuild/panel.js"`, `PAGE_ENTRY = ".deepbuild-page.js"`), `crates/deep-app/src/panel_check.rs` (flags), and `crates/deep-app/panels/*/`.
- The worktree's HEAD is `3a263e36f`. The brief's base `a5b319ce2` is an ancestor of it, 8 commits back.

## Why it is redrafted

AC1 and AC3 name "the gitignored files gpui-shell writes into a panel folder", fixed as `gpui-kit.d.ts`, `jsconfig.json` and `@deepbuild/panel.js` in the old `helpers.mjs`. After #4375 nothing writes gpui-shell's typings. The criterion's intent still holds on its successor: a load of a panel must not make deep-show's next build stale or move its digest. The redraft therefore takes the file set from the real successor instead of a fixed list. It loads each folder of `crates/deep-app/panels/` in place through `deep-app panel-check` with no `--host` (#4375's surface 2). Every file that load adds or changes in the folder is one the criterion is about. `@deepbuild/panel.js` is always added, because DeepBuild writes it at the base (`panel_module::serve`) and `.gitignore` names `**/@deepbuild/`. Every file is put back as it was found.

AC2 (`#3299.57c89932`) never named gpui-shell or the host: it changes `crates/deep-canvas-loop/src/lib.rs` and `crates/deep-app/panels/claude-code/main.js` and builds deep-show. It runs unchanged from `tests/acceptance/3299/ac2-source-change.test.mjs` and is not redrafted.

## Old test → new test → criterion

| Old test | New test | Criterion |
|---|---|---|
| `3299/ac1-panel-files.test.mjs`: writing gpui-kit.d.ts, jsconfig.json and @deepbuild/panel… leaves the next build fresh | `ac1-panel-files.test.mjs`: writing the gitignored files a panel load writes into the panel folders of crates/deep-app leaves the next build of deep-show fresh | AC1 `#3299.44ab2e7a` |
| `3299/ac1-panel-files.test.mjs`: deleting them leaves the next build fresh | `ac1-panel-files.test.mjs`: deleting them leaves the next build of deep-show fresh | AC1 `#3299.44ab2e7a` |
| `3299/ac1-panel-files.test.mjs`: the digest is the same with and without them | `ac1-panel-files.test.mjs`: deep-show's source digest is the same with and without them | AC1 `#3299.44ab2e7a` |
| `3299/ac2-source-change.test.mjs` (both tests) | unchanged, still run from `tests/acceptance/3299/` | AC2 `#3299.57c89932` |
| `3299/ac3-planted-watch.test.mjs` | `ac3-planted-watch.test.mjs`: a build script that watches the whole crates/deep-app folder fails the first criterion on the files a panel load writes, naming cargo's rerun for it | AC3 `#3299.acbee1fc` |

Expected values are the old suite's: no deep-show build script run and no unit compiled after writing or after deleting; the same `DEEP_SOURCE_DIGEST` with and without the files; and under the planted watch, a failing writing part that carries cargo's `stale: changed "…/crates/deep-app"`.

The builds, fingerprint reading and put-back come from `../3299/helpers.mjs` (`build`, `warm`, `touch`, `keeping`, `unfresh`, `scriptRan`, `panelFolders`), imported as they are. They are not copied.

## Twins

- AC1: its wrong program is the base before #3299's fix, and the AC3 planted watch is exactly that program. AC3's test runs AC1's sequence under the planted watch and asserts that it fails. So AC1's tests fail on a wrong program through AC3.
- AC3: `plant-misses-main`, copied from `tests/acceptance/3299/twins/` byte for byte. It is a `crates/deep-show/build.rs` whose first `fn main() {` is in a module cargo never runs, so the plant watches nothing and AC3's test must fail. It is laid over the change whole. If #4375 changes `build.rs`, the twin is stale and needs a redraft, as the old suite's README says.
- `digest-lock-only`, AC2's twin, stays in `tests/acceptance/3299/twins/`, since AC2 runs from there.

## The surface the implementer provides

No new surface. The redraft uses #4375's surface 2 as `tests/acceptance/4375/README.md` specifies it:

```sh
target/debug/deep-app panel-check --panel <crates/deep-app/panels/NAME> --origin agent_built --window 1512x982 --scale 2 --panel-area 40,40,800,600 --updates 1 --out <tmp>/check.json
```

- It is built with `cargo build --locked -p deep-app --bin deep-app --features panel-check`.
- With no `--host`, it runs the panel in the app's own process, in `deep-panel-runtime`.
- It must load the panel from the folder it is given, writing any files it writes there, as the app's load does.
- Exit 0 (`pass`) or 1 (`fail`) both count as a load. Any other exit, or a signal, is `BLOCKED` naming the folder and its stderr.
- The verdict and `--out` aren't read. Only the folder's files are, before and after.

## How to run

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
scripts/lease node --test --test-concurrency=1 tests/acceptance/3299-redraft-4375/ac1-panel-files.test.mjs
scripts/lease node --test --test-concurrency=1 tests/acceptance/3299-redraft-4375/ac3-planted-watch.test.mjs
scripts/lease node --test --test-concurrency=1 tests/acceptance/3299/ac2-source-change.test.mjs
```

- You need Node 24 and cargo.
- Each file first builds `deep-app` with `panel-check` and loads every panel folder once, then runs the old suite's sequence of `cargo build --locked -p deep-show` builds in the checkout's own target.
- Files under `crates/deep-app/panels/*/` and `crates/deep-show/build.rs` are written and put back byte for byte. `git status` is as found afterwards.
- `lane.json` runs the folder alone, for the old suite's reason, and lists both files as slow.

## Registration

The implementer adds these lines to `scripts/lanes-lists.mjs`:

```js
redrafted['tests/acceptance/3299/ac1-panel-files.test.mjs'] = 'tests/acceptance/3299-redraft-4375/';
redrafted['tests/acceptance/3299/ac3-planted-watch.test.mjs'] = 'tests/acceptance/3299-redraft-4375/';
byHand.push('tests/acceptance/3299-redraft-4375/');
```

No `[[test]]` target is needed: the suite is node only.

## What a reviewer may revisit

- **The set of files is read from the successor's own load.** If the new runtime writes nothing into a panel folder, the set is `@deepbuild/panel.js` alone. The criterion still asks something real of that file: `.gitignore` names `**/@deepbuild/` at the base, and DeepBuild writes the module there. If #4375 stops writing `@deepbuild/panel.js` and drops its `.gitignore` line, the file is written anyway, which a reviewer may think too strict. The test then fails naming it.
- **`gpui-kit.d.ts` and `jsconfig.json`, by name**, are `no_counterpart`. After #4375 no program writes them. Whether their `.gitignore` lines stay or go is #4375's call, and this suite asks nothing of them.
- **The loader is `panel-check`, not the app's installed-view load.** The app copies installed views to `<root>/app/panels/`, outside the checkout, so it never writes into `crates/deep-app/panels/`. Only a check run in place does, which is the case #3299 names ("any check that loads a panel").
