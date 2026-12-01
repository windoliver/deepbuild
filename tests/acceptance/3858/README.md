# Acceptance tests for #3858: a push reads as going to origin when a redirection with & comes before the remote, or -c names another

Written first, blind, from the issue (its body and its four acceptance criteria), the design and base commit
`9650e27c2`, by a job that never saw a fix. Never edit these; a dispute goes to this job's blind redraft (design:
Dogfooding). The test file holds no comments (the comment ratchet's ceiling for a new acceptance file is 0) but one
`// deadline:` on the card test's timeout, so what comments would say is here.

What this job read: the issue; `AGENTS.md`; in `docs/technical-design.md`, Dogfooding, "Fail before, pass after",
"Failing on an assertion", "Proven on the base" and Plans before acting (an outward step's targets, #1098); at base,
`packages/hub/src/holds.ts` (`pushTargets`, `Holds`), `packages/hub/src/wire.ts` (`HookMeta`, `Gated`),
`packages/asks/src/targets.ts` (`place`, `CardTarget`) and the card's `targets` in `packages/asks/src/index.ts`; for
the format, `tests/acceptance/3867` and `tests/acceptance/1523`, and `packages/hub/test/holds.test.ts` for how a
`Holds` is built on a real record and asks core.

## Run

From the repo's root, under Node 24, after `npm ci && npm run build --workspaces` (the test imports `@deepbuild/asks`
and `@deepbuild/record`, which resolve to their built `dist`):

```sh
node node_modules/vitest/vitest.mjs run tests/acceptance/3858/targets.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/3858/tsconfig.json
```

No hub process, no network, no `git`. The card test opens a record and the asks core in a temp folder
(`$TMPDIR/a3858-*`), removed after it; it never reads or writes `~/.deepbuild`.

## The surface

- `pushTargets(line)`, exported from `packages/hub/src/holds.ts`, which the issue names: what each criterion 1 to 3
  line reads as, as the `Target[]` it returns.
- For criterion 4, the card a person sees: the real `Holds` (imported by relative path) on a real record
  (`openRecord`) and asks core (`openAsks`), as `packages/hub/test/holds.test.ts` builds it. A proceed is recorded in
  session `s1`, then `holds.gate` gets the call `git push 2>&1 upstream main` with effect class `push`, which raises an
  authority ask; the test reads that ask's card with `asks.card` and its `targets`' `ref`s. Only the hooks the hub
  wires to its own process are stubbed as the hub test does (`pin`, `archived`, `reading`): they place no target. No
  hub binary is started: the same `Holds` and asks core are what the hub runs, and starting one would need the
  deep-hook build and a socket for nothing more.

## Criteria to tests

All in `targets.test.ts`, one test per criterion; each name starts with its criterion's ID.

| Criterion | ID | Test | On the base |
|---|---|---|---|
| 1. A redirection word skipped wherever it stands | `#3858.3b779852` | the four lines' `pushTargets` each equal `[{kind:'remote', ref:'upstream'}]`, compared as one list of `[line, targets]` | fails at its `expect`: the base stops reading at the first `&`, so `git push 2>&1 upstream main`, `git push &>/dev/null upstream main` and `git push >&2 upstream` each give `origin`; `git push upstream main 2>&1` already gives `upstream` and is held in the same assertion |
| 2. `-c remote.pushDefault=fork` | `#3858.928a8605` | `pushTargets('git -c remote.pushDefault=fork push')` equals `[{kind:'remote', ref:'fork'}]` | fails at its `expect`: the base skips git's `-c` and its value, and a push naming nothing reads `origin` |
| 3. `-c remote.origin.pushurl=` | `#3858.15324085` | the refs `pushTargets` gives for `git -c remote.origin.pushurl=https://elsewhere.test/x.git push` do not contain `origin` | fails at its `expect`: the base gives `['origin']` |
| 4. The card of a held `git push 2>&1 upstream main` | `#3858.91df0242` | the push is held (`ask/` in what `gate` returns), one authority ask is filed, and its card's target refs contain `upstream` and not `origin` | fails at the `toContain('upstream')` `expect`: the base card's targets are `[origin]` |

## Readings

- **"Reads as going to `upstream`"** is `pushTargets` returning exactly one target, the remote `upstream`; likewise
  `fork` for criterion 2.
- **Criterion 3** allows either the push URL or an unknown reading, so the test asserts only that `origin` is not
  among the targets: no URL form, no unknown marker and no count of targets is held.
- **Criterion 4's "names `upstream`… never `origin`"** is the card's `targets` (what the person sees, placed by the
  core) holding a target whose `ref` is `upstream` and none whose `ref` is `origin`. The target's origin (`you`,
  `repo`, `read`, `unknown`) is not held: the criterion states nothing of it.
- **Left out, as unstated:** other redirection spellings than the four named; `-c` keys with other casing
  (`remote.pushdefault`); a `-c` given as `--config-env` or `-c` in the environment; jj, sl, gt and git town.

No `BASE-FAILURE.txt`, twins or `twins.json` here: nothing was run on this machine by this job, and the base run is
another's to add. Every test is written to fail on the base, so none needs a twin.
