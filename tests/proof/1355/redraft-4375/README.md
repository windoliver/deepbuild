# #1355's Windows panel and runtime proofs, redrafted blind for #4375

Redrafted blind at base `3a263e36f`. Read: #4375, #4701, #4703, #1355's criteria, `../panel.test.ts`, `../runtime.test.ts`,
`../../../acceptance/1355/helpers.ts` and `scripts/app-folder.mjs`.

## Old test → new test → criterion

| Old | New | Criterion |
|---|---|---|
| `panel.test.ts`: the panel host program runs an agent-built panel on Windows | `panel.test.ts`, described below | #1355 |
| — | `panel.test.ts` planted twin: the same panel changed to draw `Planted panel` gives a tree with that text and no `Quotes panel` | #1355 |
| `runtime.test.ts`: the laid-out folder's programs, the panel host exe among them, link no developer-tools library | `runtime.test.ts`: the same test, with the program list read from the folder; the folder's only top-level `.exe` is `deep-app.exe` | #1355 |

The new `panel.test.ts` copies `tests/acceptance/1172/fixtures/panel` and runs `deep-app.exe panel-check` on it with no
`--host`, in the environment Windows gives a program (no `HOME`). It passes when:

- the command exits 0 with `result: pass`;
- `hostPid` is null or absent;
- the trees contain `Quotes panel`.

The other tests in `../runtime.test.ts` don't name the panel host. They stay where they are.

## Surface

- `deep-app panel-check` with no `--host` (#4375's README), built with
  `cargo build --locked -p deep-app --features deep-app/panel-check`.
- `scripts/app-folder.mjs`, whose `PROGRAMS` is `['deep-app']` after #4703.

## Run

On the Windows reference machine, after `npm ci`:

```sh
npx vitest run tests/proof/1355/redraft-4375
```

## Registration

```js
redrafted['tests/proof/1355/panel.test.ts'] = 'tests/proof/1355/redraft-4375/';
```

`byHand.push('tests/proof/1355/')` (line 1103) already covers this folder.

## Base run

BLOCKED. This worktree has no `node_modules`, so vitest doesn't load. Off Windows, `requireWindows()` stops both files.
Neither file has run anywhere yet.

## A reviewer may revisit

- When this lands, drop the original test that names `deep-panel-host.exe` from `../runtime.test.ts`. This folder
  doesn't edit it.
