# Blind redraft of #4438's AC2: the compact card on a batch whose evidence overflows an 800x600 page

Criterion `#4438.d27b66d3` (`scripts/proof-change.mjs`'s criterionId of the issue's text as it reads now): "On an
`800x600` window with a 4-step batch authority ask, the card's evidence body scrolls cleanly while header and option
buttons stay visible, and the card arms after 500 ms without ever locking into permanent `"Hold still"`; a planted fixed
`560 pt` minimum height fails the `800x600` replica test".

Written blind at commit `69410ed1e` (main at `e6669b4ff` plus the first blind draft in `tests/acceptance/4438/`). No
implementation, other worktree, branch or PR was read. This folder replaces the first draft's `compact.test.ts` for AC2;
it doesn't edit `tests/acceptance/4438/`. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## Why a redraft

The first draft ran AC2 on `tests/acceptance/327/fixtures/kinds/batched.events.jsonl`. That 4-step batch card fits an
800x600 window whole with room to spare: its evidence rows and four step switches end well above the option buttons,
and the options well above the box. A right program has nothing to scroll there, so the draft's "a scroll of 300 pt on
card-body moved nothing inside it" fails it. The dispute is the fixture, not the surfaces.

## What was read

- Issue #4438 and its comment (`gh issue view 4438 --repo windoliver/deepbuild --comments`); the design section it links
  (`node scripts/design-section.mjs --issue 4438`); `AGENTS.md`; `docs/adr/0033-moved-for-size-app-hook-packages.md`
  (the card keeps to the lane and scrolls inside itself, #1808).
- The first draft: `tests/acceptance/4438/README.md`, `compact.test.ts`, `helpers.ts`, `lane.json`, `BASE-FAILURE.txt`.
- At the base: `crates/deep-app/src/kinds.rs` (a batched authority card shows every member's plan steps and the
  subject's fields), `question.rs` (`CARD_SIZE`, `rows`, `held`, `end_shown`: a card whose rows run past what shows
  doesn't arm until their end was shown, #1808), `card.rs` (`page_card`, `row`: text rows wrap, #1550),
  `views.rs` (`control`: a switch's label too long for its row wraps and the control grows),
  `crates/deep-replica/src/drive/mod.rs` (`act` `scroll`), `packages/contracts/schemas/plan.proposed@1.json` (a step's
  `does` holds up to 8192 characters).

## The fixture, and why it overflows

`fixtures/long-batch.events.jsonl` is the 327 batch line for line: the same four authority asks, the same `ask.batched`
of four members with one plan step each, the same IDs, hashes, options and defaults. Only each step's `does` is longer,
naming what the step carries the way a real plan line does:

| Step | `does` | Characters |
|---|---|---|
| push | `git push origin feat/cart`, with the 36 files its commits change | 889 |
| merge | `gh pr merge 42 --squash`, with the 48 files it lands | 1201 |
| delete | `git push origin --delete old/spike`, with the 30 commits it removes | 1397 |
| send | `mail team@shop.example` the release notes, in full (24 items) | 2191 |

That is about 5,700 characters of step text. Step labels wrap (`views.rs` `control`). In the 720 pt lane an 800x600
window gives the card, they need some 50 lines at body size, over 900 pt, while the card's page on that window is 476 pt
from its top to the box. The four steps alone overflow any page that window can draw, so the body has to scroll, and
scrolling it to its end takes several 300 pt scrolls.

A probe at the base, in the run `BASE-FAILURE.txt` records, read this:
- The 327 batch card ends 76 pt above the box.
- This fixture's card fills its page exactly. Its rows are squeezed to fit, with step heights 29 to 62 pt and their
  wrapped lines overlapping. So the evidence's own height is well past the page, and the base hides that by shrinking
  the rows instead of scrolling them.

## The test

`compact.test.ts`, on the replica (`deep-drive`) launched at `launch.size [800, 600]` on the fixture, with the batch's
first ask (`ask/01MD327E000000000000000013`) open:

- `AC2 on an 800x600 window the 4-step batch card with evidence longer than the page scrolls its body to the end under a
  sticky header and option footer, arms 600 ms after, and a press is taken with no "Hold still"`:
  - `card-header` and at least two `card-option:<id>` nodes lie wholly inside the window before the body scrolls;
  - `act` `scroll` with `dy: 300` on `card-body` moves at least one node inside it up; it scrolls again until a scroll
    moves nothing (its end), within 12 scrolls;
  - after that, `card-header` and every `card-option:*` keep the y they had and stay wholly inside the window;
  - 600 ms after the last scroll, `question-card` reads `armed`;
  - a click on `card-option:decline` sends the hub an `ask.answer` with no error and draws no "Hold still".
- Twin `AC2 wrong program: a card kept at a fixed 560 pt minimum height (card-min-height-560) never arms on the 800x600
  window`: after the clean run passes, the same run in the `env-plants` build with `DEEP_HUB_PLANT=card-min-height-560`
  must fail by not arming.

### The reading this redraft changes, and why

The first draft read `armed` 600 ms after the card showed, before any scroll. With evidence that overflows, the base's
#1808 rule holds the card until its end was shown (`question.rs` `held`, `READ_TO_THE_END`), and a right program that
keeps #1808 can't be armed before the body is scrolled. So "arms after 500 ms" is read here as `armed` 600 ms (500 ms
and a frame margin) after the scroll that reached the body's end. That one reading is also the first draft's "armed
within 1 s of the scroll". A program that drops #1808 and arms at once passes it too. Nothing else changes: the surfaces,
the decline press, "Hold still" and the plant are the first draft's.

## What the implementer must add

Nothing beyond the first draft's Pinned item 2 and its plant: the nodes `card-header` (sticky), `card-body` (the node
that scrolls, its evidence nodes its descendants, its centre inside the window so `act` `scroll` can aim at it),
`card-option:<id>` with `card-option:decline`, the `question-card` value, and `plain::planted("card-min-height-560")` in
an `env-plants` build. The base's `CARD_SIZE` of `[480, 560]` alone doesn't stop arming: at the base this card reads
`armed` on the 800x600 window (`BASE-FAILURE.txt`). So the plant has to give the card itself a least height of 560 pt,
which a 476 pt page can't hold.

## How it runs

On macOS, Node 24, `npm ci --ignore-scripts`, cargo first on `PATH`
(`$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin`):

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 10 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/4438-redraft-ac2 --no-file-parallelism --testTimeout=1800000
node node_modules/typescript/bin/tsc -p tests/acceptance/4438-redraft-ac2/tsconfig.json
rm -rf tests/acceptance/4438-redraft-ac2/node_modules/.vite
```

The replica is built through `tests/acceptance/4438/helpers.ts` and `tests/acceptance/1461/helpers.ts`: plain with
`deep-app/test-confirm`, and with `env-plants` too for the twin, each copied out of `target/debug` under its own name.
Each replica runs in a temp home and is stopped by its PID; nothing reaches the real `~/.deepbuild`, the network or a
model. `lane.json` runs the folder alone, since its builds write `deep-drive` into the shared `target/debug`.

## Files

- `compact.test.ts` (AC2 and its twin), `fixtures/long-batch.events.jsonl`, `lane.json`, `tsconfig.json`,
  `BASE-FAILURE.txt`.
