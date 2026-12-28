# Acceptance test for #34, criterion adea68b1 (blind redraft)

`#34.adea68b1` A test consumer that stops reading while 20,000 events are appended is cut off with `fell_behind` once
it is more than 10,000 frames behind, and on reconnecting after its last `log_pos` gets every event it missed, in
order, none twice; a hub that drops its frames silently fails this test, naming the first `log_pos` lost.

This is the blind redraft of that one criterion. It was written from the issue's text, the design sections the issue
links (in `docs/technical-design.md`: One event log, with tables built from it; the App API row of Extension API
(TypeScript, in-process); Socket roles and contract versions) and the base commit `876d87366`. Nothing under
`tests/acceptance/34/` was read. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## What it proves

Both tests are in `fell-behind.test.ts`. They reach the hub only as a process (`deep hub run` under the test VFS) and
through its socket: `stream.subscribe` and its frames, `events.read`, and `test.load`, which appends a transcript's
prompts as events.

1. A consumer is an app connection. It subscribes after the log's end and then stops reading by pausing its socket.
   While it is paused, `test.load` appends 20,000 prompts. The log's positions after the subscribe are then read
   through `events.read`, and the consumer reads again. It must be cut off with `fell_behind`. Every frame it got
   before the cut-off must be the log's next event, in order, with none skipped and none repeated. It then reconnects
   on a new app connection after the last `log_pos` it holds. If it is cut off again, it reconnects again after its
   new last `log_pos`, up to 20 times. Every event after that `log_pos`, up to the log's end, must arrive in order,
   none twice, and no event it already held may arrive again. When frames are missing, the failure names the first
   lost `log_pos`.
2. The criterion says the cut-off comes "once it is more than 10,000 frames behind". The second test covers that
   threshold. A consumer stops reading while 9,900 prompts are appended. The test checks that no more than 10,000
   events landed after its subscribe, and otherwise reports BLOCKED. The consumer must not be cut off, and it must
   get every one of those events in order.

## Planted wrong programs (`twins.json`)

- `drops-held-frames`: the hub drops each frame past the 10,000 the socket holds, with no cut-off. Test 1 fails,
  naming the first lost `log_pos`.
- `cuts-without-telling`: the hub cuts the consumer off but sends no `fell_behind`. Test 1 fails, naming the first
  lost `log_pos`.
- `cuts-at-1000-behind`: the hub cuts off a consumer once it is 1,000 frames behind. Test 2 fails, naming the cut-off.
- `resume-repeats-held`: a subscribe resends the event at its own `after`. Test 1 fails: after reconnecting, a
  `log_pos` the consumer already held arrives again.
- `resume-skips-one`: a subscribe skips the first event after its `after`. Test 1 fails, naming that `log_pos` as
  lost.

## How to run

With the repo's Node (`.node-version`, 24.22.0) first on `PATH`:

```sh
npm ci                                   # once, if node_modules is missing
npm run build --workspaces               # the hub runs from the built CLI, packages/cli/dist/main.js
cargo build --locked -q -p deep-hook     # once: the hub won't start in a checkout without target/*/deep-hook
npx vitest run --root tests/acceptance/34-redraft-adea68b1 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/34-redraft-adea68b1/tsconfig.json
```

The tests use `tests/acceptance/16/helpers.ts` for the hub process, the socket client, temp homes and cleanup. Each
hub gets a fresh home under `/tmp/dh16-*`. `DEEP_HUB_TEST_CONFIRM` names a missing file, so no test can raise an OS
prompt. Each test stops only the processes it started, by PID.
