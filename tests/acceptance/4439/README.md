# Acceptance tests for #4439: three distinct empties, plain error words, no raw IDs or debug strings, and a quiet view

Written first and blind (design: Dogfooding; Tests written first) at base commit `d80cb4477` (Merge pull request #5053),
before any implementation. No implementation, other worktree, branch or PR was read. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- Issue #4439 (`gh issue view 4439 --repo windoliver/deepbuild --comments`): its evidence note, the three findings, Scope,
  three criteria, Proof, and its one comment (`empties.rs` already has the hub-down empty; one `{error:?}` found in the card).
- The design sections it links (`node scripts/design-section.mjs --issue 4439`: The project page, States people see).
- Issue #1464 (its scope and criteria, for what "the quiet check" is) and the design's "The quiet check" line.
- `AGENTS.md`; `formal/tla-ux/README.md`.
- At the base: `crates/deep-app/src/empties.rs` (`Empty`, `words`, `entry`, `value`), `plain.rs` (`planted`), `hub.rs`
  (`HubError`, `why`, which formats an `Io` error with `{other:?}`), `card/refusal.rs` (the `answer-error-debug-form`
  plant), `rows.rs` (`empty_line`, `empty_now`), `views.rs` (where the list and the page draw their empty lines),
  `words.rs` (`hub_say`), `actions.rs` (`hub_write`), `copy/en.json` (`empties.*`);
  `crates/deep-replica/src/drive/mod.rs` (`launch.from`, `setup`, `hub`, `theme`, `size`; the `hub` call) and
  `hubcopy.rs` (`answers_as`, `take`: what the replica's hub does with a write).
- The suites `tests/acceptance/4438/`, `4437/`, `4436/` (TLC runner, replica shape, `typeInBox`, `box-send`), `1461/`
  (its `Replica`, builds and judges, used by import; its AC3 and AC20, the empties) and `1462/` (its fixture record).

## How to run

On macOS, Node 24, `npm ci --ignore-scripts`, cargo first on `PATH`
(`$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin`), and for `model.test.ts` a Java 11+ runtime as `JAVA` and the
TLA+ tools' jar as `TLA2TOOLS`:

```sh
JAVA=/path/to/java TLA2TOOLS=/path/to/tla2tools.jar CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 10 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/4439 --no-file-parallelism --testTimeout=1800000
node node_modules/typescript/bin/tsc -p tests/acceptance/4439/tsconfig.json
rm -rf tests/acceptance/4439/node_modules/.vite
```

The replica and the quiet check use `deep-drive` built through `tests/acceptance/1461/helpers.ts` (`replicaBin`): plain
with `deep-app/test-confirm`, and with `env-plants` too for a planted run, each copied out of `target/debug` under its own
name. A plant is chosen by `DEEP_HUB_PLANT` and read through `plain::planted`. Each replica runs in a temp home and is
stopped by its PID. Nothing reaches the real `~/.deepbuild`, the network or a model. Without `JAVA` or `TLA2TOOLS` the TLC
tests fail `BLOCKED: …`, never pass. `lane.json` runs the folder alone, since its builds write `deep-drive` into the shared
`target/debug`.

## The surfaces

- **The replica** (`deep-drive`, headless, on its virtual clock), on `tests/acceptance/1462/fixtures/record.events.jsonl`
  (four titled sessions, three open asks) or on no record (`launch.from: "empty"`). What a person reads is every node's
  accessible name, every string value, and every drawn run (`snapshot.runs`). What the app sent its hub is `see`'s `hub`
  list, each call with its `error` when the hub failed it.
- **TLC** on the shipped model, for AC1.
- **#1464's quiet check**, for AC3.

### The states AC2 scans

| State | How it is reached |
| --- | --- |
| first-launch | `launch {from: "empty", setup: "unfinished"}`, 500 ms |
| empty | `launch {from: "empty"}`, 1 s |
| ask | the fixture, `ask/01KB1462AK0000000000000001` (the taste ask) open, 1 s |
| session | the fixture, `session/1462e55a-7c1d-4f3e-9b2a-000000000001` (Cart totals) open, 1 s |
| project | the fixture, `project/shop` open, 1 s |
| hub-down | the fixture, the `hub` call `stopped`, 3 s, then each of `project/shop`, the session and the ask opened |
| hub-error | the fixture, the `hub` call `failing` (Pinned 3); the taste card's `card-option:blue` clicked; on `project/shop` the box sends `tidy the cart page`; on the session's page it sends `keep the old header` |

In every state no drawn string matches a raw ULID (`01[0-9A-HJKMNP-TV-Z]{24}`), a raw SHA-256 (64 hex digits as a word)
or a Rust `Debug` error token (`Io(`, `Os {`, `Err(`).

### Pinned here: the implementation must provide these

1. **The model's files** (AC1), all in `formal/tla-ux/`:
   - `ViewClarityAndQuietness.tla`, defining `Init`, `Next`, `ThreeEmptiesDistinct ==`, `NoRawDebugOrIds ==` and
     `MaxFourTopLevelOps ==`, each at the start of a line.
   - `ViewClarityAndQuietness.cfg`, the design, whose `INVARIANT`/`INVARIANTS` section names all three; TLC on it prints
     `Model checking completed. No error has been found.`, exits 0, and prints no `is violated`, `Error:` or `TLC threw`.
   - One wrong-program `.cfg` each, naming its invariant, on which TLC prints `Invariant <name> is violated`:

     | Config | Wrong program | Violated |
     | --- | --- | --- |
     | `ViewClarityAndQuietness.calm-while-hub-down.cfg` | with the hub down the stage draws the calm "Nothing needs you" | `ThreeEmptiesDistinct` |
     | `ViewClarityAndQuietness.debug-error-shown.cfg` | a failed hub write shows the error's debug form, such as `Io(Os { code: 32 … })` | `NoRawDebugOrIds` |
     | `ViewClarityAndQuietness.untitled-shows-id.cfg` | an untitled session's or ask's row shows its raw ID | `NoRawDebugOrIds` |
     | `ViewClarityAndQuietness.details-on-top.cfg` | a secondary detail (Terminal, Changes, Checks, About, Numbers, Agents, Wiki, Decided) is a top-level operation, not one click or ⌘K away | `MaxFourTopLevelOps` |

   TLC runs as `"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -config <cfg> -metadir <tmp> -workers 1 -cleanup ViewClarityAndQuietness.tla`
   from that folder, five minutes at most a run. A section for the model in `formal/tla-ux/README.md` is the
   implementer's; no test reads it.
2. **The three empties** (AC2), on the page's empty line, the node `empty` (as at the base): launched on no record and
   read 1 s later (nothing needs you), launched with `launch.hub: "slow"` and read 200 ms later (reading), and launched,
   the hub `stopped` 1 s later and read 3 s after that (the hub not answering). The three differ pairwise in the node's
   accessible name, in the words drawn inside it, and in its value (its mark's status-map entry); only the first is
   valued `idle`.
3. **A failing hub: the replica's `hub` call takes `{"state": "failing"}`** (AC2). From then on reads answer, and every
   write the app sends (`ask.answer`, `box.say`, `session.note`, and any other) fails with `HubError::Io` of OS error 32,
   a broken pipe (`std::io::Error::from_raw_os_error(32)`), recorded with an `error` in `see`'s `hub` list. After each
   failed write the window draws at least one string it didn't draw before (other than the words typed), and no drawn
   string holds a ULID, a SHA-256 or a Debug error token. At the base the call is refused, so AC2 fails there.
4. **#1464's quiet check: `node scripts/quiet-check.mjs --drive <deep-drive> --theme <light|dark> --window <WxH>`**
   (AC3). It runs its fixtures (#1464's empty, busy and hub-stopped, and source unreadable) on the `deep-drive` binary it
   is given, which inherits `DEEP_HUB_PLANT` from the check's environment, at the one window and theme named. It exits 0
   when every page passes and non-zero otherwise, and each finding names the page, the window as `WxH`, the rule and the
   fix. The test runs it for `light` and `dark` at `800x600` and `1512x982`, ten minutes at most a run.
5. **With the hub down, the stage says so** (AC2): on `project/shop`, the session's page and the ask's page, the page
   node (the one whose id is its address) holds `The hub isn't answering` in its words; no node `empty` or `list-empty`
   anywhere is valued `idle`; no drawn string holds `Nothing needs you`; and no count reads 0 (#1461's `zeroCounts`).

### Plants: `plain::planted` names the implementer adds (read only in an `env-plants` build)

| `DEEP_HUB_PLANT` | The wrong program it builds | Tests that must fail on it |
|---|---|---|
| `hub-error-debug-form` | the one plain-words formatter every hub error goes through returns the error's debug form (`format!("{error:?}")`), so a failed write draws `Io(Os { code: 32, kind: BrokenPipe, … })` wherever it says it failed, as the base's `hub::why` does for the box | AC2's first twin: a Debug error token naming `Io(Os { code: 32` |
| `stage-calm-while-hub-down` | with the hub not answering, the page's empty line and every page stage read as read and empty: `Nothing needs you`, valued `idle`, with no mark, and no line saying the hub isn't answering | AC2's second twin (hub-down reads calm; the hub-not-answering empty alike with nothing needs you) and AC3's twin (the quiet check fails at each theme and window, naming the window) |

Each twin first needs its criterion's clean run to pass, so a plant the build doesn't read never passes its twin.

## Criterion to tests

| Criterion | ID | File | Tests |
|---|---|---|---|
| AC1 `ViewClarityAndQuietness.tla` passes with 0 violations | `#4439.ebde399c` | `model.test.ts` | `AC1 TLC checks formal/tla-ux/ViewClarityAndQuietness.tla with ViewClarityAndQuietness.cfg and finds no violation of any of the three invariants`; twin: `AC1 wrong programs: TLC finds each planted .cfg violating the invariant it names` |
| AC2 `deep-replica` scan: 0 raw ULIDs, SHA-256s, Debug tokens; 3 distinct empties; plants fail | `#4439.68ba3df8` | `scan.test.ts` | `AC2 across first-launch, empty, hub-down, ask, session, project and hub-error states …`; `AC2 nothing needs you, reading and the hub not answering differ …`; twins: `AC2 wrong program: a view that draws a failed write's debug form (hub-error-debug-form) …`, `AC2 wrong program: a stage that draws the calm empty while the hub is down (stage-calm-while-hub-down) …` |
| AC3 `#1464` quiet check passes in light and dark at `800x600` and `1512x982` | `#4439.d834b90c` | `quiet.test.ts` | `AC3 the quiet check exits 0 in light and dark at both 800x600 and 1512x982`; twin: `AC3 wrong program: a stage that reads calm with the hub down (stage-calm-while-hub-down) fails the quiet check …` |

IDs are `scripts/proof-change.mjs`'s criterionId of each criterion's text as the issue reads now.

## Conflicts with the base's settled rules, and the reading chosen

1. **#1464's quiet check doesn't exist at the base** (#1464 is open; no script, lane or replica call implements it).
   AC3 names it as if it did. Reading chosen: AC3 is proven only by that check, run through the entry Pinned 4 names;
   until #1464 lands (in this issue's PR or before it), AC3 fails, never passes. If #1464 lands with another entry or
   other arguments, AC3's surface is what a blind redraft revisits; its expected values (both themes, both windows, exit
   0) stay.
2. **"Distinct visual/accessible labels for all 3 empty states" against #1461's AC20**, which reaches "nothing" with a
   project that has no session on a real hub's record. Reading chosen: the same judge (words and mark pairwise distinct,
   only the first calm) on the page's `empty` node, reached on no record, so no real hub is needed; the accessible name
   and the drawn words are compared separately, as the criterion names both.
3. **"Rendering calm empty while hub is down" on the stage, not only the list.** At the base the list and a project page
   say the hub isn't answering (#1461 AC3, #2026); the issue's finding names "the right-hand stage". Reading chosen: every
   stage a person can be on (project, session, ask) says `The hub isn't answering` in its own page node while the hub is
   down. A session's or ask's page that shows only the list's line fails.
4. **"Hub-error state"**: the replica's `refusing` state at the base fails writes with a hub refusal (`HubError::Refused`,
   with a message), which never reaches the debug path. The issue's example is an `Io` error (`code: 32`, a broken pipe).
   Reading chosen: a new replica hub state, `failing` (Pinned 3), whose writes fail with that `Io` error.
5. **"Raw ULIDs" and session IDs**: the fixture's session IDs are UUIDs and its ask handles, event and task IDs ULIDs;
   the criterion's regex names ULIDs only, so a UUID drawn is not judged here (#1464's ID rule covers it). A node's `id`
   isn't a label and isn't scanned; its accessible name, string value and drawn runs are.
6. **The existing plants** `answer-error-debug-form` (#1806, the card only), `hub-down-nothing-needs-you` (#2026, the
   list only) and `empties-alike` (#1461) stay as they are. The two plants here are new names, since each covers every
   surface the issue's finding names; an implementer may build them on the same code.
7. **"Friendly error copy … what happened + what happens next"**: the words are the implementer's (from the copy table).
   The tests read only that a failed write is said (a new drawn string) and holds no raw ID or debug token.

## Files

- `helpers.ts`: criterion IDs, plant names, fixture addresses, the scan's patterns and judges, the replica launch.
- `model.test.ts` (AC1), `scan.test.ts` (AC2), `quiet.test.ts` (AC3).
- `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
