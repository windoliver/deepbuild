# Acceptance tests for #1811: a sync's diff is shown whole before you approve it, or says what it leaves out

Written first and blind, at base commit `79a905b89` (main), from issue #1811 (its problem, Scope, four acceptance criteria
and Proof), the design and the base, before any implementation. The implementing agent does not edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). `TASTE.json` is the one file here
a person's call changes.

## What was read

- Issue #1811; #147, #148, #1808 and #3234 only for the words #1811 leans on (the question card, the Agents page and its
  "Approve the sync" panel, the card's fold and its read-to-the-end hold, a yes held until its evidence was shown).
- The design, as `node scripts/design-section.mjs --issue 1811` prints it: First-party extensions that ship on by
  default; An ask, and your answer getting back. `docs/canvas-primitives.md`: Question card.
- At the base, for its surfaces only: `crates/deep-app/src/{agents,card,question,arming,kinds,views,open,address,record,
  text,plain}.rs`, `crates/deep-replica/src/drive/{mod,locate,see,hubcopy,plant}.rs`, `crates/deep-replica/src/snapshot.rs`,
  `packages/hub/src/agents.ts` (`agents.propose`, `agents.read`, the `agents.sync` ask and its plan),
  `packages/asks/src/index.ts` (a plan's `plan.proposed`); the suites `148`, `1808`, `3234`, `3235` and `1101`.

## How to run

With Node 24.22 and cargo first on `PATH`, on macOS:

```sh
npm ci --ignore-scripts && npm run build --workspaces
node node_modules/vitest/vitest.mjs run --root tests/acceptance/1811 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1811/tsconfig.json
DA1811_SCREENS=<dir> node node_modules/vitest/vitest.mjs run --root tests/acceptance/1811 --testTimeout=600000 shown.test.ts
```

- **Builds.** `deep-drive` with `--features deep-app/test-confirm`, and with `env-plants` too for a plant, each built in a
  grant of `scripts/throttle.mjs build --wait 240` with `CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0` and copied to
  `$TMPDIR/da1811-bin-<uid>-<first 8 hex of SHA-256 of the checkout path>/`, reused while it is newer than every Rust
  source. `deep-hook` is built the same way when `target/debug/deep-hook` is missing (the hub needs it). The CLI must be
  built.
- **Folders and processes.** Every world is `/tmp/dd1811-*`: HOME is `<tmp>/h`, and the stub `claude` is in `<tmp>/bin`.
  Nothing touches the real `~/.deepbuild`, `~/.claude` or `~/Library/LaunchAgents`. Processes are stopped by the PID
  they were started with. No network: the hub gets `DEEP_HUB_TEST_FORGE=http://127.0.0.1:9`.
- **Lanes.** `lane.json` runs the folder alone. `shown.test.ts` needs a person's call to pass (AC4).
- Vitest writes `tests/acceptance/1811/node_modules/.vite/` under `--root`; delete it before committing.

## The fixtures

Each file makes its worlds with `helpers.ts` `makeWorld`: a HOME whose `~/.claude.json` holds your `theme` and your own
server `notes`, a stub `claude` on the login PATH answering `--version` with the newest version
`adapters/claude-code.facts.json` covers (so Claude Code is installed), then `deep hub run` with the OS confirming you
(`DEEP_HUB_TEST_CONFIRM`), and one real `agents.propose` (`via: "app"`, `agents: ["claude-code"]`):

- **`wide`**: a stdio server `wide` with 34 env keys `KEY_01` to `KEY_34`. Its diff of `~/.claude.json` has exactly 40
  changed lines (all added: `    },`, `    "wide": {`, its type, its command, `      "env": {`, the 34 keys, `      }`),
  each distinct once its mark and indent are trimmed. The tests check the count from the hub's own diff.
- **`long`**: a stdio server `long` whose one env value makes its line `        "LONG": "abcdefghij…"` exactly 3,000
  characters (3,001 with the diff's `+`): `~/.claude.json` line 12.

## Surfaces (the implementation must provide these)

The issue names the Agents page and its "Approve the sync" panel, the question card and its yes. It names no method,
id or word beyond "N more lines", "cut", the length, and "read to the end". These tests use the base's surfaces where
they exist and say where they don't.

1. **The window is the replica** (#124): `deep-drive --out <dir>` in the world's HOME, `launch {from: "record_copy",
   size: [1512, 982]}` (the reference window), `open`, `see`, `act` (`click` with `source: "hid"`, `scroll`),
   `wait_for`, `screenshot {target: "window"}`. **One extension:** a replica's Agents page must draw the model the hub
   it copied answers for `agents.read` (read at launch or on each read; the implementer picks). At the base
   `deep_app::record::call` reaches no hub in a replica, so the Agents page there shows no agent and no sync, and AC1,
   AC2 and AC4 fail at that (BASE-FAILURE.txt, which also shows the base panel through a throwaway route: it stops at 8).
2. **The Agents page** is `page/agents`, its page node `page/agents` as at the base. Its review of a waiting sync opens
   with a press on a button on that page whose name holds the server's name (the base's "Review the diff of wide").
3. **What a diff line shows.** A changed line is shown when a string the window draws whole inside it, not cut, equals
   the line once its `+`/`-` mark and indent are trimmed. Drawn strings are the snapshot's `runs` and its text items
   (`items` whose value has `text`, `at`, `box` and `ellipsized`, as `deep_app::text::label` records them, the way the
   base draws diff lines); an item with `ellipsized: true`, or a run ending in `…` or marked `cut`, isn't whole.
4. **The fold row** is a node (name or value) or a drawn string matching `<n> more lines`, `n` with or without a
   thousands comma; it must be the panel's last row (no shown line drawn below it), `n` must be the count of lines not
   shown, and a press on it (by its id, its role and name, or its item) must lead to every line shown, with the wheel
   over `page/agents` until nothing moves. A diff shown whole needs no fold row.
5. **A cut line** is the drawn string that starts like the line. It "says it's cut" when the words on its row or the
   row below it (node names and values, and strings drawn whole) match `\bcut\b`, and "gives its length" when they hold
   `3000`, `3,000`, `3001` or `3,001`. The line's own text doesn't count when it is drawn cut.
6. **The card** is the sync's ask's page, `ask/<ULID>`, the `agents.sync` ask `agents.propose` raises. The yes is its
   allow option, `card-option:apply` (#1462's ids), armed when its value is `armed`. The card shows the file's diff
   lines as in 3. With lines never shown, the yes doesn't read armed, a hardware press on it sends no `ask.answer` (the
   `see` reply's `hub`), and the window then says to read to the end (`read … to the end`, up to 40 characters between).
   Read to its end (its fold row pressed, the wheel over `question-card`), it arms within 1.5 s and one press sends one
   `ask.answer` with `apply`.
7. **Pictures** (AC4) are the replica's window at the reference window (#1101's and #3234's reading of "from the real
   app"): `folded.png` (the review with its fold row), `opened.png` (after the press, more lines shown), `cut-line.png`
   (the long line with its words), and `run.json` naming the `deep-drive` binary's SHA-256.

## Plants

Each is selected by `DEEP_HUB_PLANT=<name>`, read through `deep_app::plain::planted` in `deep-drive`'s `env-plants` build.

| Plant | Criterion | The wrong program | Fails naming |
|---|---|---|---|
| `panel-stops-at-8` | AC1 | the review shows each file's diff to its 8th row with no row saying what it leaves out, as the base | the file, `~/.claude.json` |
| `line-ellipsis-alone` | AC2 | a line too long for its row ends in an ellipsis and nothing says it's cut or its length, as the base | the line, `~/.claude.json line 12` |
| `card-arms-at-once` | AC3 | the card's yes arms on the interval whatever lines were never shown | the file, `~/.claude.json` |

## Criterion to tests

IDs are `criterionId` in `scripts/proof-change.mjs`; each test's name starts with its criterion and ID.

| Criterion | ID | Test | Wrong programs it fails on |
|---|---|---|---|
| AC1 | `#1811.9e157883` | `panel.test.ts`: the `wide` sync's review shows all 40 changed lines, or a last row "32 more lines" (the count not shown) that, pressed, shows them all | the base (the replica's Agents page draws no sync; through a throwaway route, stops at 7 of 40, 8 rows); `panel-stops-at-8`, naming the file |
| AC2 | `#1811.b4461088` | `panel.test.ts`: the `long` sync's 3,000-character line says it's cut and gives its length | the base (as AC1; through the route, an ellipsis alone); `line-ellipsis-alone`, naming the line |
| AC3 | `#1811.ad391259` | `card.test.ts`: lines never shown, the yes isn't armed, a press sends nothing and says to read to the end; read to its end, it arms and takes one yes | the base (no diff on the card; armed, took the yes); `card-arms-at-once`, naming the file |
| AC4 | `#1811.f0057674` | `shown.test.ts`: three pictures, each once its state is on the tree, then `TASTE.json`: INCONCLUSIVE until a recorded call on exactly these files | none: a picture is never judged here |

## Readings, where the issue leaves a choice

1. **"40 changed lines"** are the diff's `+` and `-` lines, not its `---`/`+++`/`@@` header. "32 more lines" is read as
   the count of those not shown; with 8 shown it is 32. A hunk row the panel shows doesn't count as a line shown.
2. **"On the merge base it stops at 8"** is the base's 8 rows (the `@@` row and 7 changed lines). The base replica can't
   draw the panel at all (Surfaces 1), so the base's 8 is recorded through a throwaway route, not by the test itself.
3. **"Where the yes is given"** is the sync's own ask page; the Agents page's Apply opens it at the base.
4. **"With 32 lines never shown"** is the card as it first shows, however many lines that leaves unshown. A card that
   shows all 40 at once in the reference window leaves nothing to hold, so AC3 reads INCONCLUSIVE then, never PASS.

## Scope the criteria don't cover

Nothing here tests: a sync of several files at once beyond the one the fixture writes; a removed (`-`) line; how the
card and the panel look side by side; a fold's words in another locale; the screenshots' attachment to the PR.

## Files

- `helpers.ts`: IDs, plants, the issue's words; builds; the world and its `agents.propose`; the replica; readers of
  what's shown, the fold row and a cut line's words.
- `panel.test.ts` (AC1, AC2), `card.test.ts` (AC3), `shown.test.ts` (AC4).
- `TASTE.json`, `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
