# 0164: A frame crosses the relay as a datagram

Decisions in `crates/deep-relay/src/{datagram,lines,dialed,webtransport}.rs`, `crates/deep-net/src/link.rs` and `crates/deep-player/web/relay.js` (issue #5761). The one thread and its bounds of [0107](0107-the-relay-waits-on-its-hosts-readiness-queue.md) stay.

- **The transport has a name of its own, `relay-datagram@1`.** relay@1 and relay@2 say what a relay and a copy tell each other, and their digests are frozen. Datagrams change how those messages travel and none of the messages, so neither contract moves.
- **QUIC comes from `quinn-proto` alone.** It is a state machine with no socket, thread or clock of its own, so the relay's one thread waits on one more socket and one more deadline. The `quinn` crate around it brings an async runtime.
- **HTTP/3 is only what a browser's session needs.** The relay writes its settings and a 200, and accepts a request whose header block holds `:protocol` with `webtransport` or `webtransport-h3`, plain or Huffman-coded. It finds those bytes and decodes no header, so there is no header table to keep, and anything else is closed.
- **A frame too large for a datagram takes the stream.** A match with many entries in one frame still plays; that frame alone waits for its resend as it would on the WebSocket.
- **The app and the player try datagrams first, for 2 s, and only then the WebSocket.** Trying both at once would open two connections for each Join, where the piece's prompt promised one. A wrong hello ends the join on either transport: the same relay would say it again.
- **A silent copy is let go after 10 s.** Only the relay sends keep-alives, every 3 s, since one side's are enough. A copy that closes says so, so the wait is only for one that vanished.
- **The loss model has two connections a message, its sender's and its receiver's.** That is what a relay is: a WebSocket's lost segment holds that connection's later frames and no other's. Both transports draw a frame's fate from the same seed, so a reading compares them on the same losses.
- **A lost WebSocket segment comes back by RACK (RFC 8985).** Its connection sees the gap once a later segment is acknowledged and a quarter round trip has passed, which is what current systems do and is kinder to TCP than waiting for three duplicates or for a timer.
