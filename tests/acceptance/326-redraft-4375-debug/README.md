# #326's panels suite for #4375, redrafted again to build env-plants in debug

This folder replaces the node files of `tests/acceptance/326-redraft-4375/`. Those files can never pass on a correct program. Their `helpers.mjs` builds both binaries in release with `env-plants` on:

- `cargo build --release --locked -p deep-app --features deep-app/panel-check,deep-app/env-plants`
- `cargo build --release --locked -p deep-replica --features deep-replica/env-plants --bin deep-replica`

#1408 AC2 (`tests/acceptance/1408/release.test.ts`) requires that build to fail. `crates/deep-app/src/lib.rs` and `crates/deep-replica/src/lib.rs` carry `#[cfg(all(feature = "env-plants", not(debug_assertions)))] compile_error!(…)`. So every test fails as BLOCKED, even on a correct #4375. The plants these tests set (`DEEP_HUB_PLANT=panel-kit-network-only`, `DEEP_HUB_PLANT=panel-kit-overlays-unchecked`, `panel-check --planted unclipped`) live behind `env-plants`, so the binaries must be debug builds.

## What changed

- **The two builds in `helpers.mjs`:**
  - `--release` is dropped from both builds and from their BLOCKED messages.
  - `--locked`, the packages, the features and the bin stay the same.
  - The executable is still read from cargo's `compiler-artifact` JSON message.
- **One test in `cards.test.mjs` is redrafted, for a second dispute.** The old planted test `planted: a kit that skips the overlay and catalog names fails on the dialog first, naming it` can't pass on a correct #4375. Its planted kit must still refuse the dialog for some reason, as explained below.

`dependency.test.mjs`, `faults.test.mjs`, `fixtures/` and the other three tests in `cards.test.mjs` are byte-for-byte copies. Their titles, criterion tags, expected values, fixtures, plant names and surfaces are unchanged. No test here is timed, so a debug build makes no budget meaningless.

### The redrafted planted test

After #4375 the `@deepbuild/panel` module exports only the catalog's offered names. A panel importing `Dialog` therefore fails to link in the runtime, with `SyntaxError: Could not find export 'Dialog' in module '@deepbuild/panel'`. That error names `Dialog`.

So a kit with its OVERLAYS rule and catalog check both lifted still refuses the dialog fixture, naming it, at its headless load. The old test asserted `dialog: not refused` and bailed as `BLOCKED: the planted kit still refused every overlay` whenever every overlay was refused, so it failed on a correct program forever.

The new test judges where the refusal comes from, not whether one exists:

- **Title:** `planted: a kit that skips its overlay rule and catalog check no longer refuses the dialog as an overlay that could cover the question card, and fails on the dialog first, naming it`
- **Criterion:** `#326.b3443ee3`
- **Plant:** the same, `DEEP_HUB_PLANT=panel-kit-overlays-unchecked`.
- **Judge `judgeOverlayRule`:** an overlay passes only when the kit refuses it with a message that names it and holds `question card`.
  - The kit's OVERLAYS rule gives that message: `panel@1 refused this panel: it uses Dialog, a dialog, which gpui-shell draws outside its parent, where it could cover the question card`.
  - So does the catalog's `not_offered` reason, `It draws outside its parent, where it could cover the question card.`
  - A link error that only names the export doesn't hold it.
- **Expected values:**
  1. Unplanted, the real kit's refusal of the dialog passes the judge. Otherwise the plant means nothing.
  2. Under the plant, at least one overlay fails the judge.
  3. The first failure is the dialog's, as `dialog: not refused` or `dialog: refused, but not as an overlay that could cover the question card`. This matches #326's "a host that clips only ordinary paints fails on the dialog, naming it".
  4. The failure line starts with `dialog`, so it names the dialog.
- **A correct program:** the kit's own rule refuses the dialog naming the question card, and the plant removes that rule and the catalog check. What's left is at most the runtime's link error, which fails the judge on the dialog first. The test then passes.
- **A wrong program:** a kit with no overlay rule, refusing the dialog only by the link error or not at all, fails the unplanted step.
- **The surface:**
  - Unchanged: `deep-replica --panel-kit`'s `names` line and the plant.
  - The one wording requirement, already true at the base: the kit's overlay refusal names the component and says it could cover the `question card`.
  - The plant must lift every refusal that carries those words, both the OVERLAYS rule and the catalog's `not_offered` reason. No new flag, plant or output is added.

`hub.rs` and `subscription.rs` are unaffected. They build through `cargo test`, which is a debug build, and they name no `env-plants` build. They stay in `tests/acceptance/326-redraft-4375/`, and its README still registers them.

## What was read

- Issues #4375, #326, #3233 and #1408, and the design sections that `node scripts/design-section.mjs --issue 4375` prints.
- `tests/acceptance/326-redraft-4375/` in full.
- `tests/acceptance/1408/release.test.ts`, plus the `compile_error!` lines in `crates/deep-app/src/lib.rs` and `crates/deep-replica/src/lib.rs`, and the `env-plants` features in both crates' `Cargo.toml`, at base `2d3d772a4`.
- For the planted test: the base's overlay message in `crates/deep-replica/src/kit.rs` `panel()` (`OVERLAYS`), the catalog refusal in `crates/deep-app/src/panel_module.rs`, the `not_offered` reasons in `crates/deep-app/panel-catalog.json`, and #4375's design line "A panel imports only `@deepbuild/panel` … exports … the components on a checked-in catalog".

No implementation of #4375 was read.

## Old test → new test → criterion

| Old test (`326-redraft-4375/`) | New test (`326-redraft-4375-debug/`) | Criterion |
|---|---|---|
| `cards.test.mjs`: `the kit refuses each overlay component, naming it, and the app refuses to load it, naming it` | `cards.test.mjs`: same title | `#326.b3443ee3` |
| `cards.test.mjs`: `a layout twice its slot and one that grows toward the card are refused as outside_panel or over_card, and the card's interior equals the card alone` | `cards.test.mjs`: same title | `#326.b3443ee3` |
| `cards.test.mjs`: `planted: a kit that skips the overlay and catalog names fails on the dialog first, naming it` | `cards.test.mjs`: `planted: a kit that skips its overlay rule and catalog check no longer refuses the dialog as an overlay that could cover the question card, and fails on the dialog first, naming it` (redrafted, see above) | `#326.b3443ee3` |
| `cards.test.mjs`: `planted: a check that neither clips nor flags the layout fails on the panel twice its slot first, naming it` | `cards.test.mjs`: same title | `#326.b3443ee3` |
| `dependency.test.mjs`: `a panel whose manifest lists a git dependency is refused at install, naming pad-326, and reaches no host` | `dependency.test.mjs`: same title | `#326.0a9b47e1` |
| `dependency.test.mjs`: `loading that panel makes no network request and fetches nothing to disk` | `dependency.test.mjs`: same title | `#326.0a9b47e1` |
| `dependency.test.mjs`: `planted twin: the same panel with no dependency passes the kit and loads` | `dependency.test.mjs`: same title | `#326.0a9b47e1` |
| `faults.test.mjs`: `the kit refuses each of the four fault panels with its own message` | `faults.test.mjs`: same title | `#326.d4575f10` |
| `faults.test.mjs`: `planted: a kit that blocks only the network fails, naming program, focus and draw in that order` | `faults.test.mjs`: same title | `#326.d4575f10` |
| `subscription.rs`: `a_view_with_its_own_subscription_disagrees` | not redrafted: it stays in `326-redraft-4375/` | `#326.2ba76db1` |

The surface the implementer provides is the one `tests/acceptance/326-redraft-4375/README.md` describes. The only difference is that the binaries carrying the plants are debug builds.

## How to run

```sh
export PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
scripts/lease node --test --test-concurrency=1 tests/acceptance/326-redraft-4375-debug/cards.test.mjs tests/acceptance/326-redraft-4375-debug/dependency.test.mjs tests/acceptance/326-redraft-4375-debug/faults.test.mjs
```

The tests build these binaries with cargo, in debug:

- `deep-app --features deep-app/panel-check,deep-app/env-plants`
- `deep-replica --features deep-replica/env-plants --bin deep-replica`

## Registration

In `scripts/lanes-lists.mjs`:

```js
redrafted['tests/acceptance/326-redraft-4375/cards.test.mjs'] = 'tests/acceptance/326-redraft-4375-debug/';
byHand.push('tests/acceptance/326-redraft-4375/cards.test.mjs');
redrafted['tests/acceptance/326-redraft-4375/dependency.test.mjs'] = 'tests/acceptance/326-redraft-4375-debug/';
byHand.push('tests/acceptance/326-redraft-4375/dependency.test.mjs');
redrafted['tests/acceptance/326-redraft-4375/faults.test.mjs'] = 'tests/acceptance/326-redraft-4375-debug/';
byHand.push('tests/acceptance/326-redraft-4375/faults.test.mjs');
```

`326-redraft-4375/helpers.mjs` is then used only by the replaced files. `hub.rs` and `subscription.rs` stay registered as that folder's README says.
