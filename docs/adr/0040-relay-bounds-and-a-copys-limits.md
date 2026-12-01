# 0040: The shipped relay's one thread and bounds, a copy's limits and each peer's lag

Status: accepted (#281).

## The shipped relay waits on its sockets from one thread

`crates/deep-relay/src/relay.rs`, `serve`, `Relay`, `Conn`, `wait_for`.

Until #281 each connection had a thread that read its socket with a 2 ms timeout and then wrote its outbox, so 1,000 idle connections woke 500,000 times a second and held 253 MiB. `serve` is now one thread over non-blocking sockets: it asks `poll(2)` which are readable, or writable where a connection holds unsent bytes, and sleeps until one is or a connection's join is due. `poll` is declared here with `extern "C"`, as `crates/deep-hook` declares the system calls it needs, so the crate gains no dependency; its count is `c_ulong` on Linux and `c_uint` elsewhere, as each system's header gives it.

- A TLS and WebSocket handshake that would block is kept as tungstenite's `MidHandshake` and taken up when its socket is ready (`Link::Shaking`).
- What a message makes the relay send goes to `State::out`, a list of connection numbers and messages, and is written after the message is handled (`Relay::deliver`), so no seat holds another's socket.
- One connection is read for at most `MESSAGES_A_TURN` (64) messages a turn; a connection that used its whole turn is read again before the relay sleeps (`Conn::unread`), since bytes rustls has already decrypted never show in `poll`.
- When `accept` fails for anything but an empty queue, as with no file descriptor left, the relay stops asking for new connections for `ACCEPT_AGAIN_AFTER` (100 ms) instead of spinning.

## What one connection may cost the relay

`crates/deep-relay/src/relay.rs`, `Settings`, `JOIN_WITHIN`, `OUTBOX_BYTES`, `READ_BUFFER_BYTES`; `crates/deep-relay/src/wire.rs`, `Rate`.

- **Joined within 10 s.** A connection with no seat and no knock `JOIN_WITHIN` after it was accepted is closed. A join the relay refused doesn't count as joining.
- **At most `--connections`, 1,024.** One past that is closed as it is accepted, before any handshake. The number is the runner's; the process's own limit on open files still bounds it.
- **An outbox of 1 MiB.** A seat's unsent messages wait in tungstenite's write buffer, capped at `OUTBOX_BYTES` or two frames of the hello's `frame_bytes`, whichever is larger. A message that doesn't fit closes the seat as one that left: its peers are told `closed {reason: "left"}`, relay@1's word for a connection that ended, since the seat passed no limit of its own.
- **Every message counts.** `join`, `signal` and relay@2's messages count against `frames_per_s` as frames do, by whole seconds from the connection's first message, three seconds running. A message past `frame_bytes` is refused by the WebSocket's own size limit before its payload is read, and closes the connection for `size`.
- **A 4 KiB read buffer** a connection, in place of tungstenite's 128 KiB.

10 s, 1,024, 1 MiB and 64 are estimates. `benchmarks/net-join.mjs` records readings beside them, and `tests/acceptance/281/ac9-relay-bounds.test.ts` holds the relay under 64 MiB through 1,000 connections that never join, a seat that stops reading and 10,000 `signal` messages a second.

## A copy keeps to the hello's limits

`crates/deep-net/src/copy/limits.rs`, `Kept`, `Copy::moved_to_next`, `Copy::paced`; `crates/deep-net/src/copy.rs`, `Copy::tick`.

- **A frame is cut at `frame_bytes`, and the next frame carries the rest.** `tick` fills a frame from the lowest step its peers haven't confirmed. When the next message wouldn't fit, the frame ends there and `Kept::cut` is set, and the next frame starts at the first message that hasn't gone out; once the newest has, frames start from the lowest unconfirmed step again, so relay@1's repeat rule still recovers a lost frame. A frame always holds at least one message: one that alone passes `frame_bytes` goes out alone and the relay closes the copy for `size`, which is how the planted `net_sends_entries_together` is caught, since a message that never went out would stall the match with no reason shown.
- **An entry that would make its step's message pass `frame_bytes` takes the next step's message.** The message is measured as it would cross alone: a frame's header, a message's length and the message. Entries leave from the last one back, so the order a player made them in is kept, and at least one stays.
- **At most `frames_per_s` frames in any second.** `Kept` keeps the times of the frames sent in the last second, so no second holds more than the limit however a relay's own seconds fall. The frames a copy forwards for a catch-up (#277) count too, and wait for the next `sends`. A window of times and not a fixed gap between frames, so the frames a catch-up forwards still go at once while the copy is under the limit.
- **A relay is refused at Join for its limits** by `crates/deep-net/src/prompt.rs`, `carried_by`: no limits, a rate under the match's step rate, or `frame_bytes` under `Config::largest_frame`, a frame's and a message's headers and the largest entry a text control can commit, its `max_bytes` and its row. An entry's bytes are measured as typed: a text whose JSON form is longer, as one of control characters is, can still pass the limit and close its copy for `size`.

## Each peer's lag is measured from arrival times alone

`crates/deep-net/src/copy/lag.rs`, `Lags`, `Copy::lags_ms`, `Copy::overlay`.

A copy keeps, for each peer, when the first copy of that peer's message for each step arrived, for a second. A peer's lag is the median over those of the arrival time less the time this copy first ran step k − `delay`; a peer whose messages arrive before that step ran is 0 ms late, never under 0: the overlay says how late a peer is. The readings sit beside the copy's state, never in it: no entry, message, hash or stepper call reads them, and only a host's own overlay does (`copies[].overlay` and `renders[].overlay` of `match`, the app's window, the web player's page). The planted `net_sends_lag` puts them into its messages, which the relay's log shows.
