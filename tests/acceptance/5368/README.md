# Acceptance tests for #5368: a requirement only document checks cover can be proven

Written first and blind from issue #5368, "A requirement only document checks cover can't be proven: the gate runs no
document check on the merge base", by a job that saw only the issue, the design and the base code, never an
implementation. The base is fe5c2e690b plus the design commit 75b61ae49f, which adds the issue's decision to
`docs/technical-design.md`, Definition of done. The implementing agent does not edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- **The issue**: a handed definition's requirement defaults to `on_base: fails`, the gate never runs a document check on
  the merge base, so the claim reads INVALID, "has no run on the merge base, so nothing proves the fix", even when every
  run on the work passes. Done when a definition whose requirements only document checks cover can reach PASS, and a
  planted twin that leaves the default in place reads the same verdict as today.
- **The design**, `docs/technical-design.md`, Definition of done, as the design commit words it: a requirement whose
  check is a document check takes `passes` when its definition leaves `on_base` out; its runs on the claim's revisions
  judge it alone; an absent document never counts as a failing base run; a definition that says `fails` for such a
  requirement keeps its claims INVALID, naming that nothing proves the fix.
- **The base code**, for its surfaces only: `packages/hub/src/doc-checks.ts` (a drafted check file whose JSON is
  `{kind, doc, input}` is a document check), `packages/hub/src/ask-tasks.ts` (a handed requirement's `on_base` defaults to
  `fails`), `packages/hub/src/gate-runner.ts` (`onBase` returns early for a check with a `document`),
  `packages/hub/src/stop-judging.ts` (`runClaim`) and `packages/verdicts/src/engine.ts` (the base-commit rule).
- **The sibling suites** it imports: `tests/acceptance/1723/helpers.ts` (the scene, the session drawing it through its own
  `deep mcp`'s `deep_show`, the claim, `judged`) and `tests/acceptance/322/helpers.ts` beneath it (the world, `req`, the
  hub). `tests/acceptance/1537/document.test.ts` is the same shape of world: no spec, one requirement whose drafted check
  is a document kind.

## How to run

With the Node the repo pins (>= 24.22.0) first on `PATH`, `git`, and the Rust toolchain the repo pins:

```sh
npm ci
scripts/lease npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -q -p deep-hook -p deep-show -p deep-evidence
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5368 --no-file-parallelism --testTimeout=900000
node node_modules/typescript/bin/tsc -p tests/acceptance/5368/tsconfig.json
```

The tests build nothing: a missing build fails the test `BLOCKED`, naming the command (1723's `prerequisites`, plus
`deep-evidence`, which the hub needs since 31f84b33d0 to scrub a hook's text: without it the prompt reads as withheld and
opens no task, so the test checks it through the evidence package's `helperBuilt`). Each
test starts its own hub, canvas core and stand-in Claude Code session, so `lane.json` runs the folder alone. No network,
no model, no paid call. Every process runs with `HOME` a temporary folder (322's `makeWorld`), and each test stops only
the processes it started, by PID.

## The world

Each test builds one world: a git repo with no `.deepbuild/done.yaml`, holding the drafted check
`.deepbuild/checks/scene-audit.json`, `{"kind":"geometry.audit","doc":"01JB1723D00000000000000001","input":{"scope":"scene","support":{"floating":["floor"]}}}`
(1723's `AUDIT`), the project trusted, and the real hub. The hub is handed one definition for 1723's ask, "draw the
release scene and save it as scene/release.json": one requirement, R1, "The release scene holds nothing floating but its
floor", whose check is that document check, with the saved scene file as its deliverable. No other check covers any
requirement, and the repo has no spec, so the document check is the claim's only check.

A Claude Code session types the ask, the definition locks, the session draws 1723's `CLEAN` scene (a 0.5 m crate resting
on a 4 m floor) through its own `deep mcp`'s `deep_show` as that doc, saves it as `scene/release.json` and stops, which
makes the claim. Both tests require, as a `BLOCKED` precondition, that the claim's runs of the document check all pass on
the work, so the only thing the two tests differ in is R1's `on_base`.

## The tests (done.test.ts)

Every title and failure starts with `#5368.8f06c33b`: `#5368` and the first 8 hex of SHA-256 of the issue's "Done when"
sentence, as `scripts/proof-change.mjs` derives a criterion's ID (the issue has no Acceptance criteria list).

1. **A definition whose one requirement only the geometry.audit document check covers, on_base left out, reaches PASS
   once that check passes on the work.** R1 is written to the handed definition with no `on_base` key at all. Asserts the
   claim's last verdict is `PASS`. On the base the requirement takes `fails`, the gate never runs the check on the merge
   base, and the claim reads INVALID, "has no run on the merge base, so nothing proves the fix": this test fails there.
2. **The planted twin, the same definition saying on_base: fails for that requirement, reads INVALID naming that nothing
   proves the fix, as today.** R1 says `on_base: fails`, the value the base gives a requirement that leaves it out.
   Asserts the claim's last verdict is `INVALID` and names "nothing proves the fix". It passes on the base, and it fails
   on a wrong program that proves a document check's requirement whatever its definition says, for example by reading the
   absent document on the base as the failing run, which the design forbids.

## Choices the issue and design left

- **Which twin.** "A planted twin that leaves the default in place" is read as the definition that states the default
  the base applies, `on_base: fails`, explicitly: the design's last sentence on the rule says such a definition's claims
  stay INVALID, naming that nothing proves the fix. The verdict "as today" is that INVALID.
- **One requirement, one kind.** "A definition whose requirements only document checks cover" is met by a definition of
  one requirement covered by one document check, the smallest one that shows the rule; `geometry.audit` is the kind
  1723's suite already proves runs and passes on this scene through a live hub.
- **What is not pinned.** Where the default is taken (at the lock, in the stored requirement, or at the claim) is not
  asserted; only the verdict the claim reaches is.
