# Acceptance tests for #557: game actions mapped onto the game input task's controls

These were written first and blind, from issue #557 (its Scope, its 2 criteria and its Proof line), the two design
sections it links and base commit 98464c189. No implementation, other worktree, branch, PR or session was read. The
implementer doesn't edit these files (AGENTS.md, Proof).

## What was read

- `gh issue view 557`; `node scripts/design-section.mjs --issue 557` (Play interface `game.play@1`; Control: actions,
  key repeat and gamepads).
- At the base, only the surfaces called: `crates/deep-logic/src/{play.rs (gesture, play), grid_bot.rs, track.rs,
  point.rs, planted.rs, probe.rs}`, `crates/deep-logic/tests/play_184.rs` (the harness pattern),
  `crates/deep-canvas-input/src/actions.rs` (`Live::key`, how a key press is recorded), `crates/deep-show/src/points.rs`
  (a point entry's `mods` form), `packages/checks/playtest/{run.ts, legal.ts}` (where the band and rules.legal judge).

## Run them

```sh
RUSTC_WRAPPER=sccache CARGO_INCREMENTAL=0 sh scripts/lease \
  cargo test -p deep-logic --test acceptance_557_keyboard_crawler --test acceptance_557_ground_orders
cargo build --locked -p deep-replica --bin deep-drive --features env-plants   # the vitest files' helper does this too
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  sh scripts/lease npx vitest run --root tests/acceptance/557 --testTimeout=600000 --no-file-parallelism
npx tsc -p tests/acceptance/557/tsconfig.json
```

The `.rs` files are fast Rust tests on `deep_logic::play::play` (`deep-canvas-input` is a dev-dependency to record a
person's D press). The vitest files play the same pieces (`programs.ts`, assembled by #533's assembler, offsets read
from `deep-logic check`) on one env-plants replica under each plant through #1048's `Pool`, `openHub` and `runCheck`,
and judge the messages: `ac01-band` (3 runs, 120 steps) and `ac02-legal` (1 run, 10 steps, 1 sample). macOS only.

## The surface (this job's inventions; the implementer builds exactly these)

- **Plants** are two new `deep_logic::play::Plants` fields: **`writes_first_action: bool`**, a first-party bot whose
  entry on an actions control is that control's first action (index 0, repeat 0) for every row; and
  **`orders_on_primary: bool`**, a mapping that writes every order's point entries with `button: "primary"`. As
  replica plants, these are `DEEP_DRIVE_PLANT=bot-writes-first-action` and `orders-on-primary`.
- **An action declares button and mods** in the play interface as
  `actions.<name>: {control, args, button?: "primary" | "secondary" | "middle", mods?: ["shift" | "alt" | "ctrl" |
  "command"]}`. A bot's point entries carry that button and `mods` as the point entry's object
  `{shift, ctrl, alt, meta}`, where `command` is `meta`. With no `button`, the control's first button is used, as at
  the base.
- **Ground args**: an action with `args: "ground"` on a point control is listed as a row `(action, x, z)`, with x and
  z the ground point in millimetres (i32). The bot writes a press and then a release at `ground: [x/1000, 0, z/1000]`,
  stamped at the next step.
- **Keyboard crawler**: the four moves are actions `north, south, east, west` (indices 0 to 3) on one actions control
  `keys`, each with `args: "cell"` and its `action` name. A row is `(action, x, y)` of the cell the move enters. The
  descender follows its path by those rows, and `descend` is on the `stairs` control.
- **Byte for byte**: the bot's recorded entry and the person's entry (the D press from `deep_canvas_input::actions::Live::key`;
  for the ground, a `you`-written press and release with `mods.shift`) are parsed by `deep_logic::track::Entry::parse`,
  and their read-region bytes (`Given::bytes`) must be equal.
- **The vitest pieces** (`programs.ts`): `crawler` writes `grid, cell, won, turn, legal, nlegal, accepted, refused`
  and lists an exit row `(4, 0, 0)` as `descend`; `rts` writes `pos, legal, nlegal, turn, accepted, refused, selected,
  moved`, and lists `[0, 5000, 3000]` until a shift-secondary press on the ground moves it. A primary press selects.
  Their documents are #1048's `DOC.crawler` and `DOC.map`, which its hub already grants.

## Criteria to tests

| Tag | File | Tests |
|---|---|---|
| #557.9d26d95a | `ac01-band.test.ts` | Under `bot-writes-first-action`, every keys entry is `{action: 0, repeat: 0}`, the hero only moves north, and playtest.band (`bot 0`) names descender, exit, `share 0` and `[0.9, 1]` |
| #557.b69e2cb6 | `ac02-legal.test.ts` | Under `orders-on-primary`, every ground entry is primary, and rules.legal fails `rules.listed_refused` naming `row [0, 5000, 3000]` |
| #557.9d26d95a | `keyboard_crawler.rs` | The descender's entry at a listed move-east row is `{action: 2, repeat: 0}`, the same 16 bytes as a D press, and it wins. On `writes_first_action`, every keys entry is action 0, the hero only ever moves north, and 0 of 4 runs reach the exit (a share of 0) |
| #557.b69e2cb6 | `ground_orders.rs` | The legal bot's shift-secondary move order writes the same 248 B records as a person's press and release, and the unit moves. On `orders_on_primary`, the entries are primary, the piece selects, never moves, and refuses the listed row |

## Deviations (disclosed)

- The criteria name no goal or run count: the vitest band is on a goal `exit` (`won >= 1`) over 3 runs, with a goal
  `placed` (`cell >= 0`) so the playtest asks for the hero's cell, and rules.legal names a playtest `REQ-557-legal` of
  the seeded legal bot. rules.legal draws no unlisted `ground` entry (`legal.ts`), so `ac02-legal` rests on the listed
  row alone.
- Two redrafts after the first run, each on a dispute checked against the base: a point entry's stride in the read
  region is 8 + 248 B (`world_impl.rs`), and the playtest asks only for the paths its goals read (`run.ts`).
