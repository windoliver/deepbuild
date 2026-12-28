# Acceptance tests for #28: pinning, carried results and verdict rows

Drafted blind at base commit `cc45e8cc9a` (origin/main), from:

- issue #28's body (its `- [ ]` acceptance criteria), not its comments;
- AGENTS.md; docs/technical-design.md's How runs become one of five verdicts (through Known failures are waivers),
  Evidence (retention), One event log (the `claims` and `verdicts` projections, `verdict.made`, `verdict.stale`),
  and How we know version 0 works;
- the public entries `packages/verdicts/src/index.ts` and `types.ts`, `@deepbuild/record` (`openRecord`,
  `RecordStore`);
- tests/acceptance/28/'s `helpers.ts`, `reference.ts`, `tsconfig.json` and its README's two sections "The surface
  under test" and "The rule table the tests and the reference hold";
- for twins only, `packages/verdicts/src/engine.ts` and `packages/record/src/projections.ts` at the base, to find the
  lines each wrong program replaces. Expected values come from the issue and the design.

Every test is in `carry.test.ts`. Record tests open a record in a fresh temporary folder and remove it after.

| Criterion | Test (describe › it) | Twin | What the twin breaks |
|---|---|---|---|
| `#28.db9d8e6e` | A new commit makes the old verdict stale › a verdict at one commit reads stale on the next commit, and verdict.stale lands in the record | `stale-never` | `staleReason` never names a new commit, so `markStale` appends nothing |
| `#28.01fda197` | a changed path no declared input covers reruns every check… › scripts/build.sh reruns A and B; src/a.ts reruns A and keeps B | `declared-only-path`, `no-carry`, `inputs-ignored` | changed paths match only declared inputs (`scripts/build.sh` reruns nothing); nothing carries (B reruns); a declared input's change carries anyway (A keeps its result) |
| `#28.a1f0d956` | a fixture a test check read on its last run is one of its inputs › reruns C and T; FAIL naming T | `declared-only-reads` | a run's recorded reads are ignored, so only C reruns and T's old PASS carries |
| `#28.b89748ce` | an INCONCLUSIVE check carries as INCONCLUSIVE… › INCONCLUSIVE on the parent and stays so with no new run; runs again on an input change | `no-carry`, `inputs-ignored` | no result carries, so the flaky check runs again; or a change to a declared input still carries it |
| `#28.4ed2e64e` | a PASS never carries across tool versions or the environment profile › Node 20 vs 22; viewport 1280×720 vs 1440×900 | `commit-and-digest` | a run counts by commit and check digest alone |
| `#28.2ec89f99` | a result whose evidence retention removed never carries… › reruns A, FAIL; the old claim's verdict row, its recorded runs and its verdict record hash unchanged | `carry-removed-evidence`, `runs-rewritten`, `fail-to-old-claim` | a run whose evidence is gone still counts and carries; or the runs projection hands the old claim's run of A to the new claim when the new run starts; or the engine names its verdict after the claim of a run carried from another commit, so the new FAIL is added to the old claim |
| `#28.66edef46` | each requirement outcome lists the runs it counted by handle… › B's run at C listed on D; the reference recomputes D's claim, requirement and check outcomes and counted runs from exactly the listed runs; verdict.made carries the list | `counted-on-commit-only`, `no-carry` | the requirement lists only runs made on D; or nothing carries at all |
| `#28.7241672d` | a verdict that rises adds a row… › BLOCKED on a missing secret, then FAIL | `verdict-row-in-place` | the verdicts projection keys rows by claim, so the FAIL rewrites the BLOCKED row |

`#28.2ec89f99`'s two named wrong engines are both planted: `carry-removed-evidence` carries A's result to D, and
`fail-to-old-claim` adds the new FAIL to the old claim, by taking the verdict's `claim` from a run carried from
another commit, which on D is the old claim's run. Its "verdict record hash unchanged" is asserted by recomputing
`verdictHash` of the old verdict from its runs as the record holds them (claim, check, commit and outcome read back
from the `runs` projection), before and after the new claim; its row and its runs rows are also compared column for
column.
