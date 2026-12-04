# Acceptance tests for #4420: relay seat spoofing, a second start, a stalled reader's outbox and idle wakeups

Written first, blind, by a job that saw only issue #4420's body, the design sections it links and base commit
`5aee25592` (`origin/main`). No implementation existed. The implementing agent doesn't edit these files (AGENTS.md,
Proof). A dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #4420's body (not its comments): its evidence-status note, three findings, Scope, five acceptance criteria and
  Proof. The evidence note says the findings come from an old checkout and must be reproduced on `main` first; these
  tests are that reproduction.
- The design: `node scripts/design-section.mjs --issue 4420` (Shared play; the net module: Relay and Join, Relay
  protocol). AGENTS.md.
- At the base, for surfaces only: `crates/deep-relay/src/relay.rs` (`Planted`, `control`, `forward`, `leave`, the
  `closed` message), `wire.rs` (the 27-byte header, `player` at byte 16), `bin/deep-relay.rs` (`--planted`),
  `formal/tla-trust/` (README, `RelayAndLearnedLayer.tla` and its configs), `scripts/proof-change.mjs`
  (`criterionId`), and the suites `tests/acceptance/281/` (relays, clients, frames, memory readings),
  `tests/acceptance/309/` (certificates, `REPO`), `tests/acceptance/549/` (`TIMEOUT`, `none`, `useCertificate`) and
  `tests/acceptance/4470/` (how a TLC model test is written). Those helpers are imported read-only.

## Run them

```sh
npm ci
npm run build --workspaces
PATH=<rustup bin>:$PATH JAVA=<java 11+> TLA2TOOLS=<path to tla2tools.jar> CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/4420 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4420/tsconfig.json
```

`lane.json` runs the folder alone: ac2 to ac4 build `deep-relay` with cargo (through #281's `useRelayBins`) and start
relays and TLS clients on 127.0.0.1 at ports they pick; ac4 reads resident memory and CPU time; ac5 runs all of
#309, which builds `deep-show`. Every process is stopped by its own PID. Certificates are throwaway ones made with the
`openssl` CLI in a temp folder. ac1 runs TLC as `"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC`; with no Java or no jar it fails
with a message starting `BLOCKED:`, never a pass. No network beyond 127.0.0.1, no model call.

## Criteria to tests

Each tag is `#4420.` plus the first 8 hex of the SHA-256 of the criterion's text, trimmed and white space collapsed.

| Tag | Criterion | File | Test |
|---|---|---|---|
| AC1 `#4420.bddade47` | Hardened model, 0 violations | `ac1-model.test.ts` | TLC checks formal/tla-trust/RelayAndLearnedLayer.tla with its .cfg exhaustively and finds 0 violations of NoSeatSpoofing, StartAtMostOnce, BoundedRelayOutbox |
| | twins | | a planted config where … (`.skips-seat-check.cfg`, `.joins-after-start.cfg`, `.unbounded-outbox.cfg`) makes TLC find its invariant violated |
| AC2 `#4420.bc31acb0` | `frame[16] != own_seat` reaches no peer | `ac2-seat-spoof.test.ts` | on the shipped relay, seat 0 of a started three-seat match sending a frame stamped player 1 delivers zero bytes of it to seats 1 and 2, and either its own next frame arrives or the match is told it closed as spoof |
| | twin | | a planted relay that skips the frame[16] == sender check (`--planted skips_seat_check`) delivers the spoofed frame and fails |
| AC3 `#4420.916a2261` | No join or second start after start | `ac3-start-once.test.ts` | on the shipped relay, after a two-seat match starts and seat 1 leaves before any binary frame, a new connection's join is refused "started" and seat 0 hears start exactly once |
| | twin | | a planted relay that reads "running" from the first forwarded frame (`--planted joins_after_start_before_frame`) seats the new connection, sends a second start and fails |
| AC4 `#4420.9c6f98e9` | Stalled reader closed, RSS bounded | `ac4-stalled-idle.test.ts` | on the shipped relay, a seat that stops reading while its peer sends at 85% of the hello's limits is closed within 10 s, its peer is told, the sender stays, and the relay's resident memory stays under 64 MiB |
| | twin | | a planted relay whose outbox to a seat has no bound (`--planted unbounded_outbox`) keeps the stalled seat while its memory grows, and fails |
| AC4 | 50 idle connections < 0.1% CPU | `ac4-stalled-idle.test.ts` | on the shipped relay, 50 joined connections idle for 30 s cost it under 0.1% of one CPU, all 50 still open |
| | twin | | a planted relay that wakes every 2 ms for each idle connection (`--planted busy_poll`) uses 0.1% or more and fails |
| AC5 `#4420.e47e8b8a` | #309 passes unchanged | `ac5-309-unchanged.test.ts` | tests/acceptance/309 is byte-for-byte what it is at the merge base with origin/main, with no file added |
| | | | every test in tests/acceptance/309 runs and passes, none skipped, its own planted relays failing inside it |

## Planted programs the implementation must provide

`deep-relay --planted <name>`, each the shipped relay with one wrong program:

- `skips_seat_check`: forwards a seated copy's frame whatever its byte 16 says, as the base's `forward` does (it
  checks only the match ID).
- `joins_after_start_before_frame`: decides a plain relay@1 match is running from whether a frame was forwarded, not
  from whether `start` went out, so a Join to a seat freed after the start but before any frame is seated and the
  match starts again, as the base's `control` does with `held.forwarded`.
- `unbounded_outbox`: queues frames for a seat that stopped reading with no bound and never closes it for that.
- `busy_poll`: wakes every 2 ms for each idle connection (a 2 ms read timeout or poll timeout per connection).

TLC configs beside the model in `formal/tla-trust/`, each `RelayAndLearnedLayer.<name>.cfg`, planting one wrong program
that TLC must find violated:

- `skips-seat-check` → `NoSeatSpoofing`; `joins-after-start` → `StartAtMostOnce`; `unbounded-outbox` →
  `BoundedRelayOutbox`.

AC5's wrong programs are #309's own planted relays and backends, which its tests fail inside the run.

## Readings where the issue leaves a choice

- **Rejected/disconnected (AC2).** Either is accepted. What is asserted is that no byte of the spoofed frame reaches
  another seat, and that the relay either forwards the sender's next honest frame or tells the match it closed the
  sender, so a relay that forwards nothing does not pass. If it closes the sender, the reason must be `"spoof"`
  (Scope).
- **The refusal (AC3)** is `{"refused": "started"}`, Scope's value.
- **The stalled reader's reason (AC4)** is not pinned. Scope says `"slow"`, but #281's AC9 asserts `"left"` for the same
  case on the same relay and the criterion names none, so the test asserts a `closed` naming the stalled seat.
- **"RSS strictly bounded" (AC4)** is read as under 64 MiB, #281's bound for the same relay, while a peer sends at 85%
  of the hello's limits. "Once its outbox fills" is read as within 10 s.
- **"< 0.1% CPU" (AC4)** is the relay process's CPU time over a 30 s window after 50 connections join 25 two-seat
  matches, divided by the window. A reading over the bound with a 1-minute load above the core count reads
  `INCONCLUSIVE`, never a pass. "Zero 2 ms wakeups" is proved through the `busy_poll` twin, which the same reading
  must catch.
- **"Unchanged" (AC5)** is read against the merge base with `origin/main`, so a later merge of main does not fail it.

## At the base

`BASE-FAILURE.txt` is the run at `5aee25592`. AC1 fails: the model has none of the three invariants and the three
planted configs don't exist. AC2 and AC3 reproduce the issue's findings 1 and 2 on `main`: the spoofed frame reaches
both other seats (47 bytes each), and a Join after the start takes the freed seat and seat 0 hears start twice. Every
`--planted` twin fails at the base because the relay names no such program. AC4's two shipped-relay tests pass at the
base: the base relay is already one `poll` loop with no per-connection thread or 2 ms timer, and it closes a stalled
reader through its 1 MiB write buffer (as #281's AC9 shows). Finding 3 does not hold on `main`, as the issue's evidence
note allows. AC4 still proves its criterion through its twins. Before committing, a throwaway process with 50 timers
at 2 ms read about 1% over 30 s by the same `ps` reading, ten times the bound, so the `busy_poll` twin is within what
the reading sees. AC5 passes at the base once `npm run build --workspaces` has run (#309's kit tests are `BLOCKED`
without `packages/contracts/dist`).

## Not asserted

- Mismatched match IDs (`"bad_frame"`): the base already drops them and no criterion names them.
- How the relay does its I/O (`mio`, `tokio`, `poll`), the outbox's exact cap (256 frames / 4 MiB is Scope's example),
  and the model's reachable state count.
