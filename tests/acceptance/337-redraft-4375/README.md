# #337's decision and both agents' panels, redrafted blind for #4375

Redrafted blind at base `3a263e36f`. What this draft read:

- #4375, #4701-#4703 and #337's criteria;
- `../337/validate.mjs`: its decision branch, `panelProblems` and `preflightProblems`;
- `../337/spike.test.mjs`;
- `docs/spikes/337/record.json`.

## Old test → new test → criterion

| Old | New | Criterion |
|---|---|---|
| FALLBACK: when every criterion passed, `decisionProblems` requires `decision.extensionPanels === 'gpui-shell'` | `decision.test.mjs`. When `failedCriteria` from `../337/validate.mjs` is empty, `decision.extensionPanels` must name a runtime: non-empty, not `wait`, not the retired `gpui-shell`. On the fallback it must be `wait`. | #337.9e506bd8 |
| — | Planted: each wrong decision listed below is refused | #337.9e506bd8 |
| PANELS: each panel's `main.js` hashes to its recorded sha256, and the named Rust tests pass under `cargo test --workspace` | `panels.test.mjs`, described below | #337.05b344ec |
| — | Planted: a copy of the codex panel that filters out the last recorded symbol is caught, naming that symbol | #337.05b344ec |

The decision plants refused:

- `wait`, though every criterion passed;
- no runtime named;
- a runtime named on the fallback.

`panels.test.mjs` runs `deep-app panel-check`, with no `--host`, on `crates/deep-app/panels/claude-code` and on
`crates/deep-app/panels/codex`. For each panel it requires:

- exit 0, with `result: pass`;
- `hostPid` null or absent;
- every symbol of `crates/deep-app/fixtures/quotes.json` among the tree's texts;
- `Selected: <first symbol>` among the tree's texts.

## New surface the implementer provides

### `decision.extensionPanels` in `docs/spikes/337/record.json`

#4375 changes this field from `"gpui-shell"` to `"deep-panel-runtime"`, the in-process runtime extension panels now run
in. The judge takes any non-empty name except `wait` and `gpui-shell`. If the owner keeps the record as history, mark
#337.9e506bd8 `no_counterpart` and drop `decision.test.mjs`.

### `deep-app panel-check` with no `--host`

This is #4375's README surface:

```sh
panel-check --panel <dir> --origin agent_built --window 1512x982 --scale 2 --panel-area x,y,w,h --updates <n> --out <file>
```

It writes `{result, trees, violations}` to `--out`, with `hostPid` null or absent. A node is
`{kind, text?, bounds, children}`. It exits 0 on pass.

The stocks panels call `quotes()`. At the base, that data sits behind deep-app's `spike` feature (`panel_module.rs`
`data()`), so this check builds with `--features deep-app/panel-check,deep-app/spike`. If #4375 serves the quotes under
`panel-check` alone, the build can drop `spike`.

## Run

```sh
scripts/lease cargo build --locked -p deep-app --features deep-app/panel-check,deep-app/spike
node --test tests/acceptance/337-redraft-4375/decision.test.mjs tests/acceptance/337-redraft-4375/panels.test.mjs
```

## Registration

```js
redrafted['tests/acceptance/337/spike.test.mjs'] = 'tests/acceptance/337-redraft-4375/';
byHand.push('tests/acceptance/337/spike.test.mjs');
```

`lane.json` runs the folder alone and marks `panels.test.mjs` slow, since it needs a built `deep-app`.

## Base run

- `decision.test.mjs`: the real-record test fails with "decision.extensionPanels names gpui-shell, a runtime that left
  the repo". The planted twin passes.
- `panels.test.mjs`: BLOCKED. There is no `target/debug/deep-app`, because the leased build got no grant within 30
  minutes.

## A reviewer may revisit

- The panels' recorded sha256s. One already fails at the base (`claude-code/main.js`), and the live check takes their
  place.
- Whether `--panel-area 0,0,1512,982` is an area both panels draw inside without a violation.
- The plant covers codex only. Its rewrite `replaceAll('this.recording.symbols', …)` targets codex's code.
