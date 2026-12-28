# Acceptance tests for #3398: a habit stays with its person

Written first and blind, from issue #3398, the design (`docs/technical-design.md`: The learned layer, One hub for a
project shared by several people, esp. "What's shared", "Who a habit belongs to" and "When an unshared claim reaches
the project") and base commit `e6d581869`. No implementation was seen. The implementer doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft.

Run one file at a time, or the folder:

```sh
npm ci && npm run build --workspaces     # the hub and `deep mcp` run from packages/*/dist
npx vitest run tests/acceptance/3398/
```

## The world

Reused, not copied: tests/acceptance/1337's two-person world (maya owns the hub, bob joins `acme/shop` with a
credential of his own; `person.add`, `work`, `connectAs`, `settled`), tests/acceptance/16's hub process and hook
requests, and tests/acceptance/62's ULIDs. Per test:

1. `twoPeople()`: the 1337 world, bob joined, and one SessionStart of maya's in her clone, from which the project's
   ID is read (`sessions.read`).
2. `seed()`: the hub is stopped by PID; the test opens the hub's own ledger and evidence store
   (`<maya>/.deepbuild/ledger.db`, `evidence/`) through the record's public entry, appends the sessions, their
   transcripts and any check result, and hands the wiki's candidates to the wiki's learn path (`openWiki(...).learn`,
   folder `<maya>/.deepbuild/wiki`); then the hub starts again on the same home.
3. The reads, all from the running hub: a SessionStart hook of each person's (maya from her clone with no
   credential, bob from his clone with his credential: 1337's `work`), the reply's text; the project's page file;
   `deep_search` through a real `deep mcp` started by bob's agent stand-in (`fixtures/agent.mjs`, whose hooks carry
   bob's credential through 1337's `fixtures/hook.mjs`; bob's home points `hub.address` at the project's hub); and
   `memory.list` on bob's own `cli` connection.

## Readings where the issue and the base leave a choice

- **The wiki's read.** #1567's read job is not on the base (its PR is unmerged). The learn path its job hands
  candidates to is: `@deepbuild/wiki`'s `learn`. Each candidate carries what the base read gives a session of a repo
  (`placeOf` in packages/hub/src/wiki-build.ts): page `repos/<project id lowercased>`, scope `repo:<project id>`.
  The issue says the rule reads the claim's sources, never its words, so the candidate's scope is never trusted to
  make a claim the project's. A claim "the read finds" in an agent's work is cited at a Bash tool result (first-hand,
  `known: inferred`), since an agent's own text turns are outside content and stay out of every start slice.
- **The person of a session** is the actor of its hook connection: `you` for maya (the hub's owner), bob's person
  ID from `person.add` for bob, as the base stamps it (#1337).
- **Shared and unshared.** "What's shared": transcripts are not shared by default, reads filter by scope, and a
  person shares a session's transcript as an archived transcript the record links. So a session's
  `transcript.archived` is written at the person's personal scope (`you`, or `person:<id>`) when unshared, and at the
  project's scope `repo:<project id>` when shared. Every transcript is in the evidence store, standing in for the
  quote check on the machine that holds it, which #3396 builds.
- **A check result in the project's record** is a `run.finished` (the published fixture, outcome `passed`) at the
  project's scope whose `evidence` holds the run's output, kept through the record's `keep` for the project; a claim
  cites it as `ev:<sha256>`.
- **#62's scope test** is `tests/acceptance/62-redraft-1894/scope.test.ts`, the blind redraft that replaced
  `tests/acceptance/62/scope.test.ts` after #1894 (the original opens its record without transcript readers and fails
  on the base at its first quote check). Its AC6 test is the install-scope test the criterion names.
- **A repo file at a commit** is `docs/dev.md` committed in maya's clone, cited as `{repo, path, commit, quote}`; the
  clones are trusted (the record's project trust).
- **The project's page** is `<maya>/.deepbuild/wiki/repos/<project id lowercased>.md`, where the base wiki writes a
  repo's page.
- **Marked inferred**: the claim's line in the SessionStart reply, or a line before it, says "inferred" (the design:
  claims an agent inferred come under a line saying so).
- **A person's list of claims** is `memory.list` (#111's list, keep and remove) on that person's own connection.
  The base refuses it to a person; the issue says each person lists their own.

## Criteria, tests and expected base results

| Criterion | File, test | Reads | At the base |
|---|---|---|---|
| #3398.fa6c9c2b | habit.test.ts | bob's SessionStart, the project's page, maya's SessionStart | fails at its first assertion: bob's SessionStart holds "runs the unit tests before each commit" (the base starts the claim at `repo:`) |
| #3398.7fc47456 | sources.test.ts | bob's SessionStart, the page, maya's SessionStart | passes; twin `repo-file-kept-with-reader` fails it naming bob's start slice |
| #3398.451493a5 | sources.test.ts | the page and maya's SessionStart after a claim citing only an agent's message in bob's unshared session, then the page after it cites a check result | fails at its first assertion: the page took the claim, naming it and its source |
| #3398.e31b112b | sources.test.ts | the page | passes; twin `shared-as-unshared` leaves it off and fails naming the claim |
| #3398.cf4aa563 | search.test.ts | bob's `deep_search`, a control search for a project claim, bob's `memory.list` | fails at its first assertion: bob's search returns maya's claim |
| #3398.a41a318b | moves.test.ts | the page while two people's unshared sessions hold the claim, then the page and both SessionStarts after one learned change citing a check result | fails at its first assertion: the claim is on the page on a count of people |
| #3398.249fa1f6 | one-person.test.ts | #62's scope test as it stands on main, tests/acceptance/62-redraft-1894/scope.test.ts, run unchanged in a child Vitest | passes; twin `install-habit-one-repo` fails #62's AC6 |

Planted programs the issue names and how they are covered: a wiki that starts a habit at the repo's scope, a page
that takes an agent-only claim, an index that filters only the start slice and a wiki that moves a claim on a count of
people are each the base itself, so those tests fail on the base. The other three are twins under `twins/`, written
against base lines; if the change rewrites those lines the implementer writes twins against the change.

BASE-FAILURE.txt holds the base run.
