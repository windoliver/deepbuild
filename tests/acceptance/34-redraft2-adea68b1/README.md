# Acceptance tests for #34, criterion adea68b1 (blind redraft 2)

`#34.adea68b1` A test consumer that stops reading while 20,000 events are appended is cut off with `fell_behind` once
it is more than 10,000 frames behind, and on reconnecting after its last `log_pos` gets every event it missed, in
order, none twice; a hub that drops its frames silently fails this test, naming the first `log_pos` lost.

This is a blind redraft: it was written from the issue's text, the design sections it links (Socket roles and contract
versions, the App API row; One event log, with tables built from it) and the base commit `876d87366` only. Nothing
under `tests/acceptance/34/` or any other `34*` folder was read.

## What it proves

Two tests in `fell-behind.test.ts`, both on a real hub (`deep hub run`) under the test VFS:

1. A consumer (an app connection) subscribes with `stream.subscribe` after the log's end, then stops reading its
   socket. A CLI connection appends 20,000 events through `test.load`'s transcript backfill (20,000 person prompts,
   each one `user.ask` event). The test reads the whole log through `events.read` to learn every `log_pos` after the
   consumer's start. The consumer then reads again; each time a `fell_behind` refusal arrives on its subscription it
   subscribes again after the last `log_pos` it holds. The test passes only if the consumer was cut off with
   `fell_behind` at least once, and its frames, taken together, are exactly the log's events after its start: none
   lost, none twice, in order. When no cut-off comes and frames are missing, the failure names the first `log_pos`
   lost and says the frames were dropped silently.
2. The same with 8,000 events, so the consumer is never more than 10,000 frames behind: it must not be cut off, and it
   gets every event, in order, none twice. The test is `BLOCKED` if the hub appended more than 10,000 events, or if a
   cut-off came only after the design's 8 MiB of frames.

## Wrong programs (`twins.json`)

Each is a whole-line change to `packages/hub/src/server.ts`:

- `drops-frames-silently`: frames past what the socket holds are thrown away and no cut-off is sent; test 1 fails,
  naming the first `log_pos` lost.
- `cuts-at-1000-behind`: the cut-off comes at 1,000 frames behind; test 2 fails on its `fell_behind`.
- `resume-skips-one`: a subscribe starts one `log_pos` past the one asked for; both tests fail naming the lost one.
- `resume-repeats-last`: a subscribe starts at the `log_pos` asked for rather than after it; test 1 fails on the
  event that came twice when the consumer subscribes again.

## How to run

Build the workspaces first (`npm run build --workspaces`), since the hub runs from `packages/cli/dist/main.js`. No
deep-hook build is needed. Then:

```
npx vitest run tests/acceptance/34-redraft2-adea68b1/
```

Each test can take several minutes: the backfill of 20,000 events and the consumer's replay run on the real hub.
