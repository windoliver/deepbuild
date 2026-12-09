# Acceptance tests for #1445: a game that asks a model for content while it plays

Written first, blind, from issue #1445 (its body as GitHub returned it on December 6), the design and the base commit
`2787cb642` (`origin/main`; merge base = HEAD), by a job that never saw an implementation. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Node's
test runner and built-ins only. The files hold no comments, so what they would say is here.

| Criterion | ID | Tests | A wrong program they fail on |
|---|---|---|---|
| 1 | `#1445.4c4e63a7` | `ac1-section.test.mjs`: a heading of the design answers each decision of the Scope, with what was not taken | The base, which holds no such section |
| 1 | `#1445.4c4e63a7` | `ac1-section.test.mjs`: the found section with its Shared play lines dropped fails the same check, naming Shared play | The base; a check that passes a section with a decision missing |
| 1 | `#1445.4c4e63a7` | `ac1-section.test.mjs`: a row of the Decisions tables, absent at the merge base, names a model or links the section | The base, which gains no row |
| 2 | `#1445.c7d39c26` | `ac2-rows.test.mjs`: the threat rows "Code in a piece" and "A shared piece's network", the web player's Decided row and Logic: readings each name a model or link the section | The base, where none names a model |
| 2 | `#1445.c7d39c26` | `ac2-rows.test.mjs`: the design with "Code in a piece" put back to the merge base's row fails the check, naming that row | The base; a check that passes an unchanged row |
| 2 | `#1445.c7d39c26` | `ac2-lanes.live.test.mjs`: the doc lanes pass on the checkout | The twin `broken-link`, a design with a link to a heading it lacks |
| 3 | `#1445.04a52257` | `ac3-issues.live.test.mjs`: the live bodies of #1447, #1448, #1449 and #1450 each link into the section | The base, which has no section to link |
| 3 | `#1445.04a52257` | `ac3-issues.live.test.mjs`: #1449's live body with those links taken out fails the check, naming #1449 | The base; a check that passes a body with no link |
| 4 | `#1445.28fd1eed` | `ac4-taste.test.mjs`: a tracked taste record for #1445 reads PASS in `scripts/taste.mjs verdict` and names the sha256 of the section's text as it stands | The base, with no section and no record |
| 4 | `#1445.28fd1eed` | `ac4-taste.test.mjs`: two planted records, an agent's unapproved reading and a person's call naming other text, each fail, naming why | The base; a check that takes an agent's word or a call on other text |

The IDs are `criterionId`'s (`scripts/proof-change.mjs`) over the body, and each test's name starts with its
criterion's. Run them from the repository's root:

```sh
node scripts/throttle.mjs test --wait 30 -- node --test --test-concurrency=1 'tests/acceptance/1445/*.test.mjs'
```

The `.live.` files need network and `gh` signed in with read access to `windoliver/deepbuild`, as #1329's did:
signed out or offline they skip with a message starting `INCONCLUSIVE:` and never pass. The others need git and no
network, build or `node_modules`. Nothing is written into the checkout; the taste plants go to the OS temp folder.

## What was read

The issue and the four it names (#1447 to #1450); `AGENTS.md`, `CONTRIBUTING.md`; `node scripts/design-section.mjs
--issue 1445`'s sections; in `docs/technical-design.md` the Threats tables and the Decisions tables, in
`docs/canvas-primitives.md` Logic: readings. In `scripts/`: `lanes.mjs`, `lanes-lists.mjs`, `taste.mjs`,
`twins-lint.mjs`, `proof-runs.mjs` (twins) and `proof-change.mjs` (IDs). The suites `1329/`, `1837/`, `1917/`,
`3413/`, and the taste checks of `307/` and `1051/`.

## Readings: my choices where the issue leaves one, and now requirements

- **The new section** is the smallest heading's section, in `docs/technical-design.md` or `docs/canvas-primitives.md`,
  that answers every decision: its text runs from its heading line to the next heading of its level or higher,
  outside fenced code, with trailing blank and `<a id>` lines dropped, and it is at most 40,000 characters (so a whole
  chapter that happens to hold the words doesn't count). Its anchors are its heading's slug and each `<a id>` in the
  run of blank and `<a id>` lines right above it.
- **A decision is answered** when the section holds each of the issue's own words for it, case ignored: What stays:
  `import`, `between steps`. Who calls: `hub`, `gateway`, `key`. What a game may send: `template`, `closed list`,
  `typed`, `safety`. Replay: `hash`, `content store`, `seek`. What proves it: `goal`, `live model`. A safe default:
  `baked`, `fallback`, `first release`. Shared play: `match`, `relay`. Where it lives: `reading`, `first-party`,
  `service`, `extension`. What was not taken: `Not taken` (the design's own phrase, used 68 times at the base) and a
  word of each of the four options: `repeatable`, `gigabyte`, `prompt box`, `stream`. A failing run names each
  decision and the words it lacks.
- **The Decided table gains its rows**: at least one table row under `## Decisions` that the merge base lacks names a
  model (`model` or `models` as a word) or links the section.
- **Changed to match**: the threat rows found by their first cell, "Code in a piece" and "A shared piece's network";
  the web player's Decided row, the row under `## Decisions` that says web player, holds back and secrets, as the issue
  describes it (at the base, "A live piece in a browser"); and the heading `Logic: readings` of
  `docs/canvas-primitives.md`. Each must name a model or link the section. None names a model at the base.
- **The doc lanes** are `scripts/lanes.mjs`'s `design links and names`, `catalogue drift` and `public text` lanes and
  the lint lane's `scripts/doc-ceilings.mjs` and `scripts/glossary-lint.mjs`, each run in the checkout as the lane
  lists it, with the open issues read through `gh` as the lane reads them. Each must exit 0.
- **Links into the section**: a body links it when it holds `<doc file name>#<anchor>` for one of its anchors, as an
  issue's design links are written. A row of the same doc may also link it as `(#<anchor>)`.
- **One taste call on the text, by a person**: a taste record git tracks whose issue `scripts/taste.mjs lane` reads as
  1445, whose `verdict` from `scripts/taste.mjs verdict --record <file> --now <now>` is `PASS` (a person's call, or an
  agent's call an approver's signed tag makes theirs, saying right), and which names the sha256 of the section's text
  as defined above, so a call on an earlier draft doesn't count. A missing record fails as `INCONCLUSIVE:` with the
  hash to record. An agent's unapproved reading reads INCONCLUSIVE there and never passes.

## At the base

The suite was not run at the base: no test grant came in 30 and then 60 minutes under load 52 to 57, and it was never
run bare. `BASE-FAILURE.txt` says so, and gives what probe scripts read at the base through `helpers.mjs`: no section
answers the decisions, so 9 tests fail at their first assertion; `ac2-lanes.live.test.mjs` can pass at the base, and
its twin `broken-link` makes the design links lane name the planted link. The suite's first run with a grant is its
base run.

## Not tested

- Whether the section's answers are the draft's recommended ones in substance: the words show a decision is answered,
  a person's taste call judges how.
- That the others on the project are told of the taste call and can overrule it: `scripts/taste.mjs reopen` holds
  that, and no file of the change shows it.
