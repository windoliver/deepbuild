# Blind redraft of #5871's criterion 4: 1,000 rooms open and close, and the relay keeps nothing of them

Written blind from issue #5871's text (its Scope and Surface list), the design sections it links (technical design:
Relay and Join, Dogfooding, Wrong programs; canvas primitives: Net `net@1`, Net: relay and Join, Net: relay protocol
`relay@1`) and the base `2e51e1698680b6c736106919c93d1e6f38021f37`. No other branch, ref, pull request or worktree was
read. The implementing agent doesn't edit these files (AGENTS.md, Proof).

Criterion 4, `#5871.2ddf24cf`: "After 1,000 rooms open and close, the relay's memory is within 5% of its start and it
lists no room; a planted relay that keeps closed rooms fails, naming the count".

## Each part: surface, expected value, wrong program

| Part | Surface (the issue's Surface list) | Expected value | Wrong program |
|---|---|---|---|
| A room opens and closes | a WebSocket connection to the shipped `deep-relay` asking subprotocol `relay.3`, whose hello names `protocol: relay@3`; `{find: {card}}` with a fresh card (64 lowercase hex digits), answered `{found: {match, seat}}`; relay@2's `join {match, players: 2, min: 2, open: true}` (open true as seat is 0), answered `joined`; then the connection closes, the room's last | every one of 1,000 finds for 1,000 distinct cards is answered seat 0 in a 32-hex match ID, all 1,000 distinct, each join seated | the base relay: it speaks no relay@3, so its hello names relay@1 |
| Start | the relay's resident size as `ps -o rss=` reads it (`residentMiB` of `../281/helpers.ts`), read after its first 1,000 connections (each asks `relay.3`, reads the hello, closes) have opened and closed, and before the 1,000 rooms | a reading | none: it is the baseline |
| Memory within 5% | the same reading once all 1,000 rooms have opened and closed | within 5% of the start, either way: `abs(end − start) ≤ 0.05 × start` | a relay that keeps what closed rooms cost |
| Lists no room | for each of the 1,000 match IDs, a fresh connection's relay@2 `join {match, players: 2, min: 2, open: false}`; for each of their cards, a fresh connection's `find` | each join is refused `unknown`; each find is answered seat 0 in a match ID none of the 1,000 rooms had | `deep-relay --planted keeps_closed_rooms`: its failure reads `the relay still lists N of 1000 closed rooms`, N the count of rooms for which either probe shows the room kept |

Joins probe with `open: false` so a probe never opens the room it asks about (relay@2: open is true only from the copy
that drew the ID). Each find goes on a fresh connection, one find a connection, under the hello's `finds_per_s = 1`.
Probes run after the end reading, so they don't count in it.

## The planted relay

`keeps_closed_rooms`, chosen as the base relay chooses its planted relays: `deep-relay --planted <name>`
(`crates/deep-relay/src/bin/deep-relay.rs`, `Planted::named` in `crates/deep-relay/src/relay.rs`), never an environment
variable. The name follows the criterion's words, "a planted relay that keeps closed rooms", in the form of the base's
`keeps_closed_buffers`. The implementation adds it: a relay that, once a room's last connection closes, keeps the room
listed for its card and match ID.

## Tests

| Test | ID | Asserts | Plant |
|---|---|---|---|
| `AC4 #5871.2ddf24cf after 1,000 found rooms open and close, the shipped relay's resident memory is within 5% of its start and it lists no room` | `#5871.2ddf24cf` | every hello names relay@3; the 1,000 rooms open; end within 5% of start; no room listed | none |
| `AC4 #5871.2ddf24cf a planted relay that keeps closed rooms fails, naming the count` | `#5871.2ddf24cf` | the same judgement fails it with `still lists N of 1000 closed rooms`, N at least 1 | `keeps_closed_rooms` |

The test logs both readings and the 1-minute load. At the base both tests fail: the shipped relay's hello names
relay@1 and no find is answered, and the base refuses the planted name (`no planted relay keeps_closed_rooms`).

## Run it

One file, alone (`lane.json`), under the machine's throttle:

```sh
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5871-redraft-ac4 ac4-rooms-memory.test.ts --testTimeout=5400000 --hookTimeout=1800000
node node_modules/typescript/bin/tsc -p tests/acceptance/5871-redraft-ac4/tsconfig.json
```

It builds `deep-relay` and `deep-relay-suite` in `beforeAll` (`useRelayBins` of `../281/helpers.ts`) and makes a
throwaway certificate with openssl (`useCertificate` of `../549/helpers.ts`); without cargo or openssl it is BLOCKED.
Imports, read only: `../281/helpers.ts`, `../549/helpers.ts`.

Not run here: this job's machine runs no tests, builds or type checks.
