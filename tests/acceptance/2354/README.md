# Acceptance tests for #2354: clients send the request ID and the view

Written blind, before any implementation, from issue #2354 (its Scope, four acceptance criteria and Proof), the design and base commit `dd5bb7de3a` (main). Never edit these; a dispute goes to this job's blind redraft (design: Dogfooding).

What this job read: issue #2354; in `docs/technical-design.md`, "Socket roles and contract versions" (the bullets "Reads and writes a slow link can afford" and "The trusted path is a device you paired"); `AGENTS.md`; suite `tests/acceptance/1577` (its README's surface for `request`, `view` and the retry, which this suite takes as #1577 fixed it); at base, `packages/hub/src/{inbox,client,paths}.ts`, `crates/deep-app/src/{answer,card,hub}.rs`, `crates/deep-replica/src/drive/{mod,frames,hubcopy}.rs` and `deep_drive.rs`; and the suites `16`, `34`, `1101`, `1462` and `1577`, whose helpers these import.

## Run

```sh
npm ci && npm run build --workspaces
scripts/lease cargo build --locked -q -p deep-hook   # the hub won't start without target/debug/deep-hook
node node_modules/vitest/vitest.mjs run --root tests/acceptance/2354 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/2354/tsconfig.json
```

- macOS, Node 24. `cli.test.ts` starts real hubs (`deep hub run`, through #1577's `world`) and runs the built `deep`. `app.test.ts` drives the real `deep-drive` (#124), the replica of the app, headless; no window opens.
- **A Rust binary.** `app.test.ts` needs `deep-drive` built with `--features deep-app/test-confirm` (#1454's stand-in for the OS confirming you). `helpers.ts` builds it once in a grant of `scripts/throttle.mjs build`, copies it to `$TMPDIR/dd2354-bin-<uid>-<checkout>/deep-drive-confirm`, then builds the plain one again so the target never holds the feature build; a copy newer than every Rust source is used as it is. That is why `lane.json` runs the folder alone. `cli.test.ts` needs only `deep-hook`, as #1577's suite does.
- Caps: the build 8 minutes, each test 3 or 4 minutes, each with its `// deadline:` marker. A warm run takes a few minutes.
- Homes are under `/tmp`; nothing touches the real `~/.deepbuild`. Processes are stopped by PID. No network, no model. Vitest writes `tests/acceptance/2354/node_modules/.vite`; delete it before committing.

## The surfaces

**`deep` with its reply cut.** The CLI is the built `deep`, run with `HOME` the hub's home and its working folder one that the home's `config.json` sends to another socket (`hub.use`, the base's dev-hub routing, `packages/hub/src/paths.ts`). That socket is a proxy in this process (`CutProxy`): it passes every line both ways, unchanged, and keeps a copy of each frame the client sends. To cut a reply it forwards the client's next `ask.answer` to the real hub, waits for the hub's reply to that call's `id`, keeps that reply, and closes both connections without passing it on. So the hub has the write and the client never reads its reply: the issue's "reply cut off by a dropped socket". Whatever the client sends next goes through the proxy as usual. The record is the hub's own `events.read`.

**The app** is the real app code in the replica: `deep-drive` launched on #1462's fixture record (`tests/acceptance/1462/fixtures`, three open asks), driven over its stdin. A press is `act` `click` with `source: "hid"` on the card's `card-option:<id>` once the card reads `armed`. What the app sent its hub is `see`'s `hub` list; the record is `stored`'s `events`. The issue puts the replica's copy of the hub in scope ("answers `request` and `view` as the hub does"), so the app's criteria are proven there, where a test can see every write the app makes.

**`request` and `view`** are the params #1577's suite fixed: `request` a string ID on every write with an effect, covered by the signature; `view` the `log_pos` of the read a choice was made from; a refusal for a stale view is at `/params/view`.

## Pinned here: the implementation must provide these

1. **A cut reply in the replica.** `{"call": "hub", "hub": {"state": "cutting"}}`: the replica's copy of the hub takes the app's next write as the hub does (records it and keeps its reply for its request ID), and the app reads a dropped connection in place of the reply; that once, then the copy answers as `answering`. Each `see` `hub` entry of a call the copy answered may carry `result`; where both the cut call and the resend carry it, they must be equal.
2. **The app's undo of a default.** On the page of an ask that took its default (`ask/<ULID>`), a control named `Undo`, or with id `card-undo`, sends `ask.undo` with the ask, `view` and `request`.
3. **Another device ahead of the app.** `{"call": "feed", "feed": {"session", "event", "to": "hub"}}` puts the event in the replica's copy of the hub's record, at its next log position (the reply's `log_pos`), where `stored` lists it, and does not deliver it to the app's reader. The app learns of it only from the hub's refusal.

## Criteria

| ID | Criterion | Test | Surface | On the base |
|----|-----------|------|---------|-------------|
| `#2354.3ee28f9c` | The app's answer, sent again after a cut reply, gets the first result, and the record holds one `ask.answered` | `app.test.ts` | replica: card press, `hub` `cutting`, `see`'s `hub`, `stored` | fails: the replica has no `cutting` state (Pinned 1); were it there, the base app sends no request ID, so a resend would write a second `ask.answered` |
| `#2354.7c2450e9` | `deep inbox answer` with its reply cut, then retried, ends with one `ask.answered`, and the command exits 0 | `cli.test.ts` | `deep inbox answer` through the cutting proxy; the hub's `events.read` | fails: the base command doesn't retry and exits 3 ("the hub closed the connection before it answered"), with one `ask.answered` |
| `#2354.987a4c1d` | The app's undo of a default from a view that another device's answer has since overtaken is refused, and the app shows that answer | `app.test.ts` | replica: `feed` (`ask.defaulted`, then the phone's `default.undone` and `ask.answered` to the hub only), the page's Undo, `see`, `stored` | fails: the base app's page has no Undo of a default, and no write carries `view` |
| `#2354.fcccd36a` | The same request ID is never sent with two different params | `cli.test.ts` and `app.test.ts` | every write frame `deep inbox answer` and `deep inbox undo` sent (one answer cut and retried, a second ask answered, the first answered again with another option, a default undone); every write the app sent in the replica (one answer while the hub fails writes, sent again, and a second ask's answer) | fails: the base clients send no request ID |

## Readings where the issue leaves a choice

- **"Sent again" (AC1)** is the app's own resend, as the CLI's is ("sent again once with the same ID"): the test never presses a second time. The replica delivers what its copy recorded to the app's reader, so after the cut the card may read the ask as answered; a person then has nothing to press, and only the app's own resend can be "sent again".
- **"Gets the first result" (AC1)** is the resend answered without a refusal (equal to the cut reply where `result` is shown), with the record holding exactly one `ask.answered`. **"Then retried" (AC2)** is the command's own retry, since the command must exit 0; a person running it again would be a new write that the hub refuses as answered.
- **"Another device's answer has since overtaken" (AC3)** is your phone undoing the default and answering Green header, as #1577's AC8 stages it, both after the app's view. "Refused" is the app's one `ask.undo` coming back with an error, carrying a `view` before the phone's answer, and the record keeping the phone's `default.undone` and `ask.answered` and nothing of the app's. "The app shows that answer" is a string the page didn't show before the press that holds "Green header", the answer's label.
- **AC4 can't be judged on a client that sends no request ID**, so a write sent without one fails it, naming the write: the Scope says each of these writes carries one. Params are compared by their sorted-key JSON with `signature` left out, as #1577's hub compares them, so a resend signed again with a new `once` is the same params. The writes checked are `ask.answer`, `ask.undo`, `offer.save`, `decision.overrule`, `staged.undo`, `ask.hand_on` and `session.note`.
- The app's `deep memory overrule`, `deep undo staged:<id>`, `deep inbox save` and the app's other writes in the Scope are not driven here: the four criteria don't name them.

## How far these tests were checked

Type-checked with this tsconfig (no error in this folder; the checkout's unbuilt workspaces give the same errors under `packages/` for #1577's tsconfig). The comment and wait ratchets pass. Never run, on the base or anywhere: another job runs the base-failure reading. The "On the base" column is what this job expects from reading the base, not a run.
