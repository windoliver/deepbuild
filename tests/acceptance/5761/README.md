# Acceptance tests for #5761: `relay-datagram@1`, the relay's datagram transport

Written blind from issue #5761, the design sections below and base commit `629e6c0c76` ("#5761: the design names
relay-datagram@1, its negotiation and its fallback"), by a job that never saw an implementation. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

Read: `docs/technical-design.md`, Relay protocol; `docs/canvas-primitives.md`, Net `net@1`, Net: relay protocol
`relay@1` and Check input: net kinds; the suites of #280, #281, #309, #549, #551 and #4374, whose helpers these tests
import unchanged; and, for this file's facts about the base, `crates/deep-relay` and `crates/deep-net/src` there.

## What it proves

| Criterion | ID | File | What it holds, and what it fails on |
| --- | --- | --- | --- |
| 1: the design names the transport, its negotiation and its fallback | `AC1 #5761.f240f9d7` | `ac1-design.test.ts` | Relay protocol names a transport that isn't `relay@<n>`, how the app (QUIC) and the web player (WebTransport) negotiate it, and its fallback to the WebSocket. Fails on the design with the name `relay@2`, with no fallback, or with no transport, as at the base's parent |
| 2: 3% loss, 40 ms round trips, 4 peers | `AC2 #5761.308c340e` | `ac2-loss.test.ts` | One `net.feel` a transport: p95 rollback depth in datagram mode is at least 40% under WebSocket mode's; every copy runs all 3,600 steps, records exactly the entries made, and holds the full-state hashes its merged track gives replayed alone; `depth.p95` is each copy's own. Fails on a datagram mode that holds later frames behind a lost one, and on a copy whose next frame doesn't repeat a lost message |
| 3: the web player over WebTransport and the WebSocket | `AC3 #5761.24e9c2b8` | `ac3-browser.test.ts` | The app's copy and headless Chrome's play one match of 200 steps through the shipped relay, over WebTransport with no WebSocket opened, then over the WebSocket after WebTransport was tried where the UDP port is taken. Fails on a relay or player with no datagram transport, a player with no fallback, and one that opens both |
| 3: the issue's Proof line, the #309 relay suite on the datagram relay | `AC3 #5761.24e9c2b8` | `ac3-relay-suite.test.ts` | `deep-relay-suite --transport datagram` passes the shipped relay on all six checks it makes at the base. Fails on a relay that carries datagram frames on its reliable stream, and so on a suite that ignores `--transport` |

Each ID is `scripts/proof-change.mjs`'s `criterionId`: the first 8 hex digits of the SHA-256 of the criterion's text.

## The surface under test

Named by the design:

- `deep-relay`'s first line carries `"datagram": true | false` beside `listening`.
- `deep-relay-suite --relay <url> --ca <pem> --transport datagram`, its report shaped as it is over the WebSocket.
- `net.feel`'s `profile.transport: datagram | websocket` beside `profile.loss {rate, seed}`, and `depth.p95` in each
  copy's reading, by the nearest-rank rule `p50` and `p99` follow at the base.
- `transport: datagram | websocket` in the app copy's match report (`play_match`'s reply) and in `probe().match`.

Chosen by this job, since neither the issue nor the design names it:

- `deep-relay --planted datagram_frames_on_stream`: a relay that serves `relay-datagram@1`, says `"datagram": true`, and
  hands every match frame to a datagram copy on the reliable stream (kind 1), however small. Over the WebSocket it
  behaves as the shipped relay. The suite must read `FAIL`, exit non-zero, and have a failure that says `stream`.

Already at the base and used as it is: `planted: net_resends_from_newest` in a `match` scenario (#280).

## Choices

- **The loss reading.** 40 ms round trips are 20 ms one way for each player, with no jitter. The piece is #549's army of
  300 units, its logic at 60 Hz, its net item naming only the relay and 4 players, so window 8, delay 2, 60 Hz and a hash
  every 60 steps are `net@1`'s defaults. Every player makes an entry at every step, so a late message always costs a
  rollback.
- **p95 is over the four copies' rollbacks together.** The criterion compares two modes, not one copy with another. In a
  model of the design's loss rule over 200 seeds, a single copy's datagram p95 read 2 steps instead of 1 on about one
  seed in eight, by chance alone; the four together never did.
- **No judgement on a wall clock.** `net.feel` runs on its virtual clock. The live matches' limits only bound a hang; past
  one, a machine loaded above its cores reads INCONCLUSIVE, never a pass.
- **Chrome.** Chrome takes a throwaway certificate for WebTransport only with `--webtransport-developer-mode`, which
  #549's launcher doesn't pass. `webtransport-chrome.ts`, imported first, points `CHROME_BIN` at
  `chrome-webtransport.sh`, which adds that flag and starts the same Chrome.
- **A network that blocks UDP** is a plain UDP socket this test holds on the relay's port and never answers from.

Not tested here: `benchmarks/net-loss.mjs`, whose output the design describes but gives no format, and a match with one
copy on each transport.

## Run them

```sh
npm ci
npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5761 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5761/tsconfig.json
```

It needs the Rust toolchain, the openssl CLI and Google Chrome with WebGPU (`CHROME_BIN` names another). Every process is
stopped by its PID and listens on 127.0.0.1.
