# #34, blind redraft of criteria ed028526 and 6ce4b9ff: the app's cold start and a power cut

A blind redraft of two of issue #34's criteria, written from the issue's text, the design sections it links (Extension
API, Socket roles and contract versions, Threats, One event log) and the base commit `5a45d96cc` only. Nothing under
`tests/acceptance/34/` or another `34-*` folder was read. The implementing agent doesn't edit these files; a dispute
goes to another blind redraft.

| Criterion | File | Test |
|---|---|---|
| `#34.ed028526` | `cold-start.test.ts` | Cold start: the app reads the inbox at `log_pos` 800, an ask is appended at 801 before the app's subscription opens, and the app subscribes after 800 and shows the ask |
| `#34.6ce4b9ff` | `power-cut.test.ts` | With the test VFS, a power cut drops the events at `log_pos` 900 to 905 after the app has shown them; the restarted hub's first frame carries a new start ID, and the app redoes its reads and no longer shows those events |

## The app under test

The app is `deep_app::record`, the one record reader every view of the app reads, run as the window runs it:
`probe/main.rs` installs `RecordReader::unopened_folded(&hub::address())`, as `deep-app`'s window does, and calls
`record::read`, the window's tick, in a loop. After each tick that changed what it holds it prints one JSON line: the
start ID and `log_pos` its view was read under, the `log_pos` of each event the view holds (`View::events`, what the
list and the session views draw), and the asks Needs you draws (`View::needs_you`). It runs with `HOME` set to the
test's home, so it finds the hub, and the app token beside the hub's socket, where the app does.

The probe is built by the suite itself (`buildAppProbe` in `helpers.ts`): a crate of its own, outside the workspace,
written under `target/acceptance-34-redraft2-probe/crate` with a path dependency on this checkout's `crates/deep-app`
and a copy of the checkout's `Cargo.lock`, built with `cargo build --offline` from the checkout's root (so its
`rust-toolchain.toml` and `.cargo/config.toml` patches apply) into `target/acceptance-34-redraft2-probe/build`. A
twin's copy of the checkout builds its own.

## How each criterion is set up

- **ed028526.** The hub here is a scripted hub on the socket's wire (`serveScriptedHub`): it says the hub's hello
  (the real hub's `CONTRACT` and `FEATURES` from `packages/hub/src/wire.ts`), takes the app token, and answers
  `inbox.read`, `events.read` and `stream.subscribe` from its own log, each with its start ID. Its log's end is 800, so
  the app's inbox read reflects 800; while it answers that first read, it appends an `ask.created` at 801, before any
  further line from the app is read, so the ask is in the log before the app's subscription opens. A subscribe after
  `n` gets every event of the log after `n`. A scripted hub is used because only it can place the append exactly
  between the app's read and its subscribe; the test asserts the read was at 800, the append came before the
  subscribe, the subscribe was after 800, and that the app shows the ask in Needs you and holds the event at 801.
- **6ce4b9ff.** A real hub (`deep hub run`, #16's helpers) under the test VFS (`DEEP_HUB_TEST_VFS` with a `cutAfter`
  no run reaches, so each FULL commit's image is on disk and nothing else is). One session's SessionStart, then
  `test.load` verdicts (each a FULL commit) until the log ends at 899 with a `verdict.made` there. The app starts and
  reads the record at 899; then six PreToolUse hooks land as `tool.before` at 900 to 905, NORMAL commits, and the app
  shows them. The hub is killed by its PID with SIGKILL, which under the test VFS is a power cut: everything after
  the last FULL commit is gone. A hub starts again on the same home; the test checks 900 to 905 are gone from its log,
  subscribes as the app to read the first frame's start ID, which must be new, and waits for the app to show the
  record under that start ID with none of the events at 900 to 905. If a hub event of its own lands in 900 to 905,
  the setup tries a fresh hub, three times at most, then reads BLOCKED.

## Planted wrong programs (`twins.json`)

- `subscribes-from-current-end` (ed028526): the app reads the inbox once more just before it subscribes and
  subscribes after that read's `log_pos`, the stream's current end, 801. It never gets the ask, and the test fails
  naming `ask:<id>` and its question.
- `resumes-after-last-log-pos` (6ce4b9ff): the app redoes its reads only on its first connect and ignores the start ID
  a refetch reads, so after the restart it resumes after 905 with its old view. It keeps showing 900 to 905, and the
  test fails naming `log_pos` 900.

## How to run

With the repo's Node first on `PATH`:

```sh
npm ci
npm run build --workspaces
cargo build --locked -q -p deep-hook
npx vitest run --root tests/acceptance/34-redraft2-ed028526-6ce4b9ff --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/34-redraft2-ed028526-6ce4b9ff/tsconfig.json
```

The first run builds the probe, which builds `deep-app` and its GPUI tree into a target of its own: allow tens of
minutes and the disk that takes. `cargo build --offline` needs the crates the workspace's lockfile names already in
cargo's cache, as any earlier build of the workspace leaves them. Every hub and the probe run with `HOME` in a temp
folder under `/tmp` (#16's helpers), and every process is stopped by the PID it was started with.
