# Acceptance tests for #2135: an ask whose Later ended is back in Needs you, two packages' views keep their own panels, and a relay check that never ran is not passed

Written first, blind, by a job that saw only the issue (its body), the design and the base commit `a8be5e972`
(origin/main). No implementation existed and none was designed here. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (technical design: Dogfooding).

## What was read

- Issue #2135's body: Scope, the three acceptance criteria, What goes wrong today, Proof. No comment, PR (#2113
  included), branch, other worktree or notes folder.
- `AGENTS.md`; the design section the issue names, "An ask, and your answer getting back"
  (`node scripts/design-section.mjs --issue 2135`), and "Dogfooding" and "Repo guards" in `docs/technical-design.md`.
- Base sources, for the surfaces the issue names: `crates/deep-app/src/record.rs` (`View`, `View::apply`,
  `View::needs_you`), `crates/deep-app/src/installed.rs` (`load`, `copy_of`, `copy_folder`), `hosted.rs` (`mount`,
  `page_copy`), `hub.rs` (`root`), `main.rs` (`load_installed`), `Cargo.toml` (the `[[test]]` targets);
  `packages/extension-host/src/host.ts` (`deep.registerView`, `viewRefusal`, `installedViews`);
  `packages/record/src/projections.ts` (`ask.later`, `ask.batched`); `packages/asks/src/index.ts` (the shape of the
  core's `ask.batched`); `packages/contracts/src/generated/types.ts` (`ask.batched@1`);
  `crates/deep-relay/src/suite.rs` (`run`, `play`) and `src/bin/deep-relay-suite.rs`.
- How proofs run and suites are laid out: `scripts/proof-change.mjs` (`criterionId`), `scripts/proof-runs.mjs`
  (tags, twins), `scripts/lanes.mjs` (`lane.json`), and the suites `1858/` (README, BASE-FAILURE), `309/` (the relay
  suite's runner), `358/installed/` (the real app's `deep-panel-host` children, read from outside), `26/` (its hub,
  home and CLI helpers, imported here), `2125/` (the extension host), `1454/`, `1454-redraft-2047/` (a package with a
  page), `1141/`, `2117/` and `4157/` (a deep-app `[[test]]` from a blind suite).

## Criteria

IDs are `criterionId` in `scripts/proof-change.mjs` (SHA-256 of the criterion's text, trimmed, white space collapsed,
first 8 hex). Each test's name starts with `AC<n>` and its ID.

| AC | ID | File | What it asserts |
|---|---|---|---|
| AC1 | `#2135.eaa170aa` | `ac1-later.test.ts`, running `app/later.rs` (`acceptance_2135`) | A `deep_app::record::View` with one ask: after a core `ask.created`, a core `ask.later` (`subject` the ask, `until`) and a core `ask.batched` whose `asks` names it, the app's inbox row's `status` is `shown`, and `needs_you()` holds it. After the first two its status reads `later` (set-up). |
| AC2 | `#2135.b8eee63a` | `ac2-views.test.ts` | Two packages, `test/status-a` and `test/status-b`, each `deep.registerView('status', 'panel', 'sidebar', { pages: [...] })` with its own `panel/main.js`, both installed with `deep install` into a real hub. The real `deep-app` is launched in that home with no argument; when it has loaded installed views, exactly one folder under `<root>/app/panels/` holds A's `main.js` and exactly one holds B's, a `deep-panel-host` child of the app mounts A's own script and one mounts B's, and from two different folders. |
| AC3 | `#2135.81b0ce18` | `ac3-relay-suite.test.ts` | The real `deep-relay-suite --relay https://127.0.0.1:<port> --ca <pem>`, with nothing listening on that port and a throwaway self-signed PEM: the report names `hello`, `joining`, `forwarding`, `keeps_nothing` and `closing`, no check in it reads `PASS`, and its overall `status` is `FAIL`. |

### AC1: the event shapes

Events are written as the core writes them: `writer: "core"`, `actor` and `scope` `you`; the ask's handle is
`ask:<id>`; `ask.later` names it as `subject` with `data.until`; `ask.batched` carries `data.batch` and
`data.asks: [{ ask, plan_hash }]` (`ask.batched@1`, `packages/asks/src/index.ts`). The criterion speaks of "the row's
status"; the row is the `View`'s `inbox` row for the ask, and the headline ("back in the app's Needs you") is checked
through `View::needs_you()`.

### AC2: what "each package's page mounts its own script" is tested as

Read from outside the app's process, as `358/installed` does, with no window permission: the folders under
`<root>/app/panels/` and the `--panel` folder of each `deep-panel-host` the app started (`/bin/ps`), each judged by
the SHA-256 of the `main.js` it holds against each package's. A view installed from outside the signed release runs in
`deep-panel-host` at the base (#358), and its ⌘K page entry carries the same copy folder the view mounts from
(`View::from_json(dir, view)` in `installed.rs`; a page mounts a copy of that folder, `hosted::page_copy`). Opening a
page from ⌘K needs a key press into the window, which this Mac can't send (see `1454/README.md`), so the page's script
is judged through the folder the app mounts the package's panel from: a folder holding another package's `main.js`
fails the test. A folder under `app/panels/` holding neither package's script (a shipped view's, a page copy) is
neither counted nor refused.

The two packages are installed through the real hub's `deep install`, so each `deep.registerView` runs in the real
extension host and reaches the app through `views.installed`, as the issue describes.

**Open question for the owner (a dispute for the blind redraft, not an edit).** The Scope's second half has
`deep.registerView` "refuse a name another installed package already registered, as the other slots do". Taken
literally, the second package's `status` would then be refused and could never be "two installed packages that each
register a view `status`", which is this criterion's Given. This test follows the criterion: both installs must exit 0
and neither may say "not loaded", and both views must reach the app. A change that refuses the second registration
fails here at `deep install` of `test/status-b`, naming it, and that is the owner's call to settle, as the issue leaves
which fix to take to its owner.

### AC3

The port is one the test process held and closed, on 127.0.0.1, so nothing listens there (the issue's example is port
9). `--ca` is a P-256 self-signed certificate made with `openssl` in a temp folder. The report's own key `relay@2` is
also covered by "no check reads PASS". The exit code is not asserted: the issue says it is already right, and the
criterion names the statuses.

## Run them

From the checkout root, on macOS, Node 24, with cargo on `PATH`:

```sh
npm ci && npm run build --workspaces     # once: the hub and the CLI run from dist (AC2)
npx vitest run --root tests/acceptance/2135 --no-file-parallelism
```

- Each file builds what it runs, `cargo build --locked` (`cargo test --locked` for AC1) with `CARGO_INCREMENTAL=0
  CARGO_PROFILE_DEV_DEBUG=0`, into the checkout's `target/` (`CARGO_TARGET_DIR` is honored): AC1 builds deep-app's
  `acceptance_2135` test, AC2 `deep-app`, `deep-panel-host`, `deep-replica`, `deep-show` and `deep-hook` (as
  `358/installed`), AC3 `deep-relay-suite`. A build that fails is `BLOCKED`.
- AC1's Rust test alone: `cargo test --locked -p deep-app --test acceptance_2135`.
- AC2 needs a logged-in Mac session (the app opens its window) and an official Node 24 build: with Homebrew's Node,
  `deep install`'s sandboxed package dies and the test stops `BLOCKED` (`1454/README.md`). Homes are temp folders
  under `/tmp`; every process is stopped by its PID: the hub, the app and the `deep-panel-host`s it started.
- `lane.json` runs the folder alone.
- Vitest leaves `tests/acceptance/2135/node_modules/.vite`; delete it.

`crates/deep-app/Cargo.toml` gains one `[[test]]` entry, `acceptance_2135`, pointing at `app/later.rs`; it is the
only file outside this folder this job touched.

## Twins

`twins.json` names one, `later-stays-later` (`twins/later-stays-later/lines.json`), for AC1: in `View::apply`'s
`ask.batched` arm, a row reading `later` is left `later`, the program the issue names ("Today it stays `later`"). It is
there because reading the base's `crates/deep-app/src/record.rs` shows an `ask.batched` arm (line 302) that already
sets every named, not closed, not folded row to `shown`, so AC1's test is expected to pass on the base (not run here;
see `BASE-FAILURE.txt`). The twin has not been run by hand. AC2's and AC3's tests are expected to fail on the base
itself, the program those criteria name (AC3 seen failing; AC2 not run).

## Files

| File | What |
|---|---|
| `ac1-later.test.ts`, `app/later.rs` | AC1: the TS test runs the Rust test through cargo and reads its result |
| `ac2-views.test.ts` | AC2: two packages, a real hub, the real app, read from outside |
| `ac3-relay-suite.test.ts` | AC3: the real `deep-relay-suite` against a closed port |
| `helpers.ts` | cargo, temp folders, polls, processes, a free port, a throwaway PEM |
| `twins.json`, `twins/later-stays-later/lines.json` | AC1's planted wrong program |
| `lane.json`, `tsconfig.json` | alone; type-checking as the other suites |
| `BASE-FAILURE.txt` | the base run's output |
