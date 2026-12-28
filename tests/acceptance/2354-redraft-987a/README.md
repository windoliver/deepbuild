# Blind redraft for #2354.987a4c1d: the app's undo of a default from an overtaken view

Written blind at base `dd5bb7de3a`, from issue #2354 (title, Scope, the four criteria, Proof) and the design, before
seeing any implementation. Only criterion `#2354.987a4c1d` is drafted here.

## What was read

- The issue #2354, and `node scripts/design-section.mjs --issue 2354 --all`: Socket roles and contract versions, chiefly
  "Reads and writes a slow link can afford" (a request ID on every write, `view`, the refusal at `/params/view`).
- `AGENTS.md`, `GLOSSARY.md`.
- At the base, for surfaces only: `crates/deep-app/src/{answer.rs,question.rs,question/closed.rs,record.rs,hub.rs}` (the
  defaulted card's receipt with Undo, `card-undo`, `ask.undo`), `crates/deep-replica/src/drive/{mod.rs,frames.rs,hubcopy.rs}`
  (`launch`, `open`, `see` with `log_pos` and `hub`, `act`, `wait_for`, `feed`), `packages/hub/src/receipts.ts`,
  `packages/asks/src/index.ts` (`default.undone`'s data), `packages/hub/src/human-answers.ts` (`ask.answered`'s data).
- Suites: `1577` (`views.test.ts`, the hub's own refusal at `/params/view`), `1461` (the `Replica` driver, imported),
  `1807` (its fixture `record.events.jsonl`, whose ask `ask:01KB1807AK0000000000000002` took its default, "Blue header"),
  `4438`, `4438-redraft-ac4`, `1806`, `1101` (how the card's Undo is pressed and read).

## Criterion → test

| Criterion | File › test |
| --- | --- |
| `#2354.987a4c1d` The app's undo of a default from a view that another device's answer has since overtaken is refused, and the app shows that answer | `undo.test.ts` › `#2354.987a4c1d the app's Undo on a default the phone has since undone and answered is refused, and the ask's page then shows the phone's answer` |

The test opens the defaulted ask's page in the replica at log position P, where its receipt offers Undo. The phone then
undoes the default and answers "Green header". Both events reach the replica's copy of the hub, not the app. Then Undo is
clicked. The test asserts four things:

- the app sent `ask.undo` with `view: P`;
- the copy of the hub refused it;
- the page then reads "Green header";
- the page no longer offers Undo.

A program that takes the stale undo fails at the refusal assertion. An app that doesn't show the answer fails at the
page assertion.

## The surfaces pinned

1. **`feed` with `held: true`** (not at the base; the scope's "the copy of the hub answers `request` and `view` as the
   hub does" needs another device's write that the app hasn't read yet). The call is
   `{"call": "feed", "feed": {"session", "event", "held": true}}`.
   - The event lands in the replica's copy of the hub at the next log position, past the app's view, as a write another
     device made. The reply is `{log_pos}` with that position.
   - The event is not delivered to the app's reader. `see`'s `log_pos` stays at the app's view, and the page draws as
     before, until the app reads past its view.
   - At the base `feed` ignores `held` and delivers at once. The test then fails at its assertion that the app still
     reads the record at its view.
2. **The copy of the hub refuses** an `ask.undo` whose `view` is older than an answer it holds for that ask, as the hub
   does at `/params/view` (#1577). `see`'s `hub` list then gives that call an `error`.
3. **`ask.undo`'s params carry `view`**, the `log_pos` the app read the default at. This is `see`'s `log_pos` while the
   page showed it.
4. **What the page shows:**
   - The ask's page is the node whose id is `ask/01KB1807AK0000000000000002`.
   - Undo is the node `card-undo` there, or a button named Undo.
   - "Shows the answer" means the page's names and values hold the option's label, "Green header".

## How to run

On macOS, with Node 24 and cargo on `PATH` and the workspaces built (`npm ci --ignore-scripts && npm run build --workspaces`):

```sh
node node_modules/vitest/vitest.mjs run --root tests/acceptance/2354-redraft-987a --no-file-parallelism --testTimeout=1080000
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/2354-redraft-987a/tsconfig.json
```

The first run builds `deep-drive` through `../1461/helpers.ts`, so `lane.json` runs the folder alone.
