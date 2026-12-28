# Acceptance tests for #2128: GitHub delivery after a restart, past a failing compare, and past a failed read

Written first and blind, at base commit `84146ee88` (origin/main, Merge pull request #3738), from issue #2128 (updatedAt
2026-11-29T23:03:42Z: its problem, Scope, three acceptance criteria and Proof; no comments), the design and the base,
before any implementation. The implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding). There is no taste criterion, so no `TASTE.json`.

## What was read

- Issue #2128.
- `AGENTS.md` (Proof); `docs/technical-design.md`: First-party extensions that ship on by default (the github row),
  Dogfooding, and the Repo guards bullet (wait ratchet, comment ratchet, home paths).
- At the base: `packages/github/src/delivery.ts`, `pushes.ts`, `rest.ts`, `index.ts`; `tests/acceptance/46/forge.ts`
  and `helpers.ts`; `packages/github/test/github.test.ts`; `scripts/proof-change.mjs` (`criterionId`, `readIssue`).

## How the suite reaches the code

`delivery.test.ts` opens the hub's GitHub delivery through the package's public entry, `openGitHub` from
`packages/github/src/index.ts`, as `packages/github/test/github.test.ts` does: a stubbed record reader (`raw`) that
answers the claim's worktree and one `verdict.made` row, and a state file in a temp folder. GitHub is the only boundary
faked: #46's `FixtureForge` (real HTTP on 127.0.0.1 over real bare repos, pushes logged by a post-receive hook) behind a
small pass-through HTTP front on 127.0.0.1 that answers chosen paths itself (a 404, or no answer at all). Nothing calls
the real GitHub. Every wait is `expect.poll` on what the forge received or on the state file, bounded at 15 s; the
suite has no timers, sleeps or comments.

## Criteria and tests

IDs are `criterionId` of `scripts/proof-change.mjs` over each checkbox line's full text, as `readIssue` takes it (bold
sentence and its Given/when/then), computed with that script.

- `#2128.8da67280`: A read that fails while checking head trust never drops the verdict's status as refused. A fork
  `stranger/shop` has an open pull request into `acme/shop`; the front answers 404 for the fork's `activity`. A
  verdict (PASS) arrives on a pushed head whose commit the record doesn't hold. Passes when the forge received exactly
  one status, on that head, state `pending`, description containing `untrusted head`.
- `#2128.998d7f69`: One compare call that keeps failing does not stop a repo's later ref changes from being read. Two
  ref changes (`main` created, then `topic`); the front never answers the compare of the first. One `pass()` runs.
  Passes when the hub's `pushed` callback got `refs/heads/topic` at its commit and the state file's `seen` for the repo
  is at least 2 (past both changes). The pass takes about 4 s, the base client's compare timeout.
- `#2128.f5acd02f`: A verdict made after a hub restart finds the commit pushed before it. Commit C is pushed on
  `topic`; a first hub reads the change with `pass()` (checked: `seen` is at least 2 in the state file). C is amended
  with a new message, so the new commit is unpushed with C's tree. A second hub opens on the same state file and its
  record holds a verdict on the amended commit; once it has taken the verdict (`after` is 1) it runs one `pass()`.
  Passes when the forge received exactly one status, on C. The first hub's record never shows the verdict, so only
  the reopened hub can deliver it.

## Wrong program

The base is the wrong program for all three; each fails there at its assertion (`BASE-FAILURE.txt`). No twin is needed.

## Limits

- The fork's 404 stands in for a fork the read token can't see; whether GitHub lists such a fork was not observed.
- "Never answers" is a held-open request; the base gives up after its 4 s client timeout. A 5xx on every call is not
  run separately.
- Criterion 3 runs a `pass()` on the reopened hub after the verdict is taken, so a fix that posts at the next pass and
  one that posts at once both pass; one that needs a new ref change to post does not.
- The suite runs in the shared lane: temp folders and ports chosen by the OS, no binaries, no timing judged. No
  `lane.json`.
