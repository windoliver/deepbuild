# #1454's refused panel, redrafted blind for #4375

This blind redraft covers `tests/acceptance/1454/panel-redraft/app/refused.rs`, for AC3 `#1454.a94aca43`: "a panel that fails its kit doesn't load, naming the kit".

The old fixture imported `Dialog` from gpui-shell's `gpui-component`, which #4375 retires. After #4375 the loader's catalog check refuses an overlay import at load too, so that fixture can't show what the old suite showed: a panel only the kit refuses still runs.

`fixtures/refused/main.js` imports only `@deepbuild/panel` and fails panel@1 by a rule the loader doesn't share. It calls `fetch` behind `typeof fetch === "function"`, which matches the kit's NETWORK rule `fetch(`. The runtime has no `fetch`, so the panel still runs and draws "Refused overlay panel" in `#7c2d12` on `#fef3c7`, as before.

## What was read

- Issue #1454's AC3.
- Issue #4375 with its amendments, and #4701, #4702 and #4703.
- The design sections that `node scripts/design-section.mjs --issue 4375` prints.
- `tests/acceptance/4375/`'s README.
- At base `3a263e36f`:
  - `tests/acceptance/1454/panel-redraft/` (README, `app/refused.rs`, `refused.test.ts`, the fixture, `BASE-FAILURE.txt`)
  - `crates/deep-replica/src/kit.rs`
  - `crates/deep-app/src/{panel_check,lib}.rs`

## Old test → new test → criterion

| Old (`app/refused.rs`) | New (`refused.test.mjs`) | Criterion |
|---|---|---|
| `the_kit_refuses_the_fixture_for_its_dialog` | `panel@1 refuses the fixture, naming the kit` | `#1454.a94aca43` |
| `the_fixture_loads_and_paints_its_words_in_the_sidebar_slot` | `the refused fixture is real: loaded past any kit, it runs and paints its words in its slot` | `#1454.a94aca43` |
| `wrong_fixture_with_no_words_paints_no_ink` | `planted twin: the same panel with no words paints none of their color` | `#1454.a94aca43` |
| `wrong_fixture_dialog_from_gpui_base_is_refused_and_never_loads` | `planted twin: a panel the kit refuses for a name off the catalog never loads, so the kit alone proves nothing` | `#1454.a94aca43` |

`refused.test.ts`, the `deep install` and window half, isn't part of this redraft.

## The surface the implementer provides

1. **`deep-replica --panel-kit <dir>`**, as at the base. It prints one JSON line `{result, names}`, and `names` starts `panel@1 refused this panel:`.
2. **`deep-app panel-check`** with no `--host`, in process (#4375):
   - `--panel <dir> --origin agent_built --window 1512x982 --scale 2 --panel-area 0,0,260,862 --updates 1 --out <file> --png <file>`.
   - It exits 0 with `trees` holding the panel's text.
   - `--png` writes the window at 2x as 8-bit RGB or RGBA without interlacing.
   - It refuses a name off the panel catalog at load with exit 1 and a violation naming it.
   - The runtime gives a panel no `fetch` global.

## How to run

```sh
export PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
scripts/lease node --test tests/acceptance/1454-redraft-4375/
```

It needs no window and no Cargo `[[test]]`. The old `acceptance_1454_panel_redraft` entry goes with `refused.rs`.

## Registration

In `scripts/lanes-lists.mjs`:

```js
redrafted['tests/acceptance/1454/panel-redraft/app/refused.rs'] = 'tests/acceptance/1454-redraft-4375/';
byHand.push('tests/acceptance/1454/panel-redraft/app/refused.rs');
```

## What a reviewer may revisit

- **The kit now refuses the fixture for the network, not for an overlay.** The criterion only says the panel fails its kit. Any rule that the kit holds and the loader doesn't would serve.
- **If the runtime ever gives panels `fetch`**, the fixture would reach port 9 on 127.0.0.1, which nothing serves. The fixture then needs another kit-only rule.
