# #3233's panel probe, redrafted blind for #4375

This blind redraft covers `tests/acceptance/3233/app/probe.rs`, together with `helpers.ts`'s build of the panel host and `panel-bench`, for AC7. #4375 retires the out-of-process panel host and its shell crates, so the probe no longer compiles. This folder judges the same #3233 criteria, with the same expected values, through surfaces that exist after #4375.

It reuses, unchanged:

- `../3233/judges.ts`, which imports nothing.
- `../3233/helpers.ts`: the criterion IDs, `shippedFills`, `BENCH_PANEL` and `BENCH_NODES`.

So every expected value stays #3233's own: the three codes, the 4.5 floor, "exactly once", the planted messages, 500 nodes and 1 ms.

## What was read

- Issue #3233's criteria AC2 `#3233.c6c7b61c`, AC3 `#3233.dd2321b3`, AC4 `#3233.5531067a`, AC5 `#3233.e6784a2a` and AC7 `#3233.640994cd`.
- Issue #4375 with its amendments, and #4701, #4702 and #4703.
- The design sections that `node scripts/design-section.mjs --issue 4375` prints.
- `tests/acceptance/4375/`'s README, as written blind.
- At base `3a263e36f`:
  - `tests/acceptance/3233/` (README, `app/probe.rs`, `helpers.ts`, `judges.ts`, `panels.test.ts`, `budgets.test.ts`, `fixtures/`)
  - `crates/deep-app/src/{panel_check,panel_rules,chrome}.rs`
  - `crates/deep-replica/src/{kit.rs,main.rs,drive/}`
  - `benchmarks/tasks/0135-panel-rules-500.json`
  - `scripts/benchmark.mjs`

## Old test → new test → criterion

| Old (`probe.rs` probe, read by `panels.test.ts`/`budgets.test.ts`) | New test | Criterion |
|---|---|---|
| `nameless-press` PackAndLoad | `panels.test.mjs`: `a div that takes a press and holds no text is refused at pack check and again at load, naming the node and no_name` | `#3233.c6c7b61c` |
| `named-press` PackAndLoad | `the same div holding the text "Refresh" loads` | `#3233.c6c7b61c` |
| `button-label` PackAndLoad | `a Button whose only label is "button" is refused …` | `#3233.c6c7b61c` |
| `faint-text` PackAndLoad | `text #9a9a9a on a bg of #ffffff is refused …` | `#3233.dd2321b3` |
| `clear-text` PackAndLoad | `the same text as #595959 loads` | `#3233.dd2321b3` |
| `text-color-only` PackAndLoad dark | `a panel that sets only text_color to #cccccc is refused …` (loaded with `--theme dark`) | `#3233.dd2321b3` |
| `pointer-only` PackAndLoad | `a div that takes a press and can't take focus is refused … pointer_only` | `#3233.5531067a` |
| `keys` | `with focus it loads, and in a replica Tab reaches it and Enter, then Space, each run its handler exactly once` | `#3233.5531067a` |
| `keys-planted` | `planted: a replica that runs the handler on both key down and key up fails, naming the count` | `#3233.5531067a` |
| `installed-at-1` | `a panel installed against revision 1 that holds a nameless press still loads, and what panel@1 says of it for its listing names the finding` | `#3233.e6784a2a` |
| `installed-at-1-planted` | `planted: a loader that drops the record of the earlier install refuses it …` | `#3233.e6784a2a` |
| `update-of-installed` | `an update of that panel with the node unchanged is refused at pack check …` | `#3233.e6784a2a` |
| `helpers.ts` `bench` (`deep-app panel-bench --host …`) | `budgets.test.mjs`: `deep-panel-runtime bench --rules reports the three rules' time …`; `planted: a bench that reports no rules time fails as unknown, never 0`; `on a reference Mac, the three rules add under 1 ms …` | `#3233.640994cd` |

No probe is `no_counterpart`.

## The surface the implementer provides

1. **Pack check**: `deep-replica --panel-kit <dir>`, unchanged.
   - It prints one JSON line `{result, names?, revision}`.
   - The listing line that AC5 reads is this line.
2. **Load**: `deep-app panel-check` with no `--host`, in process.
   - The flags are #4375's: `--panel <dir> --origin agent_built --window 1512x982 --scale 2 --panel-area 0,0,260,862 --updates 1 --out <file>`.
   - A load the rules refuse exits 1 with `result:"fail"`. Each refusal is a violation `{kind:"no_name"|"low_contrast"|"pointer_only", update, node, why}`.
   - A load passes with exit 0 and `result:"pass"`. `trees` then holds the panel's text.
   - Honouring `panel-kit.json` `{"slot":"panel@1","revision":1}` (`panel_rules::held_to`) is the loader's job, as at the base.
   - **New flag `--theme light|dark`**: the panel is drawn as if macOS reported that appearance, as `chrome::force_dark` does for the old probe. It defaults to the window's own appearance.
3. **Key drive**: `deep-drive --out <dir>` (deep-replica, `--features deep-replica/env-plants`).
   - The test sends `launch {from:"empty", panel:<abs dir>}`, then `act {kind:"press", keys:"tab"|"enter"|"space"}` and `see {scope:"panel"}` after each key.
   - The count is read as the number after `Refreshed ` in each `see` reply.
   - **New plant `DEEP_DRIVE_PLANT=panel-key-twice`**: the replica delivers Enter to the panel on key down and again on key up. The old probe's planted host did the same.
4. **Bench**: `deep-panel-runtime bench`, #4375's command.
   - Command: `bench --panel <dir> --panels 1 --warmup 64 --updates 100 --out <file>`, with the **new flag `--rules`**.
   - With `--rules` the report also carries `rulesNs: [100 numbers > 0]`: the three rules of #3233 (`deep_app::panel_rules::findings`) timed on each timed update's tree.
   - The report keeps `tree`, which `BENCH_NODES` = 500 counts.
   - **New plant `--planted rules-unreported`**: the report omits `rulesNs`.
   - `benchmarks/tasks/0135-panel-rules-500.json`'s `benchmarks/panel-rules.mjs` should move to the same command. That file isn't touched here.

## How to run

```sh
export PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
scripts/lease node --test tests/acceptance/3233-redraft-4375/panels.test.mjs
scripts/lease node --test tests/acceptance/3233-redraft-4375/budgets.test.mjs
```

The tests build these with cargo:

- `deep-replica --bin deep-replica`
- `deep-replica --features deep-replica/env-plants --bin deep-drive`
- `deep-app --features deep-app/panel-check`
- `deep-panel-runtime`

The suite needs no Cargo `[[test]]`. The old `acceptance_3233` entry in `crates/deep-replica/Cargo.toml` goes when `probe.rs` does.

## Registration

In `scripts/lanes-lists.mjs`:

```js
redrafted['tests/acceptance/3233/app/probe.rs'] = 'tests/acceptance/3233-redraft-4375/';
byHand.push('tests/acceptance/3233/app/probe.rs');
redrafted['tests/acceptance/3233/panels.test.ts'] = 'tests/acceptance/3233-redraft-4375/';
byHand.push('tests/acceptance/3233/panels.test.ts');
redrafted['tests/acceptance/3233/budgets.test.ts'] = 'tests/acceptance/3233-redraft-4375/';
byHand.push('tests/acceptance/3233/budgets.test.ts');
```

## What a reviewer may revisit

- **Three new surfaces are this job's choice:**
  - `panel-check --theme`
  - `DEEP_DRIVE_PLANT=panel-key-twice`
  - `deep-panel-runtime bench --rules` with `--planted rules-unreported`
- **AC7 times the rules in the runtime's bench, not in `deep-app panel-bench`.** #4375's README puts update timing there, and no host process is left to cross.
- **AC4's key drive runs in `deep-drive`'s replica**, not in a hand-built window as the old probe did. Tab counts up to 4, as before.
