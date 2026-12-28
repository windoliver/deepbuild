# Acceptance tests for #1689.621001c5: the allowlist's reasons in their own file

Criterion `#1689.621001c5` (the issue's third, as amended 2026-12-10): "The allowlist ends at the branches each
adapter's parts must keep, each with its reason in `tests/agent-name-branch-reasons.json`". The ID is the first 8 hex
digits of SHA-256 of that text with white space collapsed, as `scripts/proof-change.mjs` `criterionId` computes it.

Drafted blind from: the amended issue #1689; `AGENTS.md`; `docs/technical-design.md` "One event log, with tables built
from it" and "Five ways in"; the line form in `tests/acceptance/1832/README.md`; and, at the base `7f4249e00`,
`tests/agent-name-branches.test.mjs` (the lint), `tests/agent-name-branches.json` (its allowlist) and
`packages/hub/src`.

## The reasons file these tests read

`tests/agent-name-branch-reasons.json` is one JSON object keyed like the allowlist: each key is a form of the lint
(`comparison`, `set`, `sql`, `registry`), each value an object whose keys are exactly the allowlist's keys of that form
with a count above 0, each mapped to its reason, a string that isn't empty or only white space. A form with no kept
branch may be left out or be `{}`. Nothing else goes in it, so `tests/agent-name-branches.json` keeps no new key.

```json
{
  "registry": {
    "packages/hub/src/paseo-reading.ts coverage('paseo'": "Paseo's own reading names the versions its facts cover.",
    "packages/hub/src/paseo-reading.ts coveredBy('paseo'": "Paseo's own reading checks a version against its own facts."
  }
}
```

## Tests (`reasons.test.mjs`)

- `#1689.621001c5 each branch on an agent's name in the hub's code has its reason in
  tests/agent-name-branch-reasons.json, and that file gives none for a branch the code doesn't hold`: it takes the
  branches in `packages/hub/src` from the lint's exported `branches(root)` (imported in a child `node` process, so the
  lint's own tests aren't added to this run), and requires the reasons file's form/key pairs to equal them, each reason
  a non-empty string. It reads the code, not only the allowlist, because the proof lane runs it on the merge base with
  the change's test paths: there the change's reasons file meets the base's code and its `core.ts` and `kinds.ts`
  branches, and a twin that plants a branch in the code fails it too.
- `#1689.621001c5 the lint passes on the hub and its allowlist keeps no branch in the hub's own files the issue
  counts`: `node --test tests/agent-name-branches.test.mjs` exits 0 (so the allowlist is exactly the branches in
  `packages/hub/src`), and no kept branch is in `core.ts`, `server.ts`, `hookmap.ts`, `wiki-build.ts`, `doctor.ts`,
  `kinds.ts`, `verdict-chat.ts`, `status.ts`, `siblings.ts` or `rules.ts`, the hub files the issue counts branches in;
  a branch an agent truly needs stays in that adapter's parts.

## Wrong programs

The base fails both tests at their assertions (`BASE-FAILURE.txt`): it has no reasons file, and its allowlist keeps
`core.ts agent === 'claude'` and `kinds.ts of.agent === 'codex'`.

Line twins in `twins/`, named in `twins.json` under `#1689.621001c5`, are what a base run can't show: a change that
gets the files right but leaves a new branch in the hub's code.

- `status-branches-on-pi`: adds `agent === 'pi'` to `packages/hub/src/status.ts`, a file the issue counts.
- `delivery-branches-on-codex`: adds `agent === 'codex'` to `packages/hub/src/answer-delivery.ts`, one it doesn't.

Checked on a scratch right program (core.ts and kinds.ts branches removed, their allowlist entries dropped, a reasons
file for the two paseo entries; all reverted): both tests pass; with either twin laid, both fail: the first at its
form/key comparison, the second at its lint assertion. With the base's code and that right program's test files (as
the before lane runs it) both fail at the same assertions.

## Run

```sh
node --test tests/acceptance/1689-reasons/reasons.test.mjs
```

Under a second; it reads two JSON files and runs the lint once.
