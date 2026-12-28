# #2135 blind redraft for #4375: two installed packages with a view of one name each keep their own panel in the app

A blind redraft of `tests/acceptance/2135/`'s AC2. #4375 retires the panel host, so the old test no longer has the host processes it read. The redraft job read only issue #4375 with its `### Amendments`, its follow-ups #4701, #4702 and #4703, #4375's blind suite (`tests/acceptance/4375/`), the brief, and the base. Per AGENTS.md the implementer doesn't edit these files. A dispute goes to a blind redraft.

## What was read

- Issue #2135 (`gh issue view 2135`): its three criteria. AC2, `#2135.b8eee63a`, reads: "Given two installed packages that each register a view `status` with different `main.js` files, when the app loads installed views, then two folders exist under `app/panels/` and each package's page mounts its own script."
- The old suite: `tests/acceptance/2135/` (README, `ac2-views.test.ts`, `helpers.ts`, `app/later.rs`, `twins.json`, `twins/later-stays-later`, `lane.json`, `BASE-FAILURE.txt`).
- At the base:
  - `crates/deep-app/src/installed.rs`: `load`, `copy_of`, `opener`.
  - `crates/deep-app/src/commands.rs`: `entries`, `mount`, `page_props`.
  - `crates/deep-app/src/open.rs`: `resolve`, which mounts `page/<name>/<value>` through the palette's pages; `arrive`.
  - `crates/deep-app/src/single.rs` and `main.rs`: `app.sock`, and `deep open`'s reply `opened <address>`.
  - `crates/deep-app/src/address.rs`: the page address grammar.
  - `packages/cli/src/main.ts`: `deep open`.
  - `packages/extension-host/src/host.ts`: `registerView`'s pages.
  - `tests/acceptance/1454/helpers.ts` and `probe.swift`: `App`, `ocr`, `appBinary`, `supportBinaries`.
  - `tests/acceptance/26/helpers.ts`: the hub, home and `deep install`.
- The worktree's HEAD is `3a263e36f`. The brief's base `a5b319ce2` is an ancestor of it, 8 commits back.

## Why it is redrafted

The old test built the panel host and judged "each package's page mounts its own script" by the `--panel` folder of each host child the app started, read with `ps`. After #4375 an installed panel runs in the app's own process, so there is no child to read. The redraft judges the same thing through what the app shows:

- **Two folders.** Exactly one folder under `<root>/app/panels/` holds each package's `main.js` (by SHA-256), as before.
- **Each package's page mounts its own script.** Each package's page is opened by its address with `deep open page/<page>/now`, the app's own surface since #1460. The window is then read with #1454's screen probe. It must draw the text that only that package's `main.js` draws on its page (`Status of package A page`), and not the other package's.

The old test could not press ⌘K, so it judged the folder a host was started on. `deep open` needs no key press. It goes over `app.sock` and mounts the page through the same `Entry::Page` path ⌘K uses, so the redraft judges the page itself.

The two packages name their pages differently (`status-a`, `status-b`), and the view is `status` in both. The criterion's "a view `status`" is the view's name. A page's name is what an address opens. Two packages with one page name would leave `page/<name>` naming just one of them.

AC1 (`app/later.rs`, target `acceptance_2135`) and AC3 (`deep-relay-suite`) don't touch the panel host and are not redrafted. `app/later.rs` imports only `deep_app::record::View` and `serde_json`. Its target sits in `deep-app`, which depends on gpui-shell at the base, but it breaks only if `deep_app::record` goes, which #4375 doesn't plan.

## Old test → new test → criterion

| Old test | New test | Criterion |
|---|---|---|
| `2135/ac2-views.test.ts`: AC2 … two folders exist under app/panels/ and each package's page mounts its own script | `ac2-views.test.ts`: the same title | AC2 `#2135.b8eee63a` |
| `2135/ac1-later.test.ts` + `app/later.rs` | unchanged, still run from `tests/acceptance/2135/` | AC1 `#2135.eaa170aa` |
| `2135/ac3-relay-suite.test.ts` | unchanged, still run from `tests/acceptance/2135/` | AC3 `#2135.81b0ce18` |

The new test asserts:

1. Both `deep install`s exit 0, and neither says "not loaded".
2. Within 3 minutes of launch, each package's `main.js` is in exactly one folder under `<root>/app/panels/`.
3. For each package in turn:
   - `deep open page/<its page>/now` prints `opened page/<its page>/now` and exits 0.
   - Within 30 s, the window's pixels read `<its text> page`, and they don't read the other package's `<text> page`.

## Twin

`twins.json` names `one-folder-per-name` (`twins/one-folder-per-name/lines.json`). It is the bug the issue names: `copy_of` keys the copy folder by the view's name alone, so the second package's `status` overwrites the first. The test must fail on it in step 2 (one folder holds B's script, none holds A's) and in step 3 (A's page draws B's text). The twin's `find` line is the base's `copy_of`. If #4375 rewrites that line, the twin is stale and needs a redraft. It has not been run.

## The surface the implementer provides

No new surface. It uses these, which exist at the base and which #4375 keeps:

- `deep install <dir>`, `deep open <address>`, and the real hub (`tests/acceptance/26/helpers.ts`).
- `deep-app` with no argument, run in a temp home. Through `views.installed` it must:
  - copy each installed view to `<root>/app/panels/<folder>`, holding that view's `main.js`;
  - mount `page/<name>/<value>` from the page that view registered.
- #1454's probe (`tests/acceptance/1454/probe.swift`: `windows`, `place`, `ocr`), with Accessibility and Screen Recording granted.

## How to run

On a logged-in Mac session, from the checkout root, with an official Node 24 build and cargo:

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
npm ci && npm run build --workspaces
scripts/lease npx vitest run --root tests/acceptance/2135-redraft-4375 --no-file-parallelism
```

- It builds `deep-app`, `deep-show`, `deep-replica` and `deep-hook` with `cargo build --locked` (#1454's `appBinary` and `supportBinaries`). It builds no panel host.
- With Homebrew's Node, `deep install`'s sandboxed package dies, and the test stops `BLOCKED`.
- With no Accessibility or Screen Recording grant, the probe stops `BLOCKED`.
- Homes are temp folders. Every process is stopped by its PID.
- `lane.json` runs the folder alone, as the old suite's did.

## Registration

The implementer adds these lines to `scripts/lanes-lists.mjs`:

```js
redrafted['tests/acceptance/2135/ac2-views.test.ts'] = 'tests/acceptance/2135-redraft-4375/';
byHand.push('tests/acceptance/2135-redraft-4375/ac2-views.test.ts');
```

No new `[[test]]` target. The existing `acceptance_2135` entry in `crates/deep-app/Cargo.toml` stays as it is.

## What a reviewer may revisit

- **Reading pixels instead of processes.** It needs window and screen grants, which the old AC2 didn't. That is the price of judging the page itself, now that no process boundary is left to read.
- **"No second process runs the panel"** is #4375's criterion 3, judged in `tests/acceptance/4375/trust.test.mjs`. It is not asserted here, because #2135 doesn't ask it.
- **Pages named apart.** If the owner reads the criterion as both packages registering one page name, only one page is addressable. That case is `no_counterpart` until the page address grammar names a package.
- **The Scope's open question** in `tests/acceptance/2135/README.md` (refusing a second registration of a name) stands. Both installs must still succeed.
