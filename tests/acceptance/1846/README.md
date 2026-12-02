# Acceptance tests for #1846: the app's hub check lists every method it calls

Drafted blind at base `aa160e751` (origin/main, "Merge pull request #3912"), with no implementation of #1846, from:

- issue #1846 as given to this job: its problem, Scope, two criteria, Proof and Depends on (#41);
- `docs/technical-design.md`: Socket roles and contract versions, How it installs, Dogfooding and Who drafts it;
- AGENTS.md (Proof).

At the base I also read `crates/deep-app/src/hub.rs` (`CONTRACT`, `NEEDS`, `older`, `call_app`, `HubClient::call`),
`crates/deep-app/src/main.rs` (`--hub-needs`, `--hub-check`), `crates/deep-app/src/record.rs` (`CALLS`),
`crates/deep-app/src/answer.rs` (`ask.answer` through `Device::paired`), the other call sites of `.call(` and
`call_app(` in `crates/deep-app/src`, `packages/hub/src/wire.ts` (`FEATURES`, `CONTRACT`), `scripts/lanes.mjs` (the
lint lane), `scripts/record-reader-guard.mjs` and `scripts/blocking-call-guard.mjs` (the shape of a lint-lane check of
the app's source), `scripts/proof-change.mjs` (`criterionId`), the comment and wait ratchets, and for format only
`tests/acceptance/41/app`, `tests/acceptance/1865` and `tests/acceptance/3481-redraft-2958`. The helpers are written
here, never imported from another suite. Per AGENTS.md the implementing agent doesn't edit these files; a dispute goes
to a blind redraft by this job.

## Criteria to tests

Each ID is `#1846.<first 8 hex of the SHA-256 of the "- [ ]" text, trimmed, white space folded>`, as
`scripts/proof-change.mjs` works it out. Each test's name starts with its tag.

| Criterion | Test (file) | Fails on the base |
|---|---|---|
| AC1 `#1846.49ce8d84` A planted hub whose hello lists every method but `device.pair` makes the app show the one screen naming the hub as older, and the app sends no answer | `older-hub.test.ts` | yes: `deep-app --hub-check` says `hub ok: contract 1.0`, as `NEEDS` lacks `device.pair`; the failure names `device.pair` |
| AC2 `#1846.3379c357` A planted app call to a method not in `NEEDS` fails the test, naming the method and the file | `hub-calls.test.ts`, three tests | yes: no check at `scripts/hub-calls-guard.mjs` |

| Scope line | Test (file) | Fails on the base |
|---|---|---|
| `NEEDS` and `FEATURES` list every hub method the app calls | `scope.test.ts` (untagged) | yes: `--hub-needs` lacks the six methods the issue names |

## Surface assumed

The issue names `NEEDS`, `FEATURES` and "a test"; #41 pins `deep-app --hub-needs`, `--hub-check` and a stand-in hub.
Where the issue leaves a surface open, these are the ones the tests pin:

1. **The one screen** is `deep-app --hub-check` as tests/acceptance/41/app pins it: with `HOME` set, it reads the hello
   of the hub at `~/.deepbuild/hub.sock` and, when the hub is older, prints the screen and exits 0: exactly one line
   names the hub as older (`/\bhub\b.*\bolder\b/i`), the screen names each needed method the hub doesn't list, its last
   line is the step on the hub's side that fixes it (update, upgrade, install, reinstall or restart), and no line
   starts `hub ok`.
2. **The planted hub** is a stand-in on that socket (`helpers.ts`, `standInHub`), at the boundary of the app: its hello
   is `{"v":1,"hello":"deep-hub","hub":…,"start":…,"contract":<the app's>,"features":[…]}`, it answers the app's
   hello with `{"v":1,"role":"app"}`, a listed method with an empty result and any other with error@3's
   `unknown_method` refusal, and it records every line. "Every method" is every method `deep-app --hub-needs` prints
   together with the six the issue names (`ask.answer`, `ask.confirm`, `device.pair`, `views.installed`,
   `command.run`, `agents.read`); the hello lists all of them but `device.pair`.
3. **"The app sends no answer"** is read on that stand-in: the app calls none of `ask.answer`, `ask.confirm` and
   `device.pair` (pairing is how an answer is signed, `answer.rs`), and nothing the hello doesn't list. As a control, a
   hello that lists every method, `device.pair` too, gets `hub ok`, so the screen is for `device.pair` alone.
4. **"The test"** that reads the app's hub calls is a lint-lane check in the shape of the base's
   `scripts/record-reader-guard.mjs` and `scripts/blocking-call-guard.mjs`:
   `node scripts/hub-calls-guard.mjs --root <checkout>` reads the app's source under `<checkout>/crates/deep-app/src`
   (with `--root` left out, this checkout's), exits 0 when every method the code passes to a hub call is in `NEEDS`,
   and otherwise exits non-zero with output naming each such method and its file (the path
   `crates/deep-app/src/<file>.rs`, relative to the root or inside an absolute path). `scripts/lanes.mjs`'s lint lane
   runs it. The name is this job's choice; the issue names none.
5. **The planted wrong program** for AC2 is a copy of `crates/deep-app` (and `packages/hub/src`, should the check read
   `FEATURES`) in a temp folder, with one hub call appended to one file. Two plants, each in its own copy and test:
   `crate::hub::call_app("plant1846.answered", json!({}))` in `crates/deep-app/src/answer.rs`, and
   `hub.call("plant1846.opened", serde_json::json!({ "after": 0 }))` on a `HubClient` in
   `crates/deep-app/src/open.rs`. Both are valid Rust in their file. The unplanted copy must pass the check, so the
   failure comes from the plant, and the real app's code meets the Scope line.
6. **`FEATURES`** is read by importing `packages/hub/src/wire.ts` (`scope.test.ts`).

## Binaries

deep-app comes from `DEEP_BIN_DIR` when the proof run supplies it, else it is built with
`scripts/lease cargo build --locked -q -p deep-app --bin deep-app` into this checkout's `target/`, as #41's app suite
builds it. The app runs on macOS only; elsewhere `older-hub.test.ts` and `scope.test.ts` are `BLOCKED`, never a pass.
`hub-calls.test.ts` runs no binary. No test starts a real hub, and none reads a clock or the machine's load.

## How to run

With Node 24 and cargo on `PATH`:

```sh
npm ci && npm run build --workspaces
npx vitest run --root tests/acceptance/1846
node node_modules/typescript/bin/tsc -p tests/acceptance/1846/tsconfig.json
```

`lane.json` runs the folder alone: two files build and run `target/debug/deep-app`.

## Files

- `helpers.ts`: the build, temp homes, the child's environment, the stand-in hub, `--hub-needs` and `--hub-check`.
- `older-hub.test.ts` (AC1), `hub-calls.test.ts` (AC2), `scope.test.ts` (the Scope line).
- `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt` (the run at the base).

No fixture holds a secret or personal data.
