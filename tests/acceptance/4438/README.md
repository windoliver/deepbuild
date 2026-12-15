# Acceptance tests for #4438: a compact-safe Question Card, one focus owner, and a 10 s Undo (⌘Z) that advances to the next ask

Written first and blind (design: Dogfooding; Tests written first) at base commit `e6669b4ff` (Merge pull request #5012),
before any implementation. No implementation, other worktree, branch or PR was read. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- Issue #4438 (`gh issue view 4438 --repo windoliver/deepbuild --comments`): its evidence note, the three findings, Scope,
  four criteria, Proof, and its one comment (`CARD_SIZE = [480, 560]` and `LET_GO` are on main; a Next ask action exists;
  the compact-window claim needs a replica run at 800x600).
- The design section it links (`node scripts/design-section.mjs --issue 4438`: An ask, and your answer getting back,
  especially "After you answer").
- `AGENTS.md`; `docs/adr/0057-an-answered-cards-receipt-keeps-its-page-ten-seconds.md`; `formal/tla-ux/README.md`.
- At the base: `crates/deep-app/src/question.rs` (`CARD_SIZE`), `arming.rs` (`Slot::arms`), `card.rs` (`LET_GO`, `let_go`),
  `words.rs` (the `box` and `box-draft` nodes), `answer.rs` (`ask.undo`), `plain.rs` (`planted`);
  `crates/deep-replica/src/drive/mod.rs` (`launch.size`, `act` kinds `type`, `press`, `scroll`) and `hubcopy.rs` (what the
  replica's hub does with `ask.answer` and `ask.undo`); `packages/hub/src/human-answers.ts` (`undo`).
- The suites `tests/acceptance/4437/` and `4436/` (TLC runner, replica shape), `1461/` (its `Replica` and builds, used by
  import), `1462/` (its fixture record and AC8), `1806/`, `1843/`, `1101/` (receipts, undo, arming), and `327/` (its
  `fixtures/kinds/batched.events.jsonl`, a 4-step batch of authority asks, used by path).

## How to run

On macOS, Node 24, `npm ci --ignore-scripts`, cargo first on `PATH`
(`$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin`), and for `model.test.ts` a Java 11+ runtime as `JAVA` and the
TLA+ tools' jar as `TLA2TOOLS`:

```sh
JAVA=/path/to/java TLA2TOOLS=/path/to/tla2tools.jar CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 10 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/4438 --no-file-parallelism --testTimeout=1800000
node node_modules/typescript/bin/tsc -p tests/acceptance/4438/tsconfig.json
rm -rf tests/acceptance/4438/node_modules/.vite
```

The replica tests build `deep-drive` through `tests/acceptance/1461/helpers.ts`: plain with `deep-app/test-confirm`, and
with `env-plants` too for a planted run, each copied out of `target/debug` under its own name. A plant is chosen by
`DEEP_HUB_PLANT` and read through `plain::planted`. Each replica runs in a temp home and is stopped by its PID. Nothing
reaches the real `~/.deepbuild`, the network or a model. Without `JAVA` or `TLA2TOOLS` the TLC tests fail `BLOCKED: …`,
never pass. `lane.json` runs the folder alone, since its builds write `deep-drive` into the shared `target/debug`.

## The surfaces

- **The replica** (`deep-drive`, headless, on its virtual clock): `launch.size` `[800, 600]` for the compact window; the
  snapshot's `question-card` value (`presented`, `armed`, `answered`), `focus`, node bounds (device pixels) and the
  window's size and scale; `see`'s `hub` list of what the app sent its hub; `act` `click`, `type`, `press` and `scroll`.
- **TLC** on the shipped model, for AC1.

### Pinned here: the implementation must provide these

1. **The model's files** (AC1), all in `formal/tla-ux/`:
   - `AnswerAndUndoFlow.tla`, defining `Init`, `Next`, `CardAlwaysArmsOnCompactWindow ==`, `NoFocusTugOfWar ==` and
     `UndoWiredAndFlowAdvances ==`, each at the start of a line.
   - `AnswerAndUndoFlow.cfg`, the design, whose `INVARIANT`/`INVARIANTS` section names all three; TLC on it prints
     `Model checking completed. No error has been found.`, exits 0, and prints no `is violated`, `Error:` or `TLC threw`.
   - One wrong-program `.cfg` each, naming its invariant, on which TLC prints `Invariant <name> is violated`:

     | Config | Wrong program | Violated |
     | --- | --- | --- |
     | `AnswerAndUndoFlow.fixed-card-height.cfg` | the card keeps a fixed 560 pt least height, so on a window 600 pt tall its slot never holds it | `CardAlwaysArmsOnCompactWindow` |
     | `AnswerAndUndoFlow.card-reclaims-focus.cfg` | the open card takes the keyboard back on the next frame after it moved to the box | `NoFocusTugOfWar` |
     | `AnswerAndUndoFlow.receipt-stalls.cfg` | answering ask i of N leaves the page on the answered card's receipt | `UndoWiredAndFlowAdvances` |
     | `AnswerAndUndoFlow.undo-card-only.cfg` | Undo takes back only the card's receipt and sends the hub nothing | `UndoWiredAndFlowAdvances` |

   TLC runs as `"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -config <cfg> -metadir <tmp> -workers 1 -cleanup AnswerAndUndoFlow.tla`
   from that folder, five minutes at most a run. A row for the model in `formal/tla-ux/README.md` is the implementer's; no
   test reads it.
2. **The compact card** (AC2), on `tests/acceptance/327/fixtures/kinds/batched.events.jsonl` launched at `[800, 600]`,
   with `ask/01MD327E000000000000000013` (the batch's first ask) open:
   - 600 ms after it shows, `question-card` reads `armed`.
   - A node `card-header` (the sticky header) and at least two `card-option:<id>` nodes lie wholly inside the window.
   - A node `card-body` is the scrolling evidence region: `act` `scroll` with `dy: 300` on it moves at least one node
     inside it up, while `card-header` and every `card-option:*` keep their y and stay wholly inside the window.
   - Within 1 s after that scroll the card reads `armed`, and a click on `card-option:decline` sends the hub an
     `ask.answer` with no error and draws no "Hold still".
3. **The box once reached keeps the keyboard** (AC3), on #1462's fixture with the choice card
   (`ask/01KB1462AK0000000000000002`) open and armed, holding the keyboard (`focus` is `question-card` or `card-…`): after a
   click on `box-draft`, then typing `ship it`, and ` today`, the snapshot's `focus` starts with `box` at every sample
   (every 100 ms for 1.2 s, then every 50 ms for 1.5 s), `box-draft` holds `ship it today`, the card is still `presented`
   or `armed`, and the hub got no `ask.answer`.
4. **Ask 1 of 3** (AC4), on #1462's fixture (three open asks): ask 1 and ask 2 are the first two ask rows in the list's
   order. Ask 1's page is opened, its card armed, its first `card-option:*` clicked. Then:
   - the hub got an `ask.answer` naming ask 1, with no error;
   - 1 s after the click the window's address is ask 2's page;
   - at 1 s and at 9 s a button whose name holds `Undo` is drawn, its parent's words hold `⌘Z`, and its bottom is at or
     above the top of the node `box`;
   - ⌘Z (`cmd-z`) at 9 s sends the hub an `ask.undo` naming ask 1, with no error, and nothing naming ask 2;
   - ask 1's page then shows its card `presented` or `armed`: the record the window reads holds it open again. The
     replica's hub copy (`crates/deep-replica/src/drive/hubcopy.rs`) answers `ask.undo` with `{}` and records nothing at
     the base, so it must record the reopen as the hub does.

### Plants: `plain::planted` names the implementer adds (read only in an `env-plants` build)

| `DEEP_HUB_PLANT` | The wrong program it builds | Test that must fail on it |
|---|---|---|
| `card-min-height-560` | the card's least size keeps the fixed 560 pt height (the base's `CARD_SIZE`) | AC2's twin: the card isn't armed on the 800x600 window |
| `card-reclaims-focus` | the open card takes the keyboard back each frame after it moved to the box (the base's `LET_GO` idea, unset by a click) | AC3's twin: a sample finds the keyboard off the box |
| `undo-card-only` | ⌘Z and Undo take back only the card's receipt and send the hub no `ask.undo` | AC4's twin: no `ask.undo` naming ask 1, or ask 1 still answered |

Each twin first needs its criterion's clean run to pass, so a plant the build doesn't read never passes its twin.

## Criterion to tests

| Criterion | ID | File | Tests |
|---|---|---|---|
| AC1 `AnswerAndUndoFlow.tla` passes with 0 violations | `#4438.cd256183` | `model.test.ts` | `AC1 TLC checks formal/tla-ux/AnswerAndUndoFlow.tla with AnswerAndUndoFlow.cfg and finds no violation of any of the three invariants`; twin: `AC1 wrong programs: TLC finds each planted .cfg violating the invariant it names` |
| AC2 800x600, 4-step batch authority ask, scrolls, arms after 500 ms, planted 560 pt fails | `#4438.d27b66d3` | `compact.test.ts` | `AC2 on an 800x600 window the 4-step batch card arms after 500 ms, its body scrolls under a sticky header and option footer, and a press is taken with no "Hold still"`; twin: `AC2 wrong program: a card kept at a fixed 560 pt minimum height (card-min-height-560) never arms on the 800x600 window` |
| AC3 typing words while a card is open keeps focus in the box | `#4438.d6f46468` | `focus.test.ts` | `AC3 with the choice card open and armed, the box once reached keeps the keyboard through 2.7 s of frames and holds every word typed`; twin: `AC3 wrong program: a card that takes the keyboard back on the next frame (card-reclaims-focus) …` |
| AC4 ask 1 of 3, hub confirm, 10 s Undo (⌘Z) rolls back at the hub, advances to ask 2 | `#4438.09c3ef44` | `undo.test.ts` | `AC4 ask 1 of 3 answered: the hub takes it, the window is on ask 2 within 1 s, Undo (⌘Z) is live above the box at 1 s and 9 s, and ⌘Z at 9 s reopens ask 1 at the hub`; twin: `AC4 wrong program: an Undo that takes back only the card's receipt (undo-card-only) …` |

IDs are `scripts/proof-change.mjs`'s criterionId of each criterion's text as the issue reads now.

## Conflicts with the base's settled rules, and the reading chosen

1. **"Advances immediately to ask 2" against ADR 0057** ("Keep receipt, then move", the owner's ruling of 2026-12-02):
   at the base an answered card's receipt keeps its page 10 s, then the next ask opens, and #1806's suite needs the
   receipt in the tree 5 s after the answer. The issue's Scope resolves it by moving the receipt off the page into a strip
   above the box while the stage advances at once. Reading chosen: the issue's. The page is on ask 2 within 1 s, and the
   10 s Undo lives in a strip above the box, which still keeps a receipt in the tree for #1806. ADR 0057 then needs a
   superseding ADR, which is the owner's call; if the owner keeps 0057, AC4's "within 1 s" is what a redraft revisits.
2. **"Genuinely rolls back at the hub" against the hub's undo rule (#1101, #1806)**: the real hub's `ask.undo`
   (`packages/hub/src/human-answers.ts`) reopens only a defaulted ask or a held yes, and refuses a plain answer ("didn't
   take its default … nothing to undo"); ADR 0057 says Undo on a plain answer "only takes the card's receipt back". Ask
   1 of #1462's fixture is a plain taste or choice answer. Reading chosen: the issue's, through the surface its Proof
   names (a replica end-to-end test): ⌘Z sends `ask.undo` for ask 1, the hub takes it, and the record reopens it. The
   replica's hub copy must record that. Whether the real hub widens its rule to any answer while its Undo is live is the
   owner's call; these tests don't start a real hub.
3. **"Typing words while a card is open moves focus to the box" against #1462's AC8** ("letters pressed and typed on the
   armed taste card … touch the box not at all"), and #4436's rule that words on an ask's page answer that ask through the
   box: the issue's finding 2 describes a printable key on the card calling `let_go()` and jumping into the box, which AC8
   forbids. Reading chosen: AC8 stands. The box is reached by a click on it; the test then types and reads that the card
   never takes the keyboard back on later frames. A redraft that reads "a key typed on the card moves to the box" would
   need #1462's AC8 changed first.
4. **"Arms after 500 ms"**: read as `armed` 600 ms after the card shows (500 ms and a frame margin), as #4416 and #1843
   time it. Nothing here checks that it isn't armed earlier.
5. **"Never locking into permanent Hold still"**: read as no "Hold still" drawn after a click on an armed option, the card
   armed again within 1 s of a scroll in its body, and the press reaching the hub.
6. **Which ask is "ask 1 of 3"**: the first ask row in the list's order at launch, and ask 2 the second; the issue names
   no ask.

## Files

- `helpers.ts`: criterion IDs, plant names, fixtures, the replica launch, snapshot readers.
- `model.test.ts` (AC1), `compact.test.ts` (AC2), `focus.test.ts` (AC3), `undo.test.ts` (AC4).
- `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
