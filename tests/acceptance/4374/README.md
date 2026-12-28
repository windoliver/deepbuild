# Acceptance tests for #4374: the relay's own RFC 6455 handshake and framer in place of tungstenite

Written blind from issue #4374 as the owner narrowed it on Dec 15 ("Replace tungstenite in deep-relay with the relay's
own RFC 6455 handshake and framer": its scope, its two acceptance criteria and its proof line), the two design sections
it links (Shared play; The net module: Relay and Join, Relay protocol) and base commit `80408a1fe0` ("Merge pull request
#5709 …"), by a job that never saw an implementation. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What it proves

| Criterion | ID | Test | File |
| --- | --- | --- | --- |
| 1: `tungstenite` leaves `Cargo.lock` with `http`, `httparse`, `sha1` and `data-encoding`, 698 → 693, nothing added | `AC1 #4374.b32c045c` | Cargo.lock holds none of the five, no package depends on them, and it is the base's lockfile less exactly those five; and its planted twin | `ac1-lockfile.test.ts` |
| 2: every existing #309 relay@1 test passes unchanged | `AC2 #4374.73a4c1ad` | `tests/acceptance/309` is what it is at `80408a1fe0` with no file added, and every test in it runs and passes | `ac2-309-unchanged.test.ts` |
| 2: a planted framer that skips client-to-server unmasking or accepts oversized frames fails | `AC2 #4374.73a4c1ad` | on the shipped relay, client frames masked with non-zero keys arrive intact and an unmasked one closes its sender; a frame of exactly `frame_bytes` arrives and one a byte past it closes its sender with `closed` reason `size`; and the two planted framers below are caught | `ac2-framer.test.ts` |

Each ID is `scripts/proof-change.mjs`'s `criterionId`: the first 8 hex digits of the SHA-256 of the criterion's text,
trimmed, white space collapsed.

## Surfaces it reads

- `Cargo.lock` in the checkout, and `git show 80408a1fe0:Cargo.lock` for the base's.
- `deep-relay --listen 127.0.0.1:0 --cert … --key … [--planted <name>]`, built with `cargo build --locked --bin
  deep-relay --bin deep-relay-suite` (through `tests/acceptance/281/helpers.ts`), behind a throwaway certificate made
  with the openssl CLI (through `tests/acceptance/549/helpers.ts`). The framer tests speak to it from Node as a browser
  would: TLS, an HTTP/1.1 upgrade with a random `Sec-WebSocket-Key`, and RFC 6455 frames this file writes, each client
  frame masked with a random key whose four bytes are non-zero (a zero key would hide a framer that skips unmasking),
  or, once, sent without the mask bit. They read the relay's `hello` (its `limits.frame_bytes`), `joined`, `start` and
  `closed` messages and relay@1 frames.
- `tests/acceptance/309`, run unchanged with `vitest run --root tests/acceptance/309 --no-file-parallelism`, which
  builds `deep-show`, `deep-relay` and `deep-relay-suite` itself and runs the relay suite, the relay kit and the macOS
  backend's connection.

## Planted programs

The issue's planted framers don't exist at the base. The implementer adds each as a `deep-relay --planted <name>`,
reachable through `Planted::named` as the base's planted relays are:

- `skips_unmasking`: its framer takes each client frame's payload as it arrives, applying no masking key, so a masked
  join or relay@1 frame reaches the relay as the masked bytes. The unmasking check must fail on it, naming a frame
  "masked with key".
- `accepts_oversized_frames`: its framer reads a frame whose payload passes the `frame_bytes` its hello names as it
  reads any other, and the relay forwards it. The oversize check must fail on it, naming a frame "past frame_bytes".

The lockfile twin needs no program: the base's own lockfile, and one that drops the five packages but adds a package
`planted-frame-codec` 0.1.0, must each be caught, and the base's lockfile less the five alone must pass.

A test against a plant passes when the plant is caught.

## Run them

```sh
npm ci
npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/4374 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/4374/tsconfig.json
```

`ac2-309-unchanged.test.ts` runs the whole #309 suite, which builds `deep-show` and takes many minutes. Every relay
runs on 127.0.0.1 at a port it picks and is stopped by its PID; nothing reaches another host.

## At the base

`BASE-FAILURE.txt` holds the run at `80408a1fe0`. There, `ac1-lockfile`'s first test fails (the lockfile still holds
`tungstenite` and its four, 698 packages) and its twin passes; `ac2-309-unchanged` passes, as tungstenite's relay does
the whole #309 suite (it needs `packages/contracts/dist`, which `npm run build --workspaces` makes, for the relay
kit); the shipped relay's unmasking and oversize tests pass,
since tungstenite already does both and the criterion keeps that; the two framer twins fail, as `deep-relay` refuses
`--planted skips_unmasking` and `--planted accepts_oversized_frames`, which don't exist there.
