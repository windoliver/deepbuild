# #28 blind tests: precedence, the reference, coverage, pending and open items

Base commit: `cc45e8cc9a` (origin/main). Written blind: from issue #28's body, AGENTS.md, docs/technical-design.md
(How runs become one of five verdicts through Known failures are waivers; What done means; An agent says it's done;
Evidence; the primitives Check, Verdict, Claim, Definition of done, Event; One event log; How we know version 0 works),
docs/canvas-primitives.md (Requirement outcome), the public entry `packages/verdicts/src/index.ts` and `types.ts`, and,
read-only, `tests/acceptance/28/` `helpers.ts`, `generate.ts`, `reference.ts` and its README's sections "The surface
under test" and "The rule table the tests and the reference hold". `packages/verdicts/src/engine.ts` was read only to
place the twins' lines; no expected value comes from it.

Tests import the engine through its public entry only. `rows.ts` holds one claim fragment per row of the rule table.

## Criteria to tests to twins

| Criterion | Test titles | Twins (all edit `packages/verdicts/src/engine.ts`) |
|---|---|---|
| `#28.b0349b5a` | precedence.test.ts: each representative check alone; every ordered pair of results; 500 seeded claims of one to five checks | `invalid-below-blocked`: ranks BLOCKED above INVALID. `pending-below-pass`: ranks pending below PASS |
| `#28.cbcffc85` | precedence.test.ts: inherited beside failed-every-run is FAIL; missing secret beside ran-nothing is INVALID; each of the 39 rule rows in rows.ts alone, and no check alone; every pair of rows | `first-match`: the first rule that matches in the design's listed order (BLOCKED, INVALID, FAIL, ...) wins, so both named claims read BLOCKED. `outside-code-inconclusive`: evidence missing outside the code reads INCONCLUSIVE. `cant-fail-ignored`: a masked check can pass. `answer-fail-low`: a person's FAIL answer reads INCONCLUSIVE, below BLOCKED. `never-started-inconclusive`: a never-started check reads INCONCLUSIVE. `first-record-counts`: of two differing records of one run, the first counts. `contract-silent-dropped`: a contract report INVALID with no reasons counts as a pass. `digestless-evidence-passes`: captured evidence with no digest supports a PASS. `unreported-contract-passes`: a contract check's run with no contract report counts as a pass |
| `#28.1c4182c2` | reference.test.ts: engine equals reference on 10,000 seeds; one of five or pending, order and duplicates change nothing; never PASS on the listed conditions; never-started is pending; landing (ended, or with a landed run) only raises; the claim is the highest of its parts; a result always carries when nothing changed; a counted run never carries across a key or input change; open item IDs | `pending-below-pass` (the criterion's own); `commit-only`: a run on the claim's commit counts whatever its digest, environment and tools. `duplicates-conflict`: a record sent twice reads as two differing records. `running-inconclusive`: a running check reads INCONCLUSIVE, so landing can lower the claim. `unnormalized-id`: open item IDs hash the raw text. `first-match`, `never-started-ran-nothing` (the design's planted engines). `no-carry`: only runs on the claim's commit count. `carry-on-changed-inputs`: a result carries whatever its commit's change touched |
| `#28.00fc2dfd` | claims.test.ts: own-only cover isn't PASS, an approved check beside it passes; a claim with no requirements and only own passing checks isn't PASS; 2,000 generated claims made all-own | `own-counts`: the own-only rule never applies, so the agent's own check is cover. `own-claim-counts`: the claim-level own-only rule for a claim with no requirements never applies |
| `#28.0b39593a` | claims.test.ts: no check selected is INVALID naming each requirement; an uncovered requirement is INVALID naming it; own-only cover is INCONCLUSIVE with one ask for that check | `uncovered-passes`: an uncovered requirement is PASS. `own-as-uncovered`: an own check isn't cover, so own-only reads INVALID. `no-check-passes`: neither the claim nor an uncovered requirement is INVALID with no check |
| `#28.6f754702` | claims.test.ts: unit test and journey is PASS; unit test alone is INVALID naming journey | `depth-ignored`: any depth covers any requirement. `shallowest-decides`: one shallower covering check leaves the requirement uncovered |
| `#28.1f3f96bd` | claims.test.ts: failing unit check beside running journey is FAIL with a send-back; passing unit check leaves it pending with no INCONCLUSIVE or open item; missing secret beside a waiting person requirement and a model-oracle (taste) requirement is BLOCKED with one unblock ask and no taste ask | `wait-for-pending`: the claim is pending while anything is. `running-inconclusive`: a running check reads INCONCLUSIVE. `taste-asked-while-blocked`: the taste ask is raised unless the covering checks failed |
| `#28.885caac1` | claims.test.ts: journey never started for a newer claim leaves pending and stale; journey never started after a failed reproduction check leaves FAIL naming it, no INVALID | `never-started-ran-nothing` (named): reads it as INVALID. `leave-out-never-started` (named): drops it, so the claim passes |
| `#28.5f6744e1` | claims.test.ts: one open item naming the secret; raised again by a later run and in other case and spacing it is one ID; a flaky item's needs_you is false with no ask | `item-names-run`: the item's words name the run, so a later run raises a second record. `flaky-needs-you`: every item reaches Needs you. `closes-names-nothing`: the missing item's closes_with names no secret |

The 2,000-claim test in claims.test.ts (line 23) skips claims with no check or whose requirements are all person-oracle:
your answers, not checks, cover those, so "covered only by its own agent's checks" doesn't describe them.

## Not testable at the public entry

- `#28.1f3f96bd`'s "sent back inside the hold": the hold's timing is the hub's; the test asserts the verdict is FAIL,
  not pending, and carries the send-back while the journey runs, which is what the engine decides.
- `#28.5f6744e1`'s "one record": `recordVerdict` writes no open items, so "one record" is tested as one open item ID
  (the design: "the same item raised twice is one record" through its ID).
- `#28.cbcffc85`, rules of How runs become one of five verdicts with no row, and why:
  - waivers (known failures): no row carries a waiver; the waiver rules are proven in the 28-ids-waivers folder, under `#28.faddc9db` and `#28.390eb245`.
  - evidence `not_requested`: Evidence states lists four states and says "evidence missing for a cause outside the code makes the claim BLOCKED, and any other gap makes it INCONCLUSIVE". These tests read "Only captured, complete evidence supports PASS" as a rule about the slots a check requests: a slot nobody requested is not evidence the PASS rests on, and not a gap, so it neither supports nor withholds a PASS. The design states no verdict for it, so it has no row.
  - `fails_sometimes` bases, `base: {release}`, the default-branch rerun, held-out variants and `needs_host`, silencing directives, report controls and machine-checked proofs: the public input has no field for them.
  - traced programs: a run the tracers can't see into is `uncounted`, naming what they can't see in `uncounted_because`. The "uncounted only" row covers only an uncounted run that gives no reason. A traced run that names what the tracers can't see has no row: with `uncounted_because` set and no counted run, the base engine reads the check INCONCLUSIVE, while the design says the check "stands as it was". It is left open with the engine change under #28.
  - a skipped step counts as INVALID (Check health): a run records no skipped steps, only `tests_run`, so only the zero-tests form has a row.
  - a fix's base run that overran counts as failing on the base only when the check names that deadline as its assertion: `BaseResult` holds no overrun.
  - quarantine (Known failures are waivers): the input has no quarantine field.
  - an approved check whose recorded read files the claim's diff changes counts as the agent's own (Whose checks count): `ClaimInput.changes` holds changed paths only from the commits runs name to the claim's commit, with no merge base marked, so the claim's own diff isn't in the input.
  - a contract compared count below an output's size and a twin that passes: `runContract` reports them as a contract INVALID, which the contract rows hold.
  - the late-read withdrawal, carry from a parent's INCONCLUSIVE and reruns: they set which runs count, not a row's result (selectReruns and carry).
  - crashes of a runner: `conductRun` makes the run stopped, which the stopped row holds.
  - a claim no check covers can't pass (the pseudocode's "no check, not even the agent's own, covers the claim", and Coverage, claim by claim): no row tests a claim with no requirements whose checks cover nothing and one of whose checks isn't the agent's own and passes, because the base engine reads that claim PASS and such a test would fail there. It is left open for an engine change under #28. When every check is the agent's own, the base engine reads such a claim INCONCLUSIVE, which claims.test.ts asserts as not PASS.
- `#28.cbcffc85`: the design section states no `min_tests` rule (that comes from #2218), so it has no row here. The model-check row's INCONCLUSIVE comes from `ClaimCheck.oracle` in types.ts (a model's check can fail a requirement, never pass one alone) and the review's statement of the rule.
- `#28.1c4182c2`'s Lean model is outside the public entry and is not tested here.
