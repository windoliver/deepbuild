# #28: known failures, send-backs and inheritance

Blind acceptance tests for six criteria of issue #28 (Verdict engine). Base commit: `cc45e8cc9a` (origin/main).

Read: the issue body, AGENTS.md, docs/technical-design.md (How runs become one of five verdicts, through Known
failures are waivers; What done means, fixed at the start, its At the claim bullet on inheritance), the public
entry `packages/verdicts/src/index.ts`, and from `tests/acceptance/28/` `helpers.ts`, `tsconfig.json` and the
README's two sections The surface under test and The rule table. The engine's sources were read only to place
the twins' lines.

The tests call `verdict` from the public entry and build claims with `tests/acceptance/28/helpers.ts`. Every
check is given `state: 'ended'` and three real runs, so the run-count rules never decide these cases. Waivers are
approved by `you`, never the claimant.

| Criterion | Test titles (`describe` › `it`) | Twins: what each breaks |
|---|---|---|
| #28.faddc9db | `waivers.test.ts` › a different error than the accepted one still fails: the accepted error is not a FAIL; a wholly different error fails; an error that starts with the accepted text but goes on fails; a near miss in one digit fails | `any-error-waived`: a live waiver of the check accepts any error. `prefix-error-waived`: a waiver accepts any error that starts with its text. `waivers-ignored`: no waiver ever applies, so the accepted error fails |
| #28.390eb245 | `waivers.test.ts` › a known failure past its expiry date fails again: before its end date not a FAIL, waived runs stay counted; past its end date fails; ended a millisecond ago fails; a condition waiver holds until the condition is met | `waiver-never-expires`: end dates and conditions are ignored. `waiver-condition-ignored`: a waiver ending on a condition never ends. `waivers-ignored`: no waiver ever applies |
| #28.edc29d93 | `causes.test.ts` › three failures with one cause make one send-back: three checks, one change, one send-back naming all three; three tests of one check, one send-back; a fourth failure from another cause makes two | `send-back-per-check`: send-backs keyed by cause and check. `send-back-per-test`: keyed by cause and failing test |
| #28.798e9bff | `causes.test.ts` › a fix check proven to fail on the base that still fails is FAIL: FAIL with its smallest failing case; with `npm test` red on the base for another cause, still FAIL, one inherited fix task, not in the send-back | `fix-check-inherits`: a fix check whose base failed is inherited, so it is BLOCKED. `inherited-joins-send-back`: inherited failures go to the send-back instead of a fix task |
| #28.6774a7c4 | `causes.test.ts` › on a red main a claim whose only failures are inherited is BLOCKED: two checks, two causes, BLOCKED, two fix tasks, no send-back | `never-inherited`: only fix checks inherit, so the claim is FAIL. `fix-task-per-test`: one fix task per failing test, three instead of two |
| #28.dc28526f | `causes.test.ts` › inheritance is judged per test: tax and coupon fail, FAIL naming the coupon test; only the tax test fails, BLOCKED as inherited | `inheritance-per-check`: a check is inherited when any of its failed tests failed on the base. `never-inherited`: only fix checks inherit, so the tax-only claim is FAIL |

Each twin is a `lines.json` against `packages/verdicts/src/engine.ts`; every `find` line occurs once there at
the base, and each twinned copy of `packages/verdicts/src` type-checks under the repo tsconfig. Each twin makes
its criterion's test fail on an `expect` of a value.

Not run here: vitest and the twin runs. They run later on another machine.
