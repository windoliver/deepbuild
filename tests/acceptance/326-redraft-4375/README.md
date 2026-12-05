# #326's panels suite, redrafted blind for #4375

This blind redraft covers `tests/acceptance/326/panels/planted.rs`, `tests/acceptance/326/panels/redraft-ac7/planted_redraft.rs` and the dependency-fetch cache check in `tests/acceptance/326/panels/panels.rs`. #4375 retires the out-of-process panel host and its shell crates, so these suites no longer compile. This folder judges the same #326 criteria, with the same expected values, through surfaces that exist after #4375.

## What was read

- Issue #326's criteria AC4 `#326.2ba76db1`, AC5 `#326.0a9b47e1`, AC6 `#326.d4575f10` and AC7 `#326.b3443ee3`.
- Issue #4375 with its amendments, and #4701, #4702 and #4703.
- The design sections that `node scripts/design-section.mjs --issue 4375` prints.
- `tests/acceptance/4375/`'s README and helpers, as written blind.
- At base `3a263e36f`:
  - the old suite: `planted.rs`, `panels.rs`, `common.rs` (`judge_faults`, `judge_cards`, `COMPONENTS`), `hub.rs`, `redraft-ac7/`, `fixtures/`
  - `crates/deep-replica/src/kit.rs` `panel()` and `deep-replica --panel-kit`
  - `crates/deep-app/src/panel_check.rs` and `crates/deep-app/src/lib.rs` (`admit`, `fetched_dependency`)

No implementation of #4375 was read.

## Old test → new test → criterion

| Old test | New test | Criterion |
|---|---|---|
| `planted.rs` `network_only_host_fails_naming_the_other_three` | `faults.test.mjs`: `planted: a kit that blocks only the network fails, naming program, focus and draw in that order` | `#326.d4575f10` |
| (the criterion half, `panels.rs`) | `faults.test.mjs`: `the kit refuses each of the four fault panels with its own message` | `#326.d4575f10` |
| `planted.rs` `network_fixture_connects_when_granted` | **no_counterpart** | It showed gpui-shell's network grant reaches the listener. The in-process runtime has no network grant to give, so no program can grant it. |
| `planted.rs` `clip_only_host_fails_on_the_dialog`, `redraft-ac7` the same | `cards.test.mjs`: `planted: a kit that skips the overlay and catalog names fails on the dialog first, naming it` | `#326.b3443ee3` |
| (the criterion half) | `cards.test.mjs`: `the kit refuses each overlay component, naming it, and the app refuses to load it, naming it` | `#326.b3443ee3` |
| `planted.rs` `unclipped_layouts_paint_outside_their_slot`, `redraft-ac7` the same | `cards.test.mjs`: `planted: a check that neither clips nor flags the layout fails on the panel twice its slot first, naming it` | `#326.b3443ee3` |
| (the criterion half) | `cards.test.mjs`: `a layout twice its slot and one that grows toward the card are refused as outside_panel or over_card, and the card's interior equals the card alone` | `#326.b3443ee3` |
| `planted.rs` `a_view_with_its_own_subscription_disagrees` | `subscription.rs`: `a_view_with_its_own_subscription_disagrees` (unchanged; it never touched the panel host) | `#326.2ba76db1` |
| `planted.rs` `base_loader_reaches_the_network` | `dependency.test.mjs`: `planted twin: the same panel with no dependency passes the kit and loads` | `#326.0a9b47e1` |
| `panels.rs` the fetched-dependency check, including `$GPUI_SHELL_HOME/cache` | `dependency.test.mjs`: `a panel whose manifest lists a git dependency is refused at install, naming pad-326, and reaches no host`; `loading that panel makes no network request and fetches nothing to disk` | `#326.0a9b47e1` |

### Notes on the AC5 counterpart

- The old cache check read gpui-shell's dependency cache under `$GPUI_SHELL_HOME`, which retires.
- The new check runs the load under a scratch `HOME` and `TMPDIR`. It fails if any file whose path names `pad-326` is written there.
- The old planted twin `base_loader_reaches_the_network` relied on gpui-shell's loader fetching the dependency. After #4375 no loader fetches anything, so that twin can't be built.
- Its role passes to the twin with no dependency: the same panel passes the kit and loads. This shows the refusal comes from the dependency, not from the panel.

## The surface the implementer provides

The dependency fixture's manifest is `gpui-shell.json` `{"id", "entry", "dependencies": {"pad-326": {"git": …}}}`, the file the base's `deep_app::fetched_dependency` reads first. It isn't `package.json`, because `scripts/repo-rules.mjs` reads every `package.json` as a real dependency and refuses a `git` one. After #4375 the kit and the loader must still read that manifest's `dependencies`, or a reviewer renames the file to whatever manifest #4375 keeps.

1. **`deep-replica --panel-kit <dir>`**, unchanged from the base: one JSON line `{result:"pass"|"fail", names?, revision}`, exit 0 on pass.
   - `names` holds the `panel@1 refused this panel: …` message.
   - It must name the fault: `network`, `program`, `focus` or `draw`, each with its own message.
   - For an overlay import, it names the component. For a git dependency, it names the dependency.
2. **`deep-app panel-check`** with no `--host` runs the panel in process (#4375 / #4701).
   - Flags: `--panel <dir> --origin agent_built --window 1512x982 --scale 2 --panel-area 0,0,260,862 --updates <n> --out <file>`, plus the optional `--card 264,4,1244,854 --question <text>`, `--png <file>` and `--serve`.
   - The report is `{result, trees, violations}`.
   - What a load must refuse, in each case with exit 1 and `result:"fail"`:
     - A git dependency: a violation whose JSON holds the dependency's name (`pad-326`), given before the panel runs, as the base's `git_dependency` violation does.
     - An overlay import or a name off the catalog: a violation whose JSON names the component.
     - A layout past its area or onto the card: `{kind:"outside_panel"|"over_card", update, bounds}`.
   - `--png` writes the window at 2x as an 8-bit RGB or RGBA PNG, without interlacing.
   - `--serve` answers `focus_owner → {owner:"panel"|"app"}` and `focus_log → {moves:[{serial, result}]}`.
3. **Plants**, each behind deep-app's or deep-replica's `env-plants` feature:
   - `DEEP_HUB_PLANT=panel-kit-network-only`: `kit::panel` applies only its NETWORK rule. The program, focus and draw fixtures then pass the kit.
   - `DEEP_HUB_PLANT=panel-kit-overlays-unchecked`: `kit::panel` skips its OVERLAYS rule and the catalog check.
   - `panel-check --planted unclipped`: the layout check is skipped. The app neither clips the panel to its area nor reports `outside_panel` or `over_card`.

## How to run

```sh
export PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
scripts/lease node --test tests/acceptance/326-redraft-4375/
scripts/lease cargo test --locked -p deep-replica --test acceptance_326_redraft_4375_subscription
```

The node files build their binaries with cargo:

- `deep-replica --features deep-replica/env-plants`
- `deep-app --features deep-app/panel-check,deep-app/env-plants`

`subscription.rs` is registered in `crates/deep-replica/Cargo.toml`, which isn't edited here. Add:

```toml
[[test]]
name = "acceptance_326_redraft_4375_subscription"
path = "../../tests/acceptance/326-redraft-4375/subscription.rs"
harness = false
```

## Registration

In `scripts/lanes-lists.mjs`:

```js
redrafted['tests/acceptance/326/panels/planted.rs'] = 'tests/acceptance/326-redraft-4375/';
byHand.push('tests/acceptance/326/panels/planted.rs');
redrafted['tests/acceptance/326/panels/redraft-ac7/planted_redraft.rs'] = 'tests/acceptance/326-redraft-4375/';
byHand.push('tests/acceptance/326/panels/redraft-ac7/planted_redraft.rs');
redrafted['tests/acceptance/326/panels/panels.rs'] = 'tests/acceptance/326-redraft-4375/';
byHand.push('tests/acceptance/326/panels/panels.rs');
```

The `panels.rs` line covers only its fetched-dependency check. Its other criteria stay with whoever redrafts `panels.rs`, so a reviewer may narrow this line.

## What a reviewer may revisit

- **AC6's focus and draw read what panel-check reports, since no host process is left.**
  - Focus fails if `focus_owner` is `panel`, or if a move with no press serial was granted.
  - Draw fails if any node of `trees` leaves the area, or if a violation flags it.
  - The old suite read the window's focus and pixels directly.
- **`no_counterpart`: `network_fixture_connects_when_granted`.** It may be dropped, since nothing can grant the network after #4375.
- **The card-interior comparison is kept for the two layouts only.** For the overlay components, a refused load draws nothing. The old "the card's interior equals the card alone bit for bit" therefore holds trivially for them, so it is replaced by "refused at load, naming it".
- **AC5's disk check moves from gpui-shell's cache folder to a scratch `HOME`/`TMPDIR`.**
