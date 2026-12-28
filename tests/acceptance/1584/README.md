# Acceptance tests for #1584: an ask whose asker is gone stops looking live, and ends as unanswerable

Written first and blind, at base commit `e678f7a3c` (origin/main, "Merge pull request #4193"), from issue #1584 (its body as
of December 1, 2026: the problem, Scope, the five acceptance criteria and Proof), the design and the base, before any
implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job (design: Dogfooding).

## What was read

- Issue #1584; #1291 (open: a child's asks recorded under the child, its answer to the lead once the child stopped) only
  for what AC3 cites; #992, #1023, #1461, #1806 and #1464 only for the words the issue cites.
- `docs/technical-design.md`: An ask, and your answer getting back (Every ask ends; One table for an ask's life, with
  "Unanswerable is recorded only when the ask's thread has ended and no task carries it"; Where they reach you, the child
  rules), States people see, Lifecycles, Wrong programs, Dogfooding. `AGENTS.md`.
- At the base: `packages/contracts/schemas/ask.machine@1.json`; `packages/asks/src/index.ts` (`raise`, `inbox`) and
  `packages/asks/sources.json` (the `permission.request` row); `packages/hub/src/{plant,server,core,session-state,
  answer-delivery,holds,rows,list,inbox,human-answers}.ts` (how a permission prompt raises its ask, `goneSessions` and
  `session.gone`, the rows and the one count, `inbox.read`); `crates/deep-replica/src/{lib,replica}.rs` (`present`,
  `card_seen`, `append`, `press`, `confirm`), `crates/deep-app/src/{question,card,arming,states,plain}.rs`,
  `crates/deep-app/Cargo.toml` and `crates/deep-replica/Cargo.toml` (`env-plants`, the `[[test]]` entries); the suites
  `992`, `667`, `1461`, `1023`, `1827`, `1454` (its real-app driver), `2026-redraft-ac3` and `55`, for conventions.

## How to run

```sh
export PATH=~/.nvm/versions/node/v24.22.0/bin:$PATH        # Node 24.22
npm ci && npm run build --workspaces                        # the hub, deep and deep mcp the tests start
cargo build --locked -q -p deep-hook                         # the hub refuses to start without target/debug/deep-hook
node node_modules/vitest/vitest.mjs run --root tests/acceptance/1584 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1584/tsconfig.json
```

- Every test makes its folders under `/tmp/dh1584-*` (a socket path must fit in 104 bytes), sets `HOME` to `<tmp>/h` for
  every process it starts, and never touches the real `~/.deepbuild` or `~/.claude`. `<tmp>/bin` is first on `PATH`, with
  stand-ins for `claude` (answering `--version` with the newest version the facts cover), `launchctl` and `systemctl`.
  Processes are stopped by PID only (`helpers.ts`, `cleanup`). No live agent, no network.
- The hub's OS confirmation is #24's stub: `DEEP_HUB_TEST_CONFIRM` names a file holding `confirmed`, so `deep inbox
  answer` is a signed answer and no real Touch ID prompt is raised.
- AC1's card runs the replica through cargo: `cargo test --locked -p deep-replica --features env-plants --test
  acceptance_1584_app`, with `TZ=UTC` and the case in `DH1584_APP_CASE`. Before the `[[test]]` entry exists that is
  BLOCKED, never a skip. The first run builds the replica, which takes minutes.
- AC5 drives the real `deep-app` from outside its process with #1454's driver (`../1454/helpers.ts`: `App`, `appBinary`,
  the probe), as #1461's AC28 does: the process running the tests needs Accessibility and Screen Recording, else BLOCKED.
  Pictures go to `$DA1584_SCREENS` (a temp folder without it).
- With `--root` here Vitest writes `tests/acceptance/1584/node_modules/.vite/`; delete it before committing.
- `lane.json` runs the folder alone: AC5 uses the screen, every file starts hubs, AC1 runs cargo.

## The surface under test

### Merged surfaces, used as they are

- **The hub**: `deep hub run` with `HOME` the temp home; its ready line; a `cli` connection with the control token;
  `events.read` (each event with `session`, `subject`, `ts`, `log_pos`) and `inbox.read` (each ask's `ask`, `status`,
  `outcome`, `closed_at`). `DEEP_HUB_PLANT=<name>` selects a planted program through `plantOf`; a name `PLANTS` doesn't list
  stops the hub at start ("names no planted program"), which a planted test turns into a failed assertion, `the hub plants
  no wrong program <name>` (as #1827's suite does).
- **The record and the asks core** (`@deepbuild/record`, `@deepbuild/asks`, from source), only to seed the permission ask
  with the hub stopped, as #667's and #1461's suites seed theirs.
- **The hook wire**: `fixtures/agent.mjs` is one Claude Code process. Each hook is a child of it that speaks deep-hook's
  request line (`v`, `agent`, `event`, `seq`, `id`, its own `pid` and the agent's as `ppid`, `matched`, `payload`), so the
  hub binds the session to the agent's process and watches it (two hooks naming it). Its own `deep mcp` is its child too.
  Killing the asker is SIGKILL to that process, by PID; "within 5 s" is measured from the moment it is gone.
- **`deep`** alone (#1463: the rows, `Needs you` with each open ask, and the one count, `N asks need you` / `1 ask needs
  you`), **`deep status --json`** (`{log_pos, rows}`, each row with `id` and `actions`), **`deep inbox answer <ask>
  <option>`** (#24).
- **The replica** (`deep_replica::Replica`): `open(fixture)` at `NOW`, `present(0, ask)`, `advance`, `append(session,
  event)`, `card(0)`, `card_seen(0)` (`state`, `text`, `options`), `press` with `Source::Hid`, `confirm(true)`, `answers()`;
  `deep_app::plain::planted`, which reads `DEEP_HUB_PLANT` in a build with `env-plants`.
- **`ask.machine@1`** (`packages/contracts/schemas/ask.machine@1.json`): `states`, `final`, `moves`.

### The world

- **The permission ask** (AC1, AC2, AC4, AC5): with the hub stopped, the session's `session.start` and one authority ask
  from the `permission.request` source are seeded under a fresh session ID: "Allow the agent to run touch closed.txt?",
  options `approve` (allow) and `decline` (deny), declared `trusted_path`, with a one-step plan. Then the hub starts and
  the agent stand-in sends that session's SessionStart, UserPromptSubmit, the Bash call's PreToolUse and its
  PermissionRequest, so its prompt shows. At the base a terminal Claude Code prompt that no decision covers raises no ask
  of the hub's own (`answer-delivery.ts`, `permission`), so the ask is seeded, as the smallest surface that gives the
  session an open permission ask in Needs you whose process the hub watches. The world is BLOCKED if the ask isn't open
  or the session already reads ended before the kill.
- **The child's ask** (AC3): no seed. The stand-in starts its session, opens its `deep mcp`, sends the Agent call's
  PreToolUse, a SubagentStart for child `a<16 hex>`, and the PreToolUse of `mcp__deep__deep_ask` carrying that
  `agent_id`, then calls `deep_ask` (a choice, `sqlite` or `files`) from its `deep mcp`, left waiting. Once the hub files
  the `ask.created`, the child's SubagentStop comes. The lead's process keeps running.

## New surfaces the implementation must add

1. **The closing event `ask.unanswerable`**, under the ask (`subject` the ask's handle), appended when the ask's asker is
   found gone. `inbox.read` then holds the ask with `closed_at` set and `outcome: "unanswerable"`.
2. **`ask.machine@1`** holds the state `unanswerable`, listed in `final`, reached by event `ask.unanswerable` from `open`
   and from `later`, and by no other move.
3. **The refusal** of an answer to that ask, by `deep inbox answer`: a non-zero exit, words that name the session (at least
   its ID's first 8 characters) and say it `ended`, an `answer.refused` event for the ask, and no `ask.answered`.
4. **The card**: a card presented in the app when its ask closes as unanswerable stays on the page (`card(0)` still names
   the ask; `card_seen(0)` is some), in a state other than `presented` or `armed`, its text naming when the session ended
   as `states::moment` writes it (`HH:MM` today), and a press on its first option, confirmed, sends no `ask.answer`.
5. **The app's test entry**, in `crates/deep-replica/Cargo.toml`, exactly:

   ```toml
   [[test]]
   name = "acceptance_1584_app"
   path = "../../tests/acceptance/1584/app.rs"
   harness = false
   ```
6. **Planted programs**, each named in `PLANTS` in `packages/hub/src/plant.ts` (and `Plant`), read through `plantOf` /
   `activePlant` or, in the app, `deep_app::plain::planted`; unset, each changes nothing:

   | Name | Where | What it does | Test that fails on it |
   |---|---|---|---|
   | `gone-card-stays-live` | the app (`plain::planted`, with `env-plants`); the hub runs plain | a presented card ignores its ask's close as unanswerable and stays armed and answerable | `card.test.ts` (wrong program): the press sends an answer, naming the ask |
   | `child-ask-unanswerable` | the hub | closes a stopped child's ask as unanswerable though its lead's process lives | `child.test.ts` (wrong program), naming the ask; and, as twin `child-ask-unanswerable`, `child.test.ts`'s first test |
   | `gone-ask-row-stays` | the hub | closes the gone asker's ask as unanswerable but keeps its row under Needs you with no actions, counted | `count.test.ts` (wrong program), naming the count |

7. **`deep` and `deep status --json` keep their shapes**: the count sentence as above, and each ask row's `actions`.

`twins.json` maps AC3 to `twins/child-ask-unanswerable/lines.json`: in `packages/hub/src/plant.ts` an unset
`DEEP_HUB_PLANT` reads as `child-ask-unanswerable` (`plantOf` and `activePlant`), so laid over the change the hub runs as
that plant and AC3's first test, which passes on the base (nothing there closes the child's ask), fails at its assertion.

## Readings where the issue leaves a choice

- **"The process behind a permission ask"** is the agent process the ask's session is bound to (the hooks' parent). The ask
  is seeded (The world), since the base raises no hub ask for a terminal prompt.
- **"Turns its card's controls off within 5 s"** is read in two steps: within 5 s of the kill, `inbox.read` holds the ask
  closed with outcome `unanswerable` (the card's state comes from the record); then the card, presented in the replica on
  the record from before the kill and armed, gets every event the hub appended from the kill to that moment, each at its
  own time, and must be off as New surfaces, 4 says. "Off" is judged by what a press does, not by a drawn word.
- **"Naming the time"**: the card's text holds the clock time, `HH:MM` in UTC (the replica runs with `TZ=UTC`), of the
  session's end (`session.gone` or `session.end`) or of the ask's closing event, after the record's times are moved so the
  last event before the kill falls on the replica's `NOW`.
- **"A signed answer"** is `deep inbox answer <ask> approve` by you, the OS stub confirming you, given once 5 s have
  passed since the kill. "Naming the ended session" is the session ID's first 8 characters and the word `ended`.
- **"Ends as unanswerable"** is one closing event, `ask.unanswerable`, `inbox.read`'s `outcome`, and the machine's state.
- **"As #1291 says"**: the child's ask is raised as #1291's Scope describes the call (a PreToolUse with `agent_id`, then
  `deep_ask`); "stays answerable" is: 5 s after the child's stop, with the lead alive, the ask is still open with no closing
  event, and `deep inbox answer <ask> files` exits 0, with one `ask.answered`, no `answer.refused` and no
  `ask.unanswerable`. Where #1291's answer goes once the child stopped isn't judged here.
- **"The count"** is the one count `deep` prints; "drops" is one less than before the kill (1 to 0 here). "No row under
  Needs you has its controls off" is: no `ask:` row in `deep status --json` with empty `actions`, and the ask's own row gone.
- **AC5's pictures**: the real app, opened on the world's home, before the kill once a node of its window names the ask's
  question, and after once the window still names the question and the end's clock time (local time, the app's zone).
  `TASTE.json` takes `reads_well` or `reads_badly`, `who`, `when` and `files` (name to SHA-256, `run.json` among them).
  "Attached to the PR and shown to you" is the implementing agent's; no test can see it.

## Criteria → tests → wrong programs → on the base

IDs are `criterionId` in `scripts/proof-change.mjs` (SHA-256 of the trimmed, white-space-collapsed text, first 8 hex).
Every test name starts with its criterion's number and ID.

| Criterion | Tests | Wrong programs | On the base |
|---|---|---|---|
| AC1 `#1584.2c6a64be` | `card.test.ts`: the card off within 5 s, staying up, naming the time; (wrong program) the planted card | the merge base; `gone-card-stays-live` | both FAIL at the first assertion: 5.2 s after the kill `inbox.read` holds the ask `shown`, `unanswered`, `closed_at: null` |
| AC2 `#1584.d6f7e82e` | `refused.test.ts`: refused, naming the ended session; closed once as `ask.unanswerable`; the machine's state | the merge base | FAIL: `deep inbox answer` exits 0, "answered approve, saved as a decision" |
| AC3 `#1584.3afc3d52` | `child.test.ts`: stays open past 5 s, your answer counts; (wrong program) the planted hub | twin `child-ask-unanswerable`; `child-ask-unanswerable` | the first PASSES (nothing closes it at the base; its wrong program is the twin); the planted one FAILS: the hub plants no wrong program `child-ask-unanswerable` |
| AC4 `#1584.6eea455b` | `count.test.ts`: the count drops within 5 s, no dead row; (wrong program) the planted row | the merge base; `gone-ask-row-stays` | the first FAILS: the count reads 1 before and 1 5.4 s on; the planted one FAILS: the hub plants no wrong program `gone-ask-row-stays` |
| AC5 `#1584.d06b63e9` | `shown.test.ts`: two pictures from the real app, then `TASTE.json` | none: a picture is never judged here | BLOCKED on this Mac: `cargo build --locked -p deep-app` refuses to update `Cargo.lock` (a stale parent `.cargo/config.toml` patch), so the real app wasn't built |

No implementation was run: the passing side of each test, the app's side of AC1 and AC5's pictures are unverified until
it exists.

## Files

- `helpers.ts`: criterion IDs, plant names, temp homes and cleanup by PID, the hub and its socket, `events.read` and
  `inbox.read`, the seeded permission ask, the agent stand-in, the worlds (`permissionWorld`, `childWorld`), the kill and
  the 5 s watch, the card through the replica (`readCard`) and its judge, the count and its judge, the child's judge,
  `failureOf`.
- `fixtures/agent.mjs`: the agent stand-in (after #667's).
- `app.rs`: the replica side of AC1; `card.test.ts` (AC1), `refused.test.ts` (AC2), `child.test.ts` (AC3), `count.test.ts`
  (AC4), `shown.test.ts` (AC5).
- `TASTE.json`, `twins.json`, `twins/child-ask-unanswerable/lines.json`, `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
