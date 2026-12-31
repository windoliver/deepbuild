# Acceptance tests for #5871: join without a link, a find for a room of the same piece, and a relay that keeps only open rooms

Written first, blind, from issue #5871 (its body, Scope with the surface added 2026-12-31, Fields, design line, seven
acceptance criteria, Proof line and its one comment, the owner's decision), the design sections it links and the base
commit `1b173c8cb6` (main), by a job that never saw an implementation. No other worktree, branch, pull request, stash
or note was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job (design: Dogfooding).

Lean: one file per criterion, criterion 1 in two (the web player's half needs headless Chrome with WebGPU, the reference
Mac), each test's name carrying its criterion's ID, and exactly the planted programs the criteria name, plus the relay
criterion 5 plays against. Nothing is ported: the issue names no upstream test.

## What was read

- The issue as saved, with its comment. Where it and the design disagree (the design's "not in this module:
  matchmaking"), these tests follow the issue, on the owner's decision in that comment.
- The design: `docs/technical-design.md` Relay and Join, Relay protocol (and its datagram transport), Wrong programs,
  Dogfooding; `docs/canvas-primitives.md` Net `net@1`, Net: relay and Join, Net: relay protocol `relay@1`. `AGENTS.md`,
  `GLOSSARY.md` and `CONTRIBUTING.md` for the rules.
- The suites this one imports, read-only: `549/` (`useBuilds`, `useCertificate`, the door `startDoor`, `Script`,
  `scenario`, `runShow`, `promptOf`, `playedOf`, `copyOf`, `hashFailures`, `livePair`, `linkFrom`, `Tab`), `278/`
  (`roomPiece`, `roomPlays`, `appCopy`, `lobbyCall`, `startOf`, `relayAndDoor`, `exportWeb`, `openPlayer`, `webStart`,
  `waitFor`; its README's surface), `281/` (`startRelay` with `--planted`, `useRelayBins`, `relaySuite`, `residentMiB`,
  `pace`, `within`), `309/` and `277/` (READMEs: the relay suite, the planted log, seats).
- At the base, only for surfaces: `crates/deep-relay/src/relay.rs` (planted names, `hello`, `control`: rooms, `min`,
  refusals), `wire.rs` (digests, subprotocol `relay.2`), `ws.rs` (`upgrade`), `datagram.rs` (`ask`), `suite.rs` (check
  names); `crates/deep-net/src/card.rs` (the card, `to_json`, the link's `start=`), `prompt.rs`;
  `crates/deep-player/web/element.js` (`data-deep-join`); `crates/deep-show/Cargo.toml` (test features);
  `packages/contracts/slots/relay@2.json`, `digests.json`; `scripts/proof-change.mjs` (`criterionId`),
  `scripts/wait-ratchet.mjs`, `scripts/lanes-lists.mjs` (`lane.json`).

Code was read only to learn the surfaces. Every expected value comes from the issue, the design and `fixtures.ts`.

## What the base does

Not run here: this job ran nothing on its machine (no cargo, node or vitest), so there is no `BASE-FAILURE.txt`. From
the base's code: the shipped relay answers `relay.3` as it answers no subprotocol, with relay@1's hello; it has no `find`,
no `--finds-per-s` and none of this suite's planted names (`no planted relay`, exit 2); `digests.json` has no
`relay@3` and `slots/relay@3.json` doesn't exist; `net@1` has no `find` field, so the piece with `find: true` is expected
to be refused, and `state.join` has no member `find`. So every test is expected to fail at the base, and none is a
guard; criterion 7's reads INCONCLUSIVE.

## Run them

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
npm ci                                    # once, in a fresh worktree
for f in ac1-find-room ac1-app-and-web ac2-other-cards ac3-find-message ac4-no-room-kept ac5-old-relay ac6-click-and-flood ac7-taste; do
  CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs build --wait 30 -- \
    node node_modules/vitest/vitest.mjs run --root tests/acceptance/5871 --no-file-parallelism $f.test.ts
done
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5871/tsconfig.json
rm -rf tests/acceptance/5871/node_modules
```

| File (tests) | Builds | Starts |
|---|---|---|
| `ac1-find-room.test.ts` (1) | `deep-show` (`full`), `deep-relay` | the shipped relay behind the door; two lobbies of two app copies |
| `ac1-app-and-web.test.ts` (1) | the same | the relay and door; the web bundle served; headless Chrome; one app copy |
| `ac2-other-cards.test.ts` (2) | `deep-show` (`full`, `full,test-logic-version-bump`, `full,test-physics-rapier-patch`), `deep-relay` | two shipped relays and the planted one with test connections; the relay behind the door with seven app copies; the planted relay behind a door with two |
| `ac3-find-message.test.ts` (2) | `deep-show` (`full`), `deep-relay` | the relay behind the door; one copy that opens a match by Join, one that finds; again under the planted backend |
| `ac4-no-room-kept.test.ts` (2) | `deep-relay` | the shipped relay, then the planted one, each with 3,000 test connections |
| `ac5-old-relay.test.ts` (2) | `deep-show` (`full`), `deep-relay`, `deep-relay-suite` | the shipped relay, test connections and the relay suite; the planted old relay behind the door with three app copies |
| `ac6-click-and-flood.test.ts` (2) | `deep-show` (`full`), `deep-relay` | the relay behind the door and one app copy; the relay and three test connections |
| `ac7-taste.test.ts` (1) | nothing | nothing: it reads the record |

Every relay, `deep-show` and Chrome is stopped by its own PID after its test; doors and test connections live in the
test process and close after each test; everything listens on 127.0.0.1. **Waits**: no fixed wait in this folder. A
test waits for a message, a close or a run's end; #278's `waitFor` and #549's `linkFrom` poll (their own files' pacing),
and #281's `within` bounds a test connection's waits (its `// deadline:`). **Gates**: `BLOCKED:` as #549's helpers say it
(cargo, openssl, Chrome or WebGPU missing); `INCONCLUSIVE:` when criterion 6's flood isn't closed within its bound and
the 1-minute load is above the cores (#281's `lateOrInconclusive`), or criterion 7's pictures or call are missing. A
relay that never closes the flood is a failure at any load.

## The lanes line

`tests/acceptance/5871/lane.json`: `alone`, why `binary: …`; `timed`: `ac4-no-room-kept.test.ts` (a memory reading)
and `ac6-click-and-flood.test.ts` (a close bounded in seconds); `slow`: the five files that play live app copies.

## Criteria to tests

IDs are `#5871.` and the first 8 hex digits of the SHA-256 of each criterion's text, white space collapsed and trimmed
(`criterionId` in `scripts/proof-change.mjs`), computed by this job from the saved issue.

| AC | ID | File (tests) | Surface | What it asserts | Wrong programs it fails on |
|---|---|---|---|---|---|
| 1 | `#5871.2e15d4fe` | `ac1-find-room.test.ts` (1); `ac1-app-and-web.test.ts` (1, reference Mac) | `state.join.find`; a person's click; `lobby`; `state.start`, `play_match`; the door; `data-deep-find`, `data-deep-start`, `probe().match` | The prompt offers "Find a room" beside Join. Two copies each click it with no link: on the door the first find is answered `found` seat 0, the second the same match at seat 1; each copy then joins that match with `players` 8, `min` 2 and `open` true exactly for seat 0; with two in, the first player's lobby says 2 joined and its Start is `open`; after a person's click on Start both play 720 steps in one match with equal full-state hashes at 10 or more shared hash steps (600 steps). The same with the web player's copy first and the app's second, the web player's Start clicked | the merge base (no find); a relay that opens a room a find each, or seats a second find elsewhere; a copy that joins with `open` true from seat 1; a found room that doesn't start by #278's Start |
| 2 | `#5871.d7ceebaf` | `ac2-other-cards.test.ts` (2) | `deep-relay` `find`/`found` over `relay.3`; `deep-relay --planted seats_by_arrival`; the app's finds through the door; `state.join.refused` | Test connections: after a room opens for card x, a find for card y gets seat 0 of another match, and a second find for x seat 1 of x's room; the planted relay fails this judge, naming x's match and "another card". App: while the first copy waits in its found room, a copy of another document, one of the `test-logic-version-bump` build and one of the `test-physics-rapier-patch` build each get seat 0 of a match of their own and say player 1; then a copy of the same bundle lands in the first room at seat 1. Under the planted relay the other document lands in the first room, the judge fails naming that match, and its prompt is `refused: {mismatch: {what: "document"}}` with "document" in its words | a relay that seats finds by arrival order alone (planted); one that ignores the module set or the runtime digest in the card |
| 3 | `#5871.ad1bb7d0` | `ac3-find-message.test.ts` (2) | the door (the recording proxy); `link_to`'s link; scenario `planted: net_find_sends_host` | The one find that crosses the door is `{find: {card}}` with no other member at either level, `card` equal to the SHA-256 of the start card the same build's link carries (`start=`), its request with no `cookie`, `authorization` or `proxy-authorization`, its bytes holding neither this machine's host name nor its user name. Under the planted backend the find holds the host name, and the judge fails naming the field | a backend that adds the host name (planted); one that sends a cookie, a credential or another member |
| 4 | `#5871.2ddf24cf` | `ac4-no-room-kept.test.ts` (2) | `deep-relay`; `ps -o rss=`; `deep-relay --planted keeps_closed_rooms` | 1,000 rooms each opened by one connection's find and join and closed by its leaving; the relay's resident memory then at most 5% over its reading after its first line; a join with `open` false to each of the 1,000 IDs refused `unknown`; a find for each of their cards answered seat 0 in a match none of them had. The planted relay fails, naming how many closed rooms it still lists | a relay that keeps closed rooms (planted) |
| 5 | `#5871.346df9fd` | `ac5-old-relay.test.ts` (2) | `digests.json`, `slots/relay@{1,2,3}.json`, `d1Digest`; the hellos; `deep-relay-suite`; `deep-relay --planted speaks_no_relay3`; `lobby`, `state.join`; `livePair` | relay@1's and relay@2's committed digests and their slot files' digests are the base's; `slots/relay@3.json` exists, holds relay@2's members and `find`, `found`, and `digests.json`'s `relay@3` is its d1 digest; the shipped relay answers no subprotocol with relay@1's hello, `relay.2` with relay@2's and `relay.3` with relay@3's, each with its digest and the subprotocol it was asked; the relay suite `PASS`, exit 0, with `checks["relay@3"]` `PASS`. Against the old relay: before a click the prompt offers both choices; after a person's click on "Find a room" the `lobby` call answers a code, the prompt shows Join alone (`state.join.find` null), no find crossed the door and the copy read a hello; then two copies join through a link and play 200 steps to equal hashes | a change to relay@1's or relay@2's shape; a relay suite with no relay@3 cases; a copy that sends a find to a relay without relay@3, or keeps offering it |
| 6 | `#5871.94cfa546` | `ac6-click-and-flood.test.ts` (2) | `state.join`, `track`, `logic`, `input` with `source: synthetic`, `play_match`, `sockets`, the door; relay@3's hello, `find`, `closed` | A piece with `find` and a decoy press control `find` its tour presses: at the start, after the tour's entries and 100 steps of its logic, after the agent's posted click and after deep_drive's click in a replica on "Find a room", the prompt is `open` and still offers it; `play_match` answers `not_joined`; `sockets` is empty and no connection reached the door. relay@3's hello names `limits` `{frames_per_s: 240, frame_bytes: 65536, finds_per_s: 1}`; a seated connection and one holding no seat each sending 10 finds a second are each sent `{closed: {reason: "finds"}}` and closed within 8 s, and the seated one's room's other copy is told `closed {match, player: 0, reason: "finds"}` | a find on anything but a person's click; a relay with no bound on finds, or one that closes without saying why |
| 7 | `#5871.8778a614` | `ac7-taste.test.ts` (1) | `docs/evidence/5871/`, `TASTE.json` | The two pictures exist and the recorded call names their SHA-256s and says `looks_right`. No picture is read | a run with no pictures; a call on other pictures; `looks_wrong` |

Test count: 2 + 2 + 2 + 2 + 2 + 2 + 1 = 13.

## The surface under test

Everything in the app is driven through `deep-show run` (#549's scenario and calls, #278's `lobby`), the web player in
headless Chrome (#549's `Tab`), the relay through `deep-relay` and the relay suite through `deep-relay-suite`. **Each
name below is marked as the issue's own, the design's, one the base has, or this job's choice. The implementer builds
exactly these, or a dispute goes to a blind redraft.**

### relay@3 and the shipped relay

| Name | What | Whose |
|---|---|---|
| `relay@3`, `packages/contracts/slots/relay@3.json`, its digest in `digests.json` beside relay@1's and relay@2's | relay@2's members and `find`, `found` | the issue's |
| WebSocket subprotocol `relay.3`; `{ask: relay@3}` on `relay-datagram@1` | how a copy asks for it; the hello names `protocol: relay@3` | the issue's (the datagram ask isn't tested here) |
| `{find: {card}}` → `{found: {match, seat}}` or `{refused: card}` | `card` 64 lowercase hex digits; `match` 32; `seat` 0 to 7 | the issue's |
| `join` after `found` | relay@2's, with the piece's `players` and `min`, `open` true exactly for seat 0 | the issue's |
| `limits.finds_per_s: u16 = 1`, `--finds-per-s` | beside `frames_per_s` and `frame_bytes`; counted as #281 counts frames | the issue's (the flag isn't tested here) |
| `{closed: {reason: finds}}` to the flooder; `closed {match, player, reason: finds}` to its room | | the issue's |
| `checks["relay@3"]` in the relay suite's report | the new cases | this job's (beside the base's `relay@2`) |
| `deep-relay --planted seats_by_arrival` | seats each find in the first room with a seat free, whatever its card | criterion 2's program; the name this job's |
| `deep-relay --planted keeps_closed_rooms` | keeps a room, its seats free, after its last connection closes, and lists it to joins and finds | criterion 4's program; the name this job's |
| `deep-relay --planted speaks_no_relay3` | a relay as the base's: relay@1 and relay@2 alone, so `relay.3` gets relay@1's hello | the relay criterion 5 names; the name this job's |
| the planted log, `{"listening"}` line | | the base's (#309) |

### The app's prompt (`scope` → `state.join`)

#549's `{state, relay, players, courtesy, refused, text, button}`, with:

| Member | What | Whose |
|---|---|---|
| **`find`** | `{label: "Find a room", button: [x, y, w, h]}` in panel px when the piece's `net@1` has `find: true` and the copy was opened with no match ID; `null` when it shows Join alone (no `find`, a link, or a relay whose hello named no relay@3) | the second choice the issue's; the member, its label and its shape this job's |
| `refused: {mismatch: {what: "document", …}}` | a found room's copies whose cards differ | the design's; the base's member |

`button` stays Join's. A person's click is #549's press and release at a button's centre. After a click on `find`, the
copy asks for `relay.3`, sends `find`, then `join`; #278's **`lobby`** call follows it as it follows a Join (it returns
once `until.joined` copies are in the room), and answers a `code` (any) when a relay's hello names no relay@3 *(this
job's reading)*. `play_match` and `state.start` are #278's.

### The web player

Join stays the first `button` of `[data-deep-join]`; the second choice is a **`button[data-deep-find]`** inside it,
whose text is "Find a room" *(this job's)*. `data-deep-start` and `probe().match` are #278's and #549's.

### `net@1`

`find: bool = false` *(the issue's)*. The pieces are #278's eight-seat piece with `find: true` and, in criterion 5, its
two-player variant.

### Planted programs

All are planted names a shipped binary takes, as #281's and #309's are; none is a twin, so there is no `twins.json`.

| Name | Through | Criterion | The wrong program |
|---|---|---|---|
| `seats_by_arrival` | `deep-relay --planted` | 2 | seats finds by arrival order alone |
| `net_find_sends_host` | scenario `planted` | 3 | the app's backend adds a member holding the machine's host name to its find |
| `keeps_closed_rooms` | `deep-relay --planted` | 4 | keeps closed rooms |
| `speaks_no_relay3` | `deep-relay --planted` | 5 | not a wrong program: the old relay the criterion plays against |

## Readings where the issue leaves a choice

- **"Two copies of one bundle"** (criterion 1): copies of one document in one build. **"With no link between them"**: each
  opened with no `link`. **"The first sees Start by #278's rule"**: seat 0's copy, with two joined, has `state.start`
  `open` (in the app) or `data-deep-start` `open` (in the web player). Where Start is drawn is read from a first lobby of
  two that is then stopped, as #278 reads it. **"Agree for 600 match steps"**: 720 steps played, equal hashes at 10 or
  more shared hash steps.
- **"Another bundle"** (criterion 2): the same piece under another title, so its document hash differs. **"Another module
  set"**: the `test-logic-version-bump` build (the logic module's version raised). **"Another runtime digest"**: the
  `test-physics-rapier-patch` build. **"Opens its own"**: seat 0 of a match ID none of the earlier rooms had. **"Its
  Join is refused mismatch, naming what differs"**: the prompt's `refused.mismatch.what` is `document`.
- **"The card's hash"** (criterion 3): the SHA-256 of the bytes the first player's link carries base64 in `start=`, which
  is the card as `card.rs` writes it. **"A cookie, credential, name or reading"**: the three headers, any member but
  `find.card`, and this machine's host and user names. **"Naming the field"**: the failure says "holds the field".
- **"Within 5% of its start"** (criterion 4): at most 5% over. **"1,000 rooms open and close"**: each by its one
  connection's find, join and close.
- **"Shows Join alone"** (criterion 5): no copy can know a relay's protocols before a person's click, since it opens
  nothing before one; so the prompt offers both choices first, and after the click on "Find a room" and the relay's
  hello it shows Join alone, having sent no find. **"A link's Join works as today"**: #549's pair through a link.
- **"An agent's tool"** (criterion 6): a click on the second choice posted by the agent's own process (pid 4100), as a
  tool would; **"a replica"**: #549's deep_drive click (pid 4102). **"A tour"**: a decoy press control `find` its tour
  presses, and its entries loaded on the track. **"Floods finds past the hello's bound"**: 10 finds a second, ten times
  the default `finds_per_s`; the 8 s bound is a hang guard, not the criterion's.
- **Player numbers**: reports count from 1, relay messages' `seat` and `player` from 0.

## The taste call (criterion 7)

The check run takes `docs/evidence/5871/join-prompt-app.png` (the app's Join prompt with both choices) and
`docs/evidence/5871/join-prompt-web.png` (the web player's) *(the names this job's)*, and the call is recorded in
`tests/acceptance/5871/TASTE.json` in #278's form: `{issue: 5871, criterion: "#5871.8778a614", verdict: "looks_right" |
"looks_wrong", who, when, screenshots: {<name>: <sha256>}, note?, maker}`.

## Not tested, because no criterion reaches it

`relay-datagram@1`'s `{ask: relay@3}` (the relay suite's cases may run it); `--finds-per-s` and a connection kept at the
bound; `{refused: card}` for a bad card (a relay suite case); a held seat freed after 10 s; three or more copies in one
found room; joins after the start and empty seats played by bots in a found room (#277's and #278's own suites).

## What the implementer adds outside this folder

relay@3's contract and digest; `find`, `found`, `refused: card`, the bound and `closed {reason: finds}` in the shipped
relay, with `--finds-per-s` and the three planted names; the relay suite's `relay@3` cases; `net@1`'s `find`, the
prompt's second choice in the app (`state.join.find`) and the web player (`data-deep-find`), the copy's find and join,
`lobby` after a find, the card check in a found room, and the planted `net_find_sends_host`; the design and
`docs/canvas-primitives.md` lines the issue gives; `docs/evidence/5871/` and `TASTE.json`.
