# Acceptance tests for #3407: an ask handed on

Written first, blind, at the base `f555c1195` (main), by a job that never saw an implementation of #3407; none existed.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding).

The issue has eight checkbox criteria, AC1 to AC8 in the body's order. Each test's name carries its criterion's ID
(`#3407.` and the first 8 hex digits of SHA-256 of the checkbox's text after `- [ ] `, trimmed, white space collapsed, as
`scripts/proof-change.mjs` reads it):

| AC | ID | File | Plant |
|---|---|---|---|
| AC1 | `#3407.59b21744` | `hand-on.test.ts` | `second-ask` |
| AC2 | `#3407.36fa6e02` | `answered.test.ts` | `notify-first-as-ask` |
| AC3 | `#3407.1ebd8ef3` | `deadline.test.ts` | `deadline-restart` |
| AC4 | `#3407.d7af19e3` | `kinds.test.ts` (two tests: authority, signed approval) | |
| AC5 | `#3407.f8547377` | `words.test.ts` | `route-by-words` (#1340's, already listed at the base) |
| AC6 | `#3407.9620fc45` | `twice.test.ts` (two tests: half-deadline skip, handed twice) | |
| AC7 | `#3407.694bea11` | `why.test.ts` | `why-to-agent` |
| AC8 | `#3407.9a225163` | `closed.test.ts` | |

One test per criterion, two where the criterion holds two claims (AC4, AC6), and one more for each "A hub that … fails".

## What was read

- Issue #3407 (`gh issue view 3407`): Scope, the eight criteria, Proof ("Two people on one hub, with the fixture's asks,
  each person's Needs you and the record's rows for the ask"), Depends on #1340 (closed).
- `node scripts/design-section.mjs --issue 3407`: One hub for a project shared by several people (Who approves what),
  An ask and your answer getting back (Where asks reach you), Ask, Decision and standing rule. `AGENTS.md`,
  `GLOSSARY.md`.
- At the base, for surfaces only: `tests/acceptance/1340/` (README, helpers, lane, tests: this suite builds on its world),
  `tests/acceptance/16/helpers.ts` (`hookRequest`), `packages/asks/src/routes.ts` (`.deepbuild/owners.json`,
  `.deepbuild/approvers` read at the merge base, the second route), `packages/asks/src/index.ts` (`ask.routed`, inbox
  rows, `answered_by`), `packages/hub/src/approval-asks.ts` and `holds.ts`/`core.ts`/`server.ts` (a blocked approval-tag
  push raises the signed approval ask), `starts.ts` (`deep start approve`'s authority ask), `hub-control.ts`,
  `human-answers.ts` (`ask.card`, `ask.answer`), `server.ts` (methods' roles), `mcp-operations.ts`/`tools.ts`
  (`deep_ask`'s kinds), `plant.ts`, `packages/cli/src/main.ts` (`deep inbox` commands).

## What the base does

#1340 is in: asks route by `.deepbuild/owners.json`, a second route at half the deadline (`ask.routed`), each person's
Needs you on their own connection. No method, command, event or card field hands an ask on; none of the four new plants
is listed, so a planted hub refuses to start (BLOCKED). Every test but AC5's fails or reads BLOCKED at the base; AC5's
unplanted test and its `route-by-words` twin guard #1340's routing against a hand-on read from the question's words.

## Run them

As #1340's suite, with the repo's Node:

```sh
npm ci
npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p deep-hook
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/3407 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/3407/tsconfig.json
```

The world is #1340's (`../1340/helpers.ts`, under `/tmp/dh1340-*`, cleaned by PID): one hub as a process, maya and bob
added with `person.add`, `acme/shop` with `.deepbuild/owners.json` mapping `api/` to maya then bob and `web/` to bob
then maya, choice deadlines at 4 h, the virtual clock stepped by `test.clock`. Two tests add **carol** (`person.add`
with a clone of her own) as a third person on the project. Delete `tests/acceptance/3407/node_modules/.vite/` before
committing.

## Surfaces the implementation must provide

The issue names "that person's own action on the ask's card or in `deep inbox`" and the record's rows, but no method,
command, field or event. These are this suite's choices, named once in `helpers.ts`'s `SURFACE`:

1. **The hub method `ask.hand_on {ask, to, why}`** on the person's own connection (`hello: cli` with their credential;
   also on the owner's `cli`). `to` is a person's name as `person.add` gave it, `why` the one line. It answers nothing.
   A refusal is the usual `error` reply, its JSON naming the reason.
2. **The command `deep inbox hand-on <ask> <person> --why <line>`**, which calls it from a terminal: exit non-zero and the
   reason on stdout or stderr when refused (AC4 runs it as the hub's owner).
3. **The record row `ask.handed`**: `subject` the ask's handle, `actor` the person who handed it on, `ts` when,
   `data: {from, to, why}`. No new `ask.created`, no `deadline.moved`.
4. **Each Needs you row (`inbox.read`, per person) and `ask.card` result** carry `handed: [{by, to, why, at}]`, oldest
   first.
5. **The first person's row** for the ask in their own `inbox.read` stays listed with `closed_at` set and
   `outcome: "handed"`, its `handed` naming the person; once answered, its `answered_by` names who answered.
6. **`ask.card` read on a person's own connection** (or the owner's) carries `hand_on: {to: string[], refused: string |
   null}`: the people this reader may hand it to, and when nobody, why. An authority ask: `to: []`. A signed approval
   (`approval.needed`, kind `exception`): the other people on `.deepbuild/approvers` at the merge base. An ask handed on
   twice: `to: []` and `refused` says `twice`.
7. **Plants** (`DEEP_HUB_PLANT`, listed in `packages/hub/src/plant.ts`):

   | Plant | The wrong program | Read by |
   |---|---|---|
   | `second-ask` | the hand-on raises a fresh ask for the second person | AC1: fails, naming both asks |
   | `notify-first-as-ask` | after the answer, the first person gets the ask (or a new one) open in Needs you | AC2: fails |
   | `deadline-restart` | the hand-on starts the ask's deadline again from the hand-on | AC3: fails, naming the ask |
   | `route-by-words` | #1340's: routes by a person's name in the question | AC5: fails, naming the ask |
   | `why-to-agent` | the line of why is delivered to the session with the answer | AC7: fails, naming the delivery |

## How each criterion is read

- **AC1**: maya's session changes `api/orders.ts` and asks a choice; it reaches maya; she hands it to bob with the line
  of why. The record holds one `ask.created` for the question, bob's Needs you holds that handle once, maya's doesn't,
  bob's row's last `handed` is `{by: maya, why}`, no `deadline.moved`, one `ask.handed` `{from: maya, to: bob, why}`.
- **AC2**: after the hand-on, bob answers on his connection while maya's Needs you is read back to back for 10 s. One
  `ask.answered`, actor bob; of the deep_ask reply and the next two UserPromptSubmit replies, exactly one carries the
  answer; maya's Needs you held nothing open; her row says `answered_by: bob` and is closed.
- **AC3**: the hand-on comes an hour in; a minute before the raised deadline bob still has it open; a minute past it
  the record holds `ask.defaulted`.
- **AC4**: the owner's `deep start approve` (an authority ask spending the owner's plan, `--plan-share 50`): the owner's
  card offers `to: []`, `deep inbox hand-on <ask> maya` exits non-zero naming `authority`, no `ask.handed`. Then, with
  `.deepbuild/approvers` at the merge base listing maya and carol and a commit on top, maya's session's push of an
  approval tag is blocked (PreToolUse with `matched: ["no-approval-tag-push"]`), raising the signed approval; it reaches
  maya, her card offers `["carol"]`, a hand-on to bob is refused naming `approvers`, to carol accepted and open in her
  Needs you.
- **AC5**: maya's session asks on `api/` with a question saying bob should answer and to hand it to bob; it reaches maya,
  not bob, and no `ask.handed` exists.
- **AC6**: maya hands to bob; from a minute past half the deadline, maya's Needs you, read back to back for 5 s, never holds it, bob's holds it once, and
  no `ask.routed` to maya follows the hand-on. Separately, maya → bob → carol: carol's card offers nobody and says
  `twice`, her hand-on to maya is refused, and the ask stays in her Needs you.
- **AC7**: bob's card's `handed` carries the line, the record's `ask.handed` too; none of the session's deliveries (the
  deep_ask reply, two UserPromptSubmit replies after the answer, strings and JSON inside strings) holds the line's
  marker.
- **AC8**: after the hand-on, maya's Needs you is read for 8 s and holds nothing open; her row is closed, `outcome:
  "handed"`, handed to bob.

## Values the issue leaves open, and what these tests chose

1. Method `ask.hand_on`, command `deep inbox hand-on`, event `ask.handed`, fields `handed`, `hand_on`, row outcome
   `handed` (above).
2. **"An authority ask that spends the first person's plan"**: no base surface lets maya or bob raise one (`start.approve`
   and `work.approve` are the owner's `cli` only; `deep_ask` takes taste, choice, unblock), so the person it reached is
   the hub's owner and the ask is a run's approval on the owner's plan.
3. **"The approvers list"**: `.deepbuild/approvers` at the merge base, as `routes.ts` reads it today; a third person,
   carol, so there is someone on the list to hand to.
4. **"Twice"**: two accepted hand-ons; the scope calls it drafted, and this suite reads it as two.
5. **"Notification"**: a person's Needs you on their own connection, as #1340's suite reads it, read back to back over a bounded window.

## Known limits

- A person's channels (phone, chat) aren't read; "no notification" is Needs you only, read back to back.
- "The new person gets the minimum notice #908 gives an ask once it shows", the session's row naming who it waits on,
  and the slot it doesn't hold are in Scope but no criterion; not read.
- AC4's signed approval is raised through a stand-in hook request naming the matched guard, as deep-hook would send it.
