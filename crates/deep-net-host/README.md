# deep-net-host

## What it is for

The `net.server@1` host (#6010; technical design: Authoritative server), a process you run on one of your hosts, as the relay is. It loads one web player bundle, checks every file the bundle names against its SHA-256 and refuses the bundle when one differs, and steps the bundle's `net.server@1` item with the piece's own programs at `step_rate` on its own clock, one thread for the step loop and every socket. It listens over https with the relay's WebSocket handshake and framer (#4374, `deep-relay`'s `ws`), checks each connection's first message (`{token, runtime_digest}`) before it sends a byte of state, and sends each seated client one snapshot frame a binary message, as `deep-net`'s `server` writes it. When every client it admitted has left, it prints the match's record (track, joins, leaves, end-state hash), which `server_replay` steps again offline, and exits. DeepBuild runs no host.

```sh
deep-net-host --bundle <dir> --listen 0.0.0.0:443 --cert fullchain.pem --key privkey.pem --tokens tokens.txt
```

`--tokens` names a file of tokens, one a line; for each it prints `{"link": "index.html#token=<t>"}`, the bundle's page with the token in its fragment, which you send to that player. Its stdout is one JSON line each: `{"listening", "bundle"}`, the links, `{"step", "start_us", "visible"}` for each step (the step's start on the host's monotonic clock, and the SHA-256 of its full state as `serve` hashes `visible`), and `{"record"}` at the end.

## Where new code goes

- `src/bundle.rs`: the bundle as the web export wrote it: its manifest, each file checked against its SHA-256 (a gzip file inflated and checked again), the document, the track and the logic programs, and the piece built from them as the web player builds it.
- `src/seal.rs`: the module set the web player seals, without its GPU backends, so the host's runtime digest is the player's.
- `src/conn.rs`: one client's TLS connection, its upgrade and its messages, never waiting on a slow client.
- `src/serve.rs`: the step loop: connections, the clock, `deep-net`'s `Host`, and the planted hosts (`host_orders_by_arrival`, `host_strips_after_serializing`, `host_sleeps_fixed_16ms`) that `--planted` reaches.
- `src/main.rs`: the command line and what it prints. Proofs: `tests/acceptance/6010`.

## What it may import

`deep-net` (the host, its frames and its record), `deep-play` and the canvas crates the web player seals (to step the piece exactly as a client does), `deep-relay`'s `ws`, rustls with ring, miniz_oxide (a bundle's gzip files) and serde_json. Not named deep-canvas*: it holds a thread, sockets and a clock.

## Deviations

- The host tells a client its seat in one text message, `{"seated": {"player": p}}`, once its token checks and before the first snapshot; a refusal is a text `{"closed": {code, …}}` and a close frame whose reason is the code. Frames go only in binary messages.
- The match's clock starts at the first seat and the match ends when no admitted client is left; a seat's number is never given to a second client in one match.
- A connection's number is its seat, as `Host::hello` seats it, so at most 255 clients connect at once.
