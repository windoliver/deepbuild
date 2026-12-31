# deep-relay

## What it is for

relay@1 (#309; canvas primitives: Net: relay protocol `relay@1`) and everything that speaks it today: the relay DeepBuild ships for you to run on one of your own hosts (`deep-relay`), the relay suite every relay must pass (`deep-relay-suite`), and the network seam's macOS backend (`network.macos`), which the net module (#179) and game.online (#218) build on. It carries frames: nothing here reads a piece, a match's state or an engine. DeepBuild runs no relay and no service.

Run the shipped relay on your host, behind your certificate:

```sh
deep-relay --listen 0.0.0.0:443 --cert fullchain.pem --key privkey.pem
```

It answers datagrams on the UDP port of the same number (`relay-datagram@1`, #5761), and its first line's `datagram` says whether that port opened: with it taken or blocked, every copy plays through the WebSocket.

Its runner's settings (#281): `--frames-per-s` (240) and `--frame-bytes` (65,536) are the limits its hello names and it enforces on each connection, counting every message as it counts a frame; `--finds-per-s` (1, #5871) is relay@3's bound on finds, counted the same way, past which it tells the connection `closed` with reason `finds` and closes it; `--connections` (1,024, up to 65,536) is how many connections it holds at most, one past that closed as it arrives. A count that doesn't fit the process's open-file limit, with eight files of the relay's own, is refused at start, naming both; the relay first raises its soft limit to the hard one (docs/adr/0107). It closes a connection that hasn't joined within 10 s, and a seat whose unsent messages pass 1 MiB as one that left. It forwards a relay@1 frame only when its player byte is the sender's seat, and sends a match's `start` once: a join to a seat left after the start is refused `started` (#4420, docs/adr/0071). These numbers are estimates: `benchmarks/net-join.mjs` records the readings beside them.

On a Mac17,10, Apple M5 Max at a 1-minute load of 31.64, `node benchmarks/net-join.mjs load ceiling` finds one release deep-relay full at 48 matches of eight, 384 connections, where its p99 forward time passes 5 ms (#5869).

## Where new code goes

- `src/wire.rs`: relay@1's committed digest, limits, hello check, the count of a connection's messages by whole seconds (`Rate`, which the shipped relay and the net module's test relay both close by) and frame layout; the one module a wasm32 build links, for the web player (#549). The shape itself is `packages/contracts/slots/relay@1.json`, frozen in `packages/contracts/digests.json`; a new shape is `relay@2` there, never an edit.
- `src/host.rs`: what the relay asks of its host, each by its own system calls: the readiness queue its one thread waits on (kqueue, epoll, or WSAPoll on Windows) and the process's open-file limit (docs/adr/0107).
- `src/memory.rs`: the memory the shipped relay serves from on macOS and Linux, pages of its own that go back to the system as its connections close (docs/adr/0107).
- `src/relay.rs`: the shipped relay, one thread whose every wake costs what is ready, never what is held (docs/adr/0040, 0107). `src/suite.rs`: the relay suite and its frame reader. Both speak relay@2 (#277, `packages/contracts/slots/relay@2.json`) beside relay@1: a copy asks for it by the WebSocket subprotocol `relay.2`, and the relay hands its `holds`, `seat` and `catch_up` to the match's other copies, naming the sender. A room (#278) is a relay@2 match whose opening join names `min`: the relay tells its copies who is seated (`seated`), starts it on the first player's `begin` with whoever is there, hands a join made after the start to the copies (`knock`) and seats it once one says the lobby is open (`admit`), and after every copy says the match `finished` starts the next on the same connections; the suite's `relay@2` check plays each. relay@3 (#5871, `packages/contracts/slots/relay@3.json`, subprotocol `relay.3`) adds joining without a link: a copy's `find` names its start card's hash, and the relay answers `found` with a room open for that card and the seat it holds for that connection, or opens one; it keeps for each card only its open rooms, and nothing once a room's last connection closes. A find from a connection already seated or knocking gets no answer and still counts against `finds_per_s`; a found seat stays held for its connection until that connection joins, finds again or closes, which an unjoined connection does within the 10 s of `JOIN_WITHIN`. After its `joined`, a copy in a found room sends `card {match, start}`, its start card as its link's fragment carries it, and a copy handed the card of a seat it has not yet sent its own to sends its own again; the relay keeps none and hands it to the room's other copies naming the sender's seat (`from`), so each copy can check the lowest other seat's card with the link's own check and refuse the Join `mismatch`. The suite's `relay@3` check plays it.
- `src/ws.rs`: the WebSocket under both ends (#4374): RFC 6455's upgrade, asked and answered, and its frames, read a piece at a time so the relay's one thread never waits on a slow sender. A copy's frames are masked and the relay's aren't; a relay refuses an unmasked frame and closes one past `frame_bytes` for its size.
- `src/datagram.rs`: `relay-datagram@1` as both ends speak it (#5761): a copy asks on one stream, hears the hello, the seating and every control message there, and each frame crosses as one datagram, or on the stream when it is larger than one. `src/lines.rs` is the relay's side, its UDP port in the same one thread; `src/dialed.rs` the app's; `src/webtransport.rs` the little of HTTP/3 a browser's session needs. relay@1 and relay@2 are the same messages on it, and nothing in their contracts changes.
- `src/macos.rs`: the macOS backend: its https connection and joining, and its session (relay@1's repeat rule) that the network seam's suite plays. A Join's connection trusts the platform's own authorities beside the ones its caller hands it (#549), and tries datagrams for 2 s before it opens the WebSocket (#5761).
- `src/direct.rs`: the direct path between two copies in the app (#549): the lower-numbered copy listens where it reaches the relay from and says where through the relay's `signal`, with an offer drawn for that match.
- `src/bin/`: the relay, its suite, and the load driver (`deep-relay-load`, #5869), which `benchmarks/net-join.mjs load` tells what to seat, hold and play. Proofs: unit tests beside the code, `tests/acceptance/309` and `tests/acceptance/5869`. `scripts/relay-kit.mjs` (the lane `relay`) runs the relay suite on the shipped relay over each transport and the interop run against every relay implementation.

## What it may import

deep-canvas-seams (the network seam's interface), rustls with ring (also for the WebSocket handshake's SHA-1 and a client's masks; the RFC 6455 handshake and framer are the crate's own, in `src/ws.rs`), rustls-pki-types, rustls-native-certs, quinn-proto (QUIC's state machine, with no sockets or threads of its own) and serde_json; off wasm32, serde_json and deep-canvas-seams alone. Not named deep-canvas*: it holds threads, sockets and clocks, which the canvas lint keeps out of the canvas crates.

## Deviations

- On Windows the relay still waits with WSAPoll, so there a wake costs what is held (docs/adr/0107).
- A copy on datagrams whose machine stops without a word is let go after 10 s of silence, where a WebSocket's closed connection says so at once.
- A direct path opens only between copies that reach each other at the address each reaches the relay from, as on one network; it sets up no path through a NAT, and its frames cross it unencrypted, named by the match and the offer the relay's `signal` carried. Any other pair plays through the relay.
