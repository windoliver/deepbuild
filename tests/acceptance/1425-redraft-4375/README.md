# Blind redraft of #1425's acceptance tests after #4375

#4375 retires the separate panel host and its text tree format. #1425's criteria still stand, so this folder judges
each one again, through surfaces that outlive #4375. It was written by a redraft job that saw only the issue, the
design, the base commit (origin/main `a5b319ce2`) and #4375's acceptance README. No implementation of #4375 existed
when it was written. The implementer doesn't edit these files.

## What was read

- #1425's issue body (eight criteria) and `tests/acceptance/1425/`: `README.md`, `app/panels.rs`, `helpers.ts`,
  `imports.test.ts`, `app.test.ts`, `lint.test.ts`, `ac3-redraft/{README.md,ac3.rs}`, `fixtures/`, `base-trees/`,
  `capture-base-trees.ts` and `BASE-FAILURE.txt`.
- #4375's acceptance README, `runtime.mjs`, `trust.test.mjs` and `lane.json`. They define `panel-check` with no
  `--host`, its `--serve` protocol, and `deep-panel-runtime bench|scroll`.
- Base code these tests reach: `deep_app::{mount_panel, new_runtime}`, `admit`/`fetched_dependency` and the
  `panel-load-unchecked` plant in `crates/deep-app/src/lib.rs`; `panel_module.rs` (the catalog check, the
  `panel-per-frame-unchecked` plant); `panel_check.rs` (flags, report, `--serve`); `deep_replica::kit::panel`;
  `crates/deep-app/panel-catalog.json`; `scripts/lanes-lists.mjs`.
- `tests/acceptance/1425-redraft-1830/`, which imports `../1425/helpers.ts`. See "What a reviewer may revisit".

## Old test → new test → criterion

| Old test | New test | Criterion |
|---|---|---|
| `imports.test.ts` › all 12 panels and the guide's sample import only `@deepbuild/panel` | `imports.test.mjs` › all 12 panels and the guide's sample import only @deepbuild/panel | AC1 `#1425.3d839088` |
| (the import scan had no planted twin) | `imports.test.mjs` › planted: a panel whose script imports "gpui-kit" fails the import check, naming its file and line | AC1 |
| `imports.test.ts` › each panel tree byte-equal to `base-trees/<panel>.txt` | `imports.test.mjs` › each one's panel tree holds the merge base's kinds and texts, node for node | AC1 |
| `app/panels.rs` AC1_SLOTS › the view each panel registers draws the merge base's tree, byte for byte | `imports.test.mjs` › the view each panel registers in a slot holds the merge base's kinds and texts, node for node | AC1 |
| (none) | `imports.test.mjs` › planted: a panel whose text changed fails the tree comparison, naming the node | AC1 |
| Byte equality with the retired text format | **no_counterpart**: the format is gone. `base-trees.json` keeps the same trees' kinds, texts and nesting as data, converted once from `../1425/base-trees/*.txt` | AC1 |
| `app/panels.rs` AC2_PACK | `panels.rs` › AC2_PACK, same name | AC2 `#1425.782e7a69` |
| `app/panels.rs` AC2_LOAD | `panels.rs` › AC2_LOAD, same name | AC2 |
| `app/panels.rs` AC2_PLANT | `panels.rs` › AC2_PLANT, same name (plant `panel-load-unchecked`) | AC2 |
| `app/panels.rs` AC3_OFF and `ac3-redraft/ac3.rs` | `panels.rs` › AC3_OFF: typo = a catalog component's last letter doubled, from its `example`; the control spelled right passes pack and load | AC3 `#1425.229fbfbb` |
| `app/panels.rs` AC3_RENDERS | `renders.test.mjs` › every catalog name renders in light and dark, its tree holding a node of its kind | AC3 |
| (none) | `renders.test.mjs` › planted: a panel that draws a plain div where the catalog name goes fails the render judge | AC3 |
| The toolkit stand-in pixel check in AC3_RENDERS | **no_counterpart**: it compared against the toolkit's own drawing, through the retired host | AC3 |
| `app/panels.rs` AC5_LOAD, plus `app.test.ts` reading `load.json` | `panels.rs` › AC5_LOAD writes `$DEEP_1425_OUT/load.json` as `{panel: {checkedMs: [5], uncheckedMs: [5]}}`, RUNS=5, LOADS=15 | AC5 `#1425.30ab78a9` |
| `app/panels.rs` AC7_PACK | `panels.rs` › AC7_PACK (`scripted-cells` names `DataTable`, `scripted-rows` names `list`) | AC7 `#1425.711d0cb9` |
| `app/panels.rs` AC7_PLANT | `panels.rs` › AC7_PLANT (plant `panel-per-frame-unchecked`) | AC7 |
| `lint.test.ts` AC6 tests via `pinnedInventory` (the pinned toolkit's `component-inventory.json` read through `cargo metadata`) | **no_counterpart**: after #4375 the panel runtime isn't the toolkit and the pinned inventory isn't read by anything a panel reaches. "A toolkit bump with a new component on neither list" has no toolkit list to bump | AC6 `#1425.1d938ac0` |
| `lint.test.ts` AC4, AC8 | unchanged; they don't touch the retired host | AC4, AC8 |
| `helpers.ts` › `buildHost`, `serve` | replaced by `panels.mjs` › `appWithRuntime`, `firstTree` (panel-check without `--host`, `--serve`) | AC1, AC3 |

The fixtures stay in `../1425/fixtures/` (`imports-gpui-kit`, `scripted-cells`, `scripted-rows`). `panels.rs` reads
them in place.

## The surface the implementer provides

Existing surfaces used as they are: `deep_replica::kit::panel`, `deep_app::new_runtime`, `deep_app::mount_panel`
(called by name, its error formatted with `{:#}`), `deep_replica::{headless_context, repo_root, shell::window_options}`,
the plants `DEEP_HUB_PLANT=panel-load-unchecked` and `panel-per-frame-unchecked`, and #4375's
`deep-app panel-check` with no `--host`, including `--serve` and `invalidate` → `{tree}`.

New, minimal, and only on `panel-check` with no `--host`:

- `--theme light|dark`: the app's chrome is forced to that theme before the panel's first render. With no flag the
  theme is unchanged from today. Any other value exits 2 naming the flag.
- `--slot <name>`: the panel's tree is the view the panel registers for `<name>` (`canvas`, `needs-you`, `home`,
  `line`, `sidebar`, `tab`), as `deep.registerView` gives it. That replaces the panel's own root. A panel that registers
  no view for `<name>` exits 1 with an `error` naming the slot.
- `--record <events.jsonl>`: the record reader holds this fixture, as the replica's does, so `needs_you()` and
  `sessions()` answer from it. The tests pass `docs/spikes/338/fixtures/needs-you.events.jsonl`, the record the base
  trees were captured with.
- Under `--serve`, `{tree}` is the slot's tree when `--slot` is given.

The tree comparison judges `kind`, `text` and `children` in order. It ignores `key` and `bounds`.

## How to run

```sh
export PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
scripts/lease cargo test --locked -p deep-replica --test acceptance_1425_redraft_4375
scripts/lease node --test --test-concurrency=1 tests/acceptance/1425-redraft-4375/imports.test.mjs tests/acceptance/1425-redraft-4375/renders.test.mjs
```

The node tests build `cargo build --release --locked -p deep-panel-runtime -p deep-app --features deep-app/panel-check`
once per process. A filter argument picks Rust tests by a part of their name, for example `-- 782e7a69`.

## Registration

`[[test]]` in `crates/deep-replica/Cargo.toml` (it uses the crate's existing dev-dependencies: `deep-app` with
`env-plants`, `gpui-kit` with `test-support`, `serde_json`):

```toml
[[test]]
name = "acceptance_1425_redraft_4375"
path = "../../tests/acceptance/1425-redraft-4375/panels.rs"
harness = false
```

`scripts/lanes-lists.mjs`:

```js
redrafted['tests/acceptance/1425/app/panels.rs'] = 'tests/acceptance/1425-redraft-4375/'; byHand.push('tests/acceptance/1425/app/panels.rs');
redrafted['tests/acceptance/1425/ac3-redraft/ac3.rs'] = 'tests/acceptance/1425-redraft-4375/'; byHand.push('tests/acceptance/1425/ac3-redraft/ac3.rs');
redrafted['tests/acceptance/1425/imports.test.ts'] = 'tests/acceptance/1425-redraft-4375/'; byHand.push('tests/acceptance/1425/imports.test.ts');
redrafted['tests/acceptance/1425/app.test.ts'] = 'tests/acceptance/1425-redraft-4375/'; byHand.push('tests/acceptance/1425/app.test.ts');
redrafted['tests/acceptance/1425/lint.test.ts'] = 'tests/acceptance/1425-redraft-4375/'; byHand.push('tests/acceptance/1425/lint.test.ts');
```

`lint.test.ts` moves to by-hand only for its AC6 tests. Its AC4 and AC8 tests still pass after #4375 when run by hand.

## Base run

See `BASE-FAILURE.txt`. At the base:

- The two import tests pass. The panels already import only `@deepbuild/panel`, as #1425 left them.
- The five tree and render tests BLOCK: `deep-panel-runtime` doesn't exist, so the app with the runtime can't be built.
- `panels.rs` was not run. Registering it needs an edit to `crates/deep-replica/Cargo.toml`, which this job may not
  make, so its base run is BLOCKED. At the base, AC2, AC3_OFF and AC7 use only surfaces that already exist, so
  they are expected to pass there.

## What a reviewer may revisit

- `tests/acceptance/1425-redraft-1830/budgets.test.ts` imports `buildHost`, `serve` and `rustSuite` from
  `../1425/helpers.ts`, and reads `acceptance_1425`'s AC5 `load.json`. It breaks with #4375 and needs its own redraft.
  This one writes `load.json` in the same shape, to the same `$DEEP_1425_OUT`.
- AC6 as `no_counterpart`. A possible successor: the catalog's `core`, `components` and `not_offered` checked against
  what `@deepbuild/panel` serves. That's a new criterion, not a redraft, so it's not written here.
- `panels.rs` opens its window with the toolkit's `open_window`, `Render`, `Window` and `Context`, as `mount_panel`'s
  signature needs. If #4375 changes that signature, this harness's window is the part to change.
- The three new `panel-check` flags. If #4375 gives `deep-drive` a `launch.theme` and the slot view's tree, those
  could replace `--theme` and `--slot`.
- Converting the trees to `base-trees.json` dropped the old format's keys and bounds. The comparison judges kinds,
  texts and nesting only.
