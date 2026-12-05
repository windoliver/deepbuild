# Blind redraft of `tests/acceptance/4478/panel.test.ts` for #4375

Written blind at `a7d2b6384` (main). #4375 (PR #4700) retires `deep-panel-host`: an agent-built panel runs in the app's
own process, in a wasm2c-translated QuickJS guest, so there is no host process to `SIGKILL`. The owner decided that
#4478's 3-crash breaker is ported in process and that `panel.test.ts` gets a blind redraft. `model.test.ts` and
`packs.test.ts` are untouched by #4375 and aren't redrafted.

Read for it: `AGENTS.md`, issue #4478, issue #4375 with its amendments and comments,
`docs/adr/0073-a-panel-that-crashes-three-times-goes-back-or-off.md`, `tests/acceptance/4478/` (README, `panel.test.ts`,
`twins.json`, `twins/panel-no-breaker/lines.json`, `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`),
`tests/acceptance/1832/README.md` "The line form", `docs/extension-guide.md`'s `Button` line and
`tests/acceptance/3233/fixtures/button-label/main.js` for a Button's shape. The surface below was given by the session
that asked for this redraft. No implementation of #4375 was read, and `crates/deep-panel-runtime` doesn't exist here.

## Old test → new test → criterion

| Old test (`4478/panel.test.ts`) | New test (`4478-redraft-4375/panel.test.ts`) | Criterion |
| --- | --- | --- |
| a self-built panel whose host crashes 3 times is quarantined on the 3rd crash and rolled back to v1, while the app answers within 16 ms | a self-built panel that crashes 3 times in process is quarantined on the 3rd crash and rolled back to v1, while the app answers within 16 ms | `#4478.6b80686f`, `#4478.a208bbe6` |
| a self-built panel with no v1 is quarantined on its 3rd crash behind a placeholder naming the crashes, and no host is started for it again | a self-built panel with no v1 is quarantined on its 3rd crash behind a placeholder naming the crash, and is not loaded again | `#4478.6b80686f`, `#4478.a208bbe6` |

Expected values are the old tests', unchanged: after crashes 1 and 2 the panel is `live` on `2.0.0` with `crashes`
equal to the crash's number and still draws v2; the 3rd crash quarantines with `crashes: 3`. With v1: `version` is
`1.0.0`, v1's text is drawn and v2's is not. Without v1: `quarantined`, and still `quarantined` 1.5 s later; the drawn
text matches `/crash/i` and v2's text isn't drawn. Every ping during the three crashes answers in under 16 ms. Two
readings are replaced, as the owner's surface says: "a fresh host PID" is now "a fresh load" (`loads` went up past its
value before the crash), and "no host is started again" is now "`loads` doesn't change" between the quarantine and
1.5 s later.

## The surface

- **Build.** `cargo build --locked -p deep-app --features panel-check --bin deep-app`, into `$CARGO_TARGET_DIR` or the
  checkout's `target/`, then `target/debug/deep-app`. No `deep-panel-host`. A failed build fails each test with a
  message starting `BLOCKED:`.
- **Run.** `deep-app panel-check --panel <dir> --origin agent_built --window 1512x982 --panel-area 40,40,900,600
  --card 980,40,480,240 --question "Ship build 4478?" --updates 1 --out <file> --serve [--previous <dir>]`, no `--host`.
- **Panels.** Each is a folder with a `package.json` manifest `{id, name, version, entry}` and a `main.js` importing only
  `@deepbuild/panel`. Both draw `acme board <version>`. v2 (`2.0.0`) also has `Button.new("crash")` whose click handler
  is `for (;;) {}`, so the guest runs past its fuel: a crash, in process. v1 (`1.0.0`) has no such Button.
- **Lines.** The first line is `{ready: true, ...}`. `ping {seq}` → `{pong: seq}`; `shown` → `{panel, stale, tree}`,
  read as every node's `text`; `press {id: "crash"}` → `{serial}` or `{error}` (an error naming fuel is fine);
  `panel_state` → `{state, crashes, version, loads, hostPid: null}`.
- **A crash.** The test presses `crash`, pings the app until the press answers, then pings and asks `panel_state`
  until `crashes` reaches the crash's number, within 30 s.
- **Responsive (< 16 ms).** The app's own `ping` round trip, timed by the test from write to reply, sent while the
  crashing press is outstanding and while the panel loads again. Best effort under load: each test logs its reading
  with the load average and core count. The window has no session list, so "list selection" isn't exercised by this
  surface, as in the first draft.

Temp folders are `/tmp/dh4478r-*`, removed after the suite. Only the `deep-app` each test spawned is killed, by its
PID. Nothing leaves the machine and no model is called.

## How to run

```sh
npm ci
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/4478-redraft-4375 --no-file-parallelism
npx tsc --noEmit -p tests/acceptance/4478-redraft-4375/tsconfig.json
```

## Planted twin

`twins.json` maps `#4478.6b80686f` and `#4478.a208bbe6` to `panel-no-breaker`, whose wrong program is "the strike count
never trips, so every crash loads the same panel again". It must fail both tests: after the 3rd crash the panel is
`live` on v2. The change's in-process breaker isn't known to this blind redraft, so the twin's folder holds only a
`README.md`, as the first draft of `tests/acceptance/4478` did before its own line-form redraft. A later redraft
against the change writes its `lines.json`. No twin was run.

## Registration

No file outside this folder was edited. These lines go in `scripts/lanes-lists.mjs`, beside the other redraft pairs:

```js
redrafted['tests/acceptance/4478/panel.test.ts'] = 'tests/acceptance/4478-redraft-4375/';
byHand.push('tests/acceptance/4478/panel.test.ts');
```

The first draft then runs by hand only, and this folder's tests carry `#4478.6b80686f` and `#4478.a208bbe6` in its
place. `lane.json` runs this folder alone, with `panel.test.ts` timed and slow.

## Base run

See `BASE-FAILURE.txt`, with home folders written as `~`.
