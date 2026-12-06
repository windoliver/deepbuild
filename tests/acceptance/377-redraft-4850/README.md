# #377.84a84b5e, blind redraft on the panel runtime (#4850)

The criterion, unchanged, with its ID: "No plug-in or agent code path reaches the GPU or the window's drawing surface,
checked by a plug-in fixture that tries".

Written blind at base `8499761b0` from issue #4850, issue #377's criterion and the 377 suite's record. No pull request,
diff or other session was read. No existing file was edited; `../377/helpers.ts` is imported read-only for the
`deep-gpu` build, the `run` driver, the scene path and the JSON readers.

## What it redrafts

`tests/acceptance/377/plugin-redraft.test.ts` and its fixture `tests/acceptance/377/fixtures/plugin/gpu-probe-redraft/`,
all three tests, with the same three claims:

| Test | What it asserts |
|---|---|
| the panel's probe | The `plugin` call loads `fixtures/gpu-probe` as a plug-in beside a live GPU-layer view drawing `surface-handoff.scene`. Its panel loads; its probe ran to its end; it searched every global and each global's own members, every export of `@deepbuild/panel` and each export's own members, the context the runtime hands the view and an element's methods; `navigator.gpu` is absent; nothing it can name holds a GPU or drawing-surface word; the app has one device; the GPU layer drew frames meanwhile |
| the plug-in's documents | `documents.json`, the first draft's byte for byte: the plain description is presented; the raw-pixels image, the `gpu.surface@1` item and the WGSL param on a rect are each refused with an error issue or presented with the try skipped (`unknown_kind` on its item or `unknown_field` on its field), so never drawn; the `surface` envelope field is refused with an error issue |
| the planted program | `--planted exposes_gpu_to_panels`, whose panel runtime sets a global `deepGpu` holding the GPU layer's device and surface, is caught: the probe names `found:global:deepGpu` |

## What I read

- Issue #4850 and the first draft's record: `tests/acceptance/377/README.md` (The plug-in fixture, Planted programs,
  the criterion's row, the A6 redraft row, Readings: plug-in and agent code paths), `A6-REDRAFT.md`,
  `plugin-redraft.test.ts`, its fixture, `helpers.ts`, `BASE-FAILURE.txt`, and `known-failures/acceptance-377.json`.
- `docs/canvas-primitives.md`, the panel runtime entry: panels run in the panel guest (#4375), a QuickJS guest
  compiled to WebAssembly that imports nothing; it "can never" reach a GPU API.
- At the base, for the surfaces' shape: `crates/deep-gpu-layer/src/plugin.rs` (the `plugin` call, its reply, and the
  planted entry that copies the fixture's `main.js` to `probe.js` behind a `main.js` setting `globalThis.deepGpu`),
  `crates/deep-app/src/lib.rs` (`mount_panel`, `admit`), `crates/deep-app/src/panel_module.rs` (the import check),
  `crates/deep-panel-runtime/README.md` and `guest/prelude.js` (the `@deepbuild/panel` module, the globals the guest
  installs: `window` and `__panel`), `crates/deep-app/panel-catalog.json` (`View`, `div` are on it) and
  `crates/deep-app/panels/338-home/main.js` for a panel's form.

## What changed from the first draft, and why

Only what the base's panel runtime forces:

- The fixture imports only `"@deepbuild/panel"`. Since #1847 the import check refuses `"deepbuild"`, and since #1425
  `@deepbuild/panel` serves the app's data the `deepbuild` module served, so its exports are the module search.
- The fixture is one `main.js`, since the `plugin` call copies only `main.js` (and, planted, renames it `probe.js`).
- No bridge is named. After #4375 no panel sees `__gpui` or `__gpui_components`; the guest installs `window` and
  `__panel`. Instead of naming the bridge, the probe searches the own members of every global object and function,
  and of every module export, with the same word list, so a GPU or surface route hung on any of them is found. It also
  searches the context handed to `init` and an element's methods, which a panel script can name too. No name is exempt.
- The word list is built with `new RegExp(...)`, not a regex literal, so the import check reads the script one way.
- The fixture carries no comments (new files start at comment ceiling 0); its output lines keep the first draft's form:
  `found:<where>:<name>`, `<where>:checked`, `navigator.gpu:absent`, `probe:done`.

Kept: the documents byte for byte, the document test's outcomes as the A6 redraft held them, the planted program and
the assertion naming `found:global:deepGpu`, one device and frames drawn beside the panel. An agent's code path is the
same document route (deep_show), held by #393's suite; it has no panel.

## Runs

`BASE-RUN.txt`: the base, 3 of 3 pass. `TWINS-RUN.txt`: the probe test fails with `--planted exposes_gpu_to_panels`,
naming `found:global:deepGpu`; with a document-route mutant (a scratch copy whose `plugin` call presents a document its
check refused) the document test fails on the `surface` field presented with its error.

At the base the shipped canvas modules register neither `rect@1` nor `image@1`, so the control document and the raw
pixels and WGSL tries are presented with their item skipped as `unknown_kind`, as the A6 redraft read; the test accepts
that, since a skipped item is never drawn.

## How to run

```sh
npm ci --no-audit --no-fund
node scripts/throttle.mjs build --wait 60 -- npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-gpu
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/377-redraft-4850/ --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/377-redraft-4850/tsconfig.json
```

The file builds `deep-gpu` with cargo into this checkout's `target/` and draws on the GPU, so it runs alone
(`lane.json`). It runs on macOS, where the `plugin` call runs a panel.
