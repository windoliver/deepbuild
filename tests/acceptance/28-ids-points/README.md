# #28 acceptance: where a FAIL points, and numeric contracts

Blind draft from the issue, the design and the base commit `cc45e8cc9a` (origin/main). Read: `gh issue view 28`
(body), AGENTS.md, docs/technical-design.md (How runs become one of five verdicts, Numeric contracts, Where, not
just what, Failing on an assertion, Wrong programs, Dogfooding), docs/canvas-primitives.md (Requirement outcome),
the public entry `packages/verdicts/src/index.ts` and `types.ts`, and from `tests/acceptance/28/` only
`helpers.ts`, `tsconfig.json` and the README's sections "The surface under test" and "The rule table the tests and
the reference hold". The engine's sources were read only to place the twins' lines.

The tests import only the public entry and `../28/helpers.ts`.

| Criterion | Test titles | Twins | What each twin breaks |
|---|---|---|---|
| #28.7ee1bbb6 | `#28.7ee1bbb6 a FAIL names …` › `names every stack frame of the failure by file and line`; › `names the first step that differs from the newest PASS, not an older one` | `innermost-frame-only` | `points_to.frames` keeps only the innermost frame, so `src/cart.ts:17` and `tests/total.test.ts:9` go unnamed |
| | | `oldest-pass-steps` | the journey is compared with its oldest PASS, so it names `cart`, not `pay` |
| #28.0b5386ef | `#28.0b5386ef a numeric contract …` › `fails the FP16 twin at assert_close with atol 1e-3 and counts`; › `passes the twin with atol 1e-2 and is INVALID naming 4e-3`; › `leaves a requirement about computed numbers INVALID when only a shape and finiteness check covers it` | `twin-never-run` | `runContract` never runs the twin and takes it as failed, so `atol: 1e-2` counts instead of INVALID |
| | | `shape-check-covers` | a check with no contract covers a `numbers` requirement, so the shape check makes it PASS |

The fixture: the FP32 answer `y = [0, 0.25, 0.5, 1]`; the precision twin (the reference accumulating in FP16)
`[0.004, 0.25, 0.5, 1.0009765625]`, whose largest error is 4e-3. With `atol: 1e-3, rtol: 1e-3` the twin fails
`assert_close` at element 0; with `atol: 1e-2` every element passes.

Each twin fails its test at an `expect(...)` on a value, never on a thrown error.
