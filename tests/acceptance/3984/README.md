# Acceptance tests for #3984: visibility masks and interest management on `net.server@1`

Written first, blind, from issue #3984 (its Scope, Fields, Design line, four acceptance criteria, Proof and Oracle
lines), the design sections `node scripts/design-section.mjs --issue 3984` prints, and the base commit `cf8c2e466`
("Merge pull request #4397"), by a job that never saw an implementation. No other worktree, branch, pull request or
stash was read. The implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- The issue (`gh issue view 3984 --repo windoliver/deepbuild`). Parent #3948 and siblings #3983 and #3985 were not
  opened; nothing here tests #3985's behaviour.
- The Oracle page `doneright/oracles/issues/3984.md` (branch `doneright`, DeepBuildAI/deepbuild): no upstream test
  for any of the four criteria, so there is no Oracle lane.
- The design: technical-design.md, The net module (Match to Authoritative server); canvas-primitives.md, Net: this
  copy's player.
- At the base, for surfaces only: AGENTS.md; GLOSSARY.md; `tests/acceptance/3983` (README, helpers, fixtures, tests,
  lane.json, BASE-FAILURE.txt); `tests/acceptance/549` (fixtures, helpers); `tests/acceptance/3969` (its program
  builder and fixtures); `crates/deep-net/src/server.rs` (`net.server@1`'s params, the host, its snapshots);
  `crates/deep-show/src/net/server.rs` (the `serve` and `server_replay` calls and their reply);
  `crates/deep-play/src/net.rs` (what a server snapshot's state holds); `crates/deep-logic/src/piece.rs` (element
  sizes); `scripts/proof-change.mjs` (`criterionId`).

## What the base already does, and these tests don't credit

The base has `net.server@1` (#3983) with `serve` and `server_replay`. Its host sends every seated client the same
full state in every snapshot (`Out::Snapshot`'s `state` is shared by every connection), which is the issue's Proof
line. It has no `visibility` or `interest` param, no per-connection capture of serialized bytes, no
`net.visibility_leak` check and no planted `server_broadcasts_full_state`. Every test here fails at the base and none
is a guard.

## Run them

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
npm ci                                      # once, in a fresh worktree
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs build --wait 120 -- sh scripts/lease \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/3984
node node_modules/typescript/bin/tsc -p tests/acceptance/3984/tsconfig.json
```

Each file builds `deep-show` (`full`) with #549's `useBuilds`. Everything runs in process through `deep-show run`:
no socket, relay, browser or other host. Each `it` has a 5,400,000 ms timeout.

**Gates.** None of these is a pass. `BLOCKED:` when cargo can't run. There is no timed reading.

## Criteria to tests

IDs are `#3984.` plus the first 8 hex digits of the SHA-256 of each criterion's text, trimmed, with white space
collapsed (`criterionId`), computed from the live issue.

| AC | ID | File (tests) | What it asserts |
|---|---|---|---|
| 1 | `#3984.5f9f7838` | `ac1-secret-hands.test.ts` (1) | Four players, 1,000 steps, `hand.cards` scoped `owner`. Player 1's captured bytes hold 0 of players 2, 3 and 4's card IDs, at least 995 of its own 1,000, and `net.visibility_leak` gives PASS with no failure |
| 2 | `#3984.95f59adb` | `ac2-interest-radius.test.ts` (1) | 16 players, 240 steps, `interest: {cell_size: 25, radius: 50}`. Player 1 sits at the origin; players 3 to 16 stay 80 m away; player 2 starts 80 m away and walks in from step 120, crossing inside 50 m at step 154. Player 1's bytes carry no update of players 3 to 16, the first update of player 2 at step 154 exactly, and one at every step from 154 to 239. `net.visibility_leak` gives PASS |
| 3 | `#3984.523fd58e` | `ac3-team-fog.test.ts` (1) | Four players in two teams (1, 2 on team 1; 3, 4 on team 2), 240 steps, `fog.seen` scoped `team`, 4 cells a team. Each socket carries each of its own team's cells at 235 or more steps, and never a cell of the other team. `net.visibility_leak` gives PASS |
| 4 | `#3984.44ef9de0` | `ac4-planted-full-state.test.ts` (1) | Criterion 1's judgement (`secretHandFailures`) passes the shipped server, and fails the planted `server_broadcasts_full_state` with a guard failure `net.visibility_leak {player: 1, array_path: hand.cards, index: 5..19}` |

Test count: 4. No Oracle lane (no upstream test exists for any criterion).

## The surface under test

Every row is marked as the issue's own, the design's own, the base's, or this job's choice. The implementer builds
these exactly, or takes a dispute to a blind redraft. All calls go through `deep-show run` (#393's scenario, built by
#549's `scenario`). Steps are server steps at `step_rate`.

### The kind (`fixtures.ts`'s `serverPiece`)

A 3D scene with a camera, a box, one `logic@1` item and the item `server`:

| Field | As written | Whose |
|---|---|---|
| `kind` | `net.server@1` | the base's (#3983) |
| `host`, `max_players`, `step_rate`, `auth`, `auth_timeout`, `join_in_progress` | `https://server.test/3984`, 32, 60, `token`, 5, true | the base's fields; the values this job's |
| `snapshot_rate` | 60, so a snapshot leaves at every step | the base's field; the value this job's |
| `visibility` | `{array_path: all \| owner \| team \| spatial}`, an `array_path` written `<logic item>.<array>` | the issue's; the path form this job's |
| `interest` | `{cell_size: 25, radius: 50}`, metres | the issue's; `cell_size` 25 this job's |
| the logic item's `step_rate` | 60, the server's | this job's |

`requires.modules` is `{scene3d, logic, net}` at `^1`. The piece must be `presented` with no error.

### Who an element belongs to (this job's)

The issue leaves open how the server learns which element belongs to whom. Each piece says it in its own logic
arrays, in the same logic item as the scoped array, element by element:

| Scope | Element `i` of `<item>.<array>` goes to player `p` when | Arrays it reads |
|---|---|---|
| `all` | always | none |
| `owner` | `<item>.owner[i] == p` | `owner`: i32, the scoped array's count, a player number |
| `team` | `<item>.team[i] == <item>.player_team[p − 1]` | `team`: i32, the scoped array's count; `player_team`: i32, one a player |
| `spatial` | the distance from `<item>.pos[i]` to `<item>.pos[j]`, where `<item>.owner[j] == p`, is less than `interest.radius` | `pos`: vec3 in metres, `owner`: i32, both the scoped array's count |

Distance is Euclidean over the vec3, measured on the state of the step being sent, so it's deterministic.
`cell_size` is the grid the server may use to find candidates; it never changes which elements are inside. An element
always goes to its owner. An array `visibility` doesn't name is `all`.

### The fixtures (`fixtures.ts`)

Each logic program is WebAssembly written as bytes, with no reads, laying its writes in declaration order (which is
also alphabetical) at `writes_at` 4096. Every value a test looks for is an f64 integer of 13 digits in a band of its
own, so it can't occur in the bytes by chance:

| Piece | Logic writes | What changes each step `k` |
|---|---|---|
| `cardsPiece` (`hand`) | `cards` f64 × 20 (`owner`), `owner` i32 × 20 (`all`): cards 0–4 are player 1's, 5–9 player 2's, and so on | each player's card `k mod 5` becomes `cardId(owner, k)` = 5·10¹² + owner·10⁶ + k |
| `arenaPiece` (`arena`) | `beacon` f64 × 16, `pos` vec3 × 16 (both `spatial`), `owner` i32 × 16 (`all`): element `i` is player `i + 1` | every `beacon[i]` becomes `beaconOf(i + 1, k)`; from step 120, `pos[1].x` = 80 − 0.875·(k − 119) |
| `fogPiece` (`fog`) | `seen` f64 × 8 (`team`), `team` i32 × 8 and `player_team` i32 × 4 (`all`): cells 0–3 team 1's, 4–7 team 2's | every `seen[i]` becomes `seenId(i, k)` |

Player 1's own `pos` is the origin; player 2's is (80, 0, 0) until step 119, then 50.25 m at step 153 and 49.375 m at
step 154. The other 14 stand at 80 m from the origin. A player's "update" at step `k` is a frame carrying its
`beacon` value.

### The call `serve`, extended (this job's)

```json
{"call": "serve", "doc", "steps", "tokens", "peers", "packets": [], "visible_at": [], "check": "net.visibility_leak"}
```

The base's call, its peers as #3983's (`{peer, token, auth_at, join_step}`; peer `n` is seated as player `n`). Two
additions:

- Each peer view in the reply gains `wire: [{step, bytes}]`: every frame the server serialized onto that peer's
  connection, in order, `bytes` the exact bytes as base64, `step` the server step whose state the frame carries. This
  is the issue's "raw socket capture". It is taken after serialization and before any client code runs, so a client's
  filtering can't hide what crossed. Frames are neither compressed nor encrypted, and they hold each logic value as an
  8-byte little-endian f64, an 8-byte little-endian i64, or decimal text; the tests find a value in any of those. The
  base's other peer fields stay.
- `check: "net.visibility_leak"` runs the issue's packet-inspection guard over every peer's `wire` and adds
  `check: {kind: "net.visibility_leak", verdict, failures}` to the reply, the shape #549's `checkOf` reads. Each
  failure is `{code: "net.visibility_leak", player, array_path, index}` (the issue's fields): a frame on player
  `player`'s socket carried element `index` of `array_path`, which isn't that player's. `verdict` is `PASS` only when
  `failures` is empty. It reports at least one failure for each player whose socket leaked.

### Planted twin

| Name | Criterion | The wrong program | Whose |
|---|---|---|---|
| `server_broadcasts_full_state` | 4 | a server that serializes the full state onto every socket and leaves hidden cards for the client to filter | name this job's, program the issue's |

It is reached only through the scenario's `planted` and changes nothing else.

## Readings these tests take

- **"0 bytes matching player 2/3/4's secret card IDs."** No frame on player 1's socket holds any of their 3,000 card
  IDs in any of the three encodings above. Player 1's own IDs must show (at least 995 of 1,000), so a server that sends
  nothing, or encodes so the capture can't be read, fails.
- **"0 updates for players stationed at 80 m."** No frame on player 1's socket carries the `beacon` of players 3 to 16.
- **"Begins receiving updates on the exact tick a player crosses inside 50 m."** The first frame carrying player 2's
  beacon is step 154's, the first step it is under 50 m, and every step to 239 has one. Inside means strictly less
  than the radius.
- **"Strictly to teammates and never to opposing-team sockets."** Every player gets each of its own team's cells at 235
  or more of 240 steps and none of the other team's.
- **The guard.** `net.visibility_leak` must also pass on every honest run, so the guard is proven on both sides of
  criterion 4.

## Not tested

`all` arrays reaching everyone (they are only present), `interest` without `visibility`, a player that owns no
`pos`, `cell_size` other than 25, joins in progress or leaves under masks, `server_replay` of a masked match, delta
snapshots and client prediction (#3985), live sockets, the web player.

## What the implementer adds outside this folder

The `visibility` and `interest` params, per-connection stripping before serialization, `wire` on each peer view, the
`net.visibility_leak` check and the planted name. `lane.json` is here already.
