# Blind redraft 6029a of two #322 criteria

Written blind from the issue, the design and the base commit (main `2500bfa8d8`), by a job that never saw the work, the
diff or the dispute.

| ID | Criterion | Test |
|---|---|---|
| `#322.91ab2030` | An unproven acceptance criterion keeps the PR at "Part of" | `closes.test.ts` |
| `#322.5c042dfa` | In this repo, each acceptance criterion's coverage comes from the tests tagged with its ID; a criterion with no tagged test is uncovered and keeps the change at Part of, and no criterion waits on a hand mapping or an approval ask to find its tests | `coverage.test.ts` |

## What was read

- The issue's text (updatedAt 2026-11-30T20:43:10Z): Scope, Fields, the criteria.
- `docs/technical-design.md`: How runs become one of five verdicts; What done means, fixed at the start (Who drafts
  it, Locked, At the claim: "The PR says 'Closes' only when every requirement passed; otherwise it says 'Part of' and
  lists what's left"); An agent says it's done (Every stop is judged: failing requirements become open items under
  "Part of"); First-party extensions that ship on by default (the done gate maps the verdict to Closes or Part of with
  what's left); the Work source building block (`work.item@1`); How it installs; Dogfooding; Criteria to tests, both
  ways ("The gate reads the same tags as each requirement's coverage when it judges DeepBuild's own claims, so no
  criterion waits on a hand mapping"); Tests written blind; Wrong programs.
- `AGENTS.md`, `GLOSSARY.md`, and `tests/acceptance/322/`'s `README.md`, `helpers.ts`, `work.ts` and `fixtures/`, whose
  world and surfaces these tests import unchanged.
- The base code, to find the surfaces and place the twins: `packages/hub/src/stop-judging.ts` (`closesGate`,
  `closingGate`, `partOfGate`), `packages/hub/src/ask-tasks.ts` (`fromCriteria`, `taggedTests`, `lock`, `unproven`,
  `leftOf`), `packages/hub/src/pr-commands.ts`, `pr-links.ts`, `issue-source.ts`, `server.ts` (`gated`, `holdFor`),
  `core.ts` (`toolGate`), `named.ts`, `crates/deep-hook/default-rules.json` (`pr-needs-ask`), and
  `tests/acceptance/3466/helpers.ts` (`approve`), `tests/acceptance/1832/README.md` (the twin form).

## The world

Each test uses #322's world (`makeWorld`): a temp HOME for every process, a git repository with one commit, the
project's trust decision recorded as #348 records it before the hub starts, the real hub (`deep hub run`, through
`startHub`), one agent session whose hooks run through the real `target/debug/deep-hook`, and its prompt
`Fix <link> and open a pull request`, a prompt that names a pull request, so `pr-needs-ask` lets a `gh pr create` go
to the gate. No stop is made, no claim is judged and no `gh` runs: what is read is the definition the item's task locks
and deep-hook's PreToolUse reply to the agent's `gh pr create`.

- **`closes.test.ts`**: the test work source's `item-7` (`https://work.test/acme/shop/issues/7`, two criteria, author
  maya, owner) and the definition #322's suite hands for it (`workDraft(7)`): R1 judged by the drafted check
  `.deepbuild/checks/expired-token.sh`, R2 with none. Neither is proven: no verdict exists.
- **`coverage.test.ts`**: "this repo" as a checkout of its own: origin `https://github.com/windoliver/deepbuild.git`,
  this repo's bootstrap `.deepbuild/done.yaml` and `package.json`, and this suite's own test files under
  `tests/acceptance/322/`, each carrying its criterion's tag in its title. The item is
  `https://github.com/windoliver/deepbuild/issues/322` read by the GitHub source from recorded answers
  (`DEEP_HUB_TEST_GITHUB`): owner and author `windoliver` (admin), no comments, and three criteria under `### Acceptance
  criteria`: the two above, each tagged by one of the copied tests, and a planted one, "Each claim's page lists the
  tests that cover each of its criteria", that no test carries. No definition is handed (`DEEP_HUB_TEST_DRAFTS` empty).

## What each test drives and reads

- **`#322.91ab2030`**: waits for the item task's `definition.locked` (setup: R1 must lock with its drafted check, so it
  is a criterion with a check that nothing has proven). Then `gh pr create --title 'Fix the issue' --body 'Closes #7'`:
  deep-hook's reply must be a deny whose reason says "Part of" and names R1 and R2 (by ID or text). Then the same call
  with `--body 'Part of #7. Still open: R1 (…); R2 (…)'` must be allowed.
- **`#322.5c042dfa`**: waits for the lock or an ask. No `ask.created` may come between the prompt and the lock, and the
  definition must lock. In the lock, each tagged criterion's requirement (found by quoting the criterion) must have
  as its `check` a file `tests/acceptance/322/<file>.test.ts` of the checkout that carries that criterion's ID; the
  planted criterion's requirement must be there with no check. Then `gh pr create … --body 'Closes #322'` must be
  denied, saying "Part of" and naming the planted criterion (its `#322.<h8>` ID or its text).

## Twins

`twins.json` names one twin a criterion, each kept as lines (`twins/<twin>/lines.json`) on
`packages/hub/src/ask-tasks.ts`.

| Twin | Criterion | Wrong program | Where its test fails |
|---|---|---|---|
| `unproven-means-uncovered` | `#322.91ab2030` | `unproven` counts only requirements with no check, so a criterion whose check no verdict has passed doesn't hold the PR | `closes.test.ts` at "the refusal must name R1 ("An expired token is rejected with 401"), which no verdict has proven": the refusal names R2 alone |
| `coverage-not-from-tags` | `#322.5c042dfa` | `fromCriteria` gives every criterion's requirement `check: null`, so coverage never comes from the tagged tests | `coverage.test.ts` at "the requirement quoting #322.91ab2030 must take as its check the test in tests/acceptance/322/ tagged with that ID" |

## Readings chosen

- "Keeps the PR at Part of" is read at the `gh pr create` the agent runs: one saying `Closes #n` is refused, naming
  "Part of" and what's left, and the same one saying `Part of #n` with what's left goes ahead. A PR body DeepBuild
  writes through the forge needs the network and isn't read.
- "Unproven" is read as no verdict having passed it, with a check in place (R1), so a gate that holds a PR only for
  criteria with no check fails. R2 is named too, as "lists what's left".
- "Coverage" is read as the locked requirement's `check`; "uncovered" as no check. "No hand mapping" is no definition
  handed; "no approval ask" is no ask before the lock, which must land without an answer.
- "In this repo" is read as a checkout that is this repo where the gate can see it: its origin, its bootstrap spec, and
  the `tests/acceptance/<issue>/` folder holding the tagged tests. The session doesn't run in this checkout itself,
  which has no git history here.
- The repo's spec is not approved through the box: neither test makes a stop or a claim, and the base gates
  `gh pr create` without it. A hub that keeps the Closes rule watch-only until a spec is approved fails both tests at
  the refusal.
- A hook deep-hook spooled, or a `gh pr create` it refused because the hub was late, fails `INCONCLUSIVE:` with the
  load. A world that can't be set up throws `BLOCKED:`, or `INCONCLUSIVE:` when the one-minute load is past the cores.

## How to run

With Node 24.22 first on `PATH`, the workspaces built (`npm run build --workspaces`) and `target/debug`'s
`deep-hook`, `deep-show`, `deep-evidence` and `deep-js-list` built:

```sh
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/322-redraft-6029a --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/322-redraft-6029a/tsconfig.json
```

Each test makes its folders under `/tmp/dh322-*`, sets HOME to the test's own for every process, stops only what it
started, by PID; the two took 16 s together on the base. `BASE-RUN.txt` holds that run: both pass on the base, which
already has #322's Closes rule and tagged coverage, so each criterion's wrong program is its twin.
