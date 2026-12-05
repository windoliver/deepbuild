# Acceptance tests for #1121's amended criteria: the 313 and 1334 suites on the Linux dev machine and the reference Mac

I drafted these tests blind from the issue body of #1121 (its amended wording of 2026-12-04), the design section it
links (`docs/parallel-proof.md`, Placement, printed by `node scripts/design-section.mjs --issue 1121`), AGENTS.md and
the base `be1bd3f6a`. They cover three of the issue's criteria only. The other criteria of #1121 are not tested here.

At the base I read `scripts/lanes-lists.mjs` (`byHand`), `scripts/lanes.mjs` (how the node files run, with
`scripts/proof-reporter.mjs`), `scripts/proof-reporter.mjs`, `scripts/benchmark.mjs` (`references`, the reference
Macs), the 313, 313-redraft-2560 and 1334 folders' test titles and READMEs, and `tests/acceptance/1832/README.md` for
the line form of the twins.

Run them with Node 24 from the repository root, after the build main's lanes do first (`npm ci`,
`npm run build --workspaces --if-present`, and the cargo build the 1334 suites' hubs and deep-hook need):

```sh
node --test tests/acceptance/1121-amended/suites313.test.mjs tests/acceptance/1121-amended/suites1334.test.mjs
```

Each test starts one child run of whole suites, so the folder is alone (`lane.json`) and both files are slow. A child
run is bounded at 50 minutes and its test at 55; past that it fails as a hang.

## Criteria and their tests

| ID | Test | Platform | Twin | The file it edits |
|---|---|---|---|---|
| `#1121.67106686` | `suites313.test.mjs`, the Linux test | `linux` (the Linux dev machine) | `help-exits-one`: `deep-conformance --help` exits 1, so `313/packaging.test.ts`'s AC8 usage case, which 313-redraft-2560 does not redraft, fails | `packages/conformance/src/bin.ts` |
| `#1121.67106686` | `suites313.test.mjs`, the reference Mac test | a reference Mac | `help-exits-one` | `packages/conformance/src/bin.ts` |
| `#1121.e837fd7c` | `suites1334.test.mjs`, the reference Mac test | a reference Mac | `judge-skipped`: the promotion's health check stops at the hub's answer and never judges the fixture claim, so the misjudge cases' planted build is never rolled back | `packages/hub/src/promote.ts` |
| `#1121.51b03bba` | `suites1334.test.mjs`, the Linux test | `linux` | `judge-skipped`: the misjudge cases fail by their own assertion, with a message that is not INCONCLUSIVE | `packages/hub/src/promote.ts` |

A test for the other platform skips with a note that starts `INCONCLUSIVE:` and names the machine it needs. A
reference Mac is a Mac whose `sysctl -n hw.model` is one of `references` in `scripts/benchmark.mjs`; any other Mac
skips the same way.

## What the tests judge

- **`#1121.67106686`.** One `vitest run --reporter=json` over `313/generator.test.ts`, `313/packaging.test.ts` and
  both files of `313-redraft-2560/`. A case of the 313 files is redrafted when a redraft file of the same name holds a
  case with the same describe titles and its title followed by ` (redraft 2560)`; that set is read from the run's
  report, never listed here. A redrafted original's result is not judged. Every other case of the 313 files, and every
  case of the redraft files, must be `passed`: a skipped, todo or pending case fails the test. A file that reports no
  case, or a run with no case redrafted, fails it too.
- **`#1121.e837fd7c`.** The file set is computed at run time: every `.test.mjs` or `.test.js` file under
  `tests/acceptance/1334/` and the `tests/acceptance/1334-redraft-*/` folders (not their `twins/` or `fixtures/`),
  less each file `byHand` in `scripts/lanes-lists.mjs` lists, or lists a folder of. At the base that is
  `1334-redraft-1865/contract`, `crash` and `misjudge`, `1334-redraft-2565/hold`, `1334-redraft-2570/crash` and
  `misjudge`, and `1334/doctor`. The run is `node --test --test-concurrency=2` over them with
  `scripts/proof-reporter.mjs` as its reporter. Every case must pass, with no skip or todo; any failure fails the test,
  an INCONCLUSIVE one too; each file must report a case.
- **`#1121.51b03bba`.** The same files and run. A case passes, or fails by its own assertion (`testCodeFailure`)
  with a message that starts `INCONCLUSIVE`, or skips with a note that starts `INCONCLUSIVE`. A failure in a hook, a
  file that fails to load, a cancelled case, a todo, or a failure whose message is not INCONCLUSIVE fails the test. A
  describe that fails only because a case under it did is judged by its cases.

## What these tests can't check

- **"Or the Linux run is recorded as not judged by the owner's decision."** No surface the issue or the design names
  holds that record, so the Linux 313 test always judges. If the owner decides the Linux run is not judged, that
  test's reading is set aside by the owner, not by this suite.
- **"As main runs them"** is read as the criterion spells it: the file set, `--test-concurrency=2`, from the root.
  The build those suites need is not made here; without it their cases fail, and so does this test.
- **"Never fails in setup"** is read from the runner's failure type and message. A setup step a file does inside its
  own case body and reports with an INCONCLUSIVE message of its own counts as INCONCLUSIVE.
- **The twins on the other platform.** `judge-skipped` fails the Linux test only if the misjudge cases run to their
  assertion on Linux rather than reading INCONCLUSIVE first. `help-exits-one` fails each 313 test on its own platform.
- **Which machine is the Linux dev machine.** Any `linux` machine runs the Linux tests.
