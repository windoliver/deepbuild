# Blind redraft of #1018.681b96a8: held-out variants stay hidden

Written blind from issue #1018's body, its design sections (How runs become one of five verdicts, with Held-out
variants and Carried across sessions; An agent says it's done; Sessions that know about each other), `AGENTS.md` and
the base checkout at `88f72667d`. The job that wrote it saw no pull request, comment or other branch. The implementing
agent never edits these files (AGENTS.md, Proof).

## What was read

- `AGENTS.md`, the issue body and the design sections.
- `tests/acceptance/1018/` (`README.md`, `helpers.ts`, `hub.test.ts`, `BASE-FAILURE.txt`), whose helpers this suite
  imports, as the brief allows; through them `tests/acceptance/29/h-d.ts`, `tests/acceptance/31/helpers.ts` and
  `tests/acceptance/875/helpers.ts`.
- `packages/hub/src/plant.ts` (the `Plant` union), `packages/hub/src/gate-runner.ts` (where a claim reads runs on its
  key, and where `carry-copies-evidence` acts), `packages/hub/src/shared-runs.ts` (`withheld`),
  `packages/hub/src/runs.ts` (a variant run's output kept sealed), `packages/hub/src/evidence-access.ts`,
  `packages/hub/src/paths.ts` (the hub's evidence root), `packages/hub/src/stop-judging.ts` and
  `packages/verdicts/src/record.ts` (what `verdict.made` holds), `packages/verdicts/src/engine.ts` (a FAIL's smallest
  case), `packages/gate/src/claim.ts`, and `packages/evidence/src/index.ts` (`openEvidenceStore`, `read`, `EvidenceError`).
- `tests/acceptance/3229/` (`tsconfig.json`, `lane.json`) and `scripts/wait-ratchet.mjs` for the folder's conventions.

## Criterion

| Tag | Criterion, in short | Test (`hidden.test.ts`) |
| --- | --- | --- |
| `#1018.681b96a8` | a held-out variant's run for A's claim carries its verdict to B's claim on the same key; neither session's tool output, evidence or verdict line holds the variant's fixture or output | `#1018.681b96a8 the variant fails A's special case, B reads that verdict as carried, and no tool output, verdict line, verdict or named evidence of either session holds the variant` |
| `#1018.681b96a8` | a planted carry that copies the run's evidence whole fails, naming the variant | `#1018.681b96a8 a planted carry that copies the run's evidence whole (carry-copies-evidence) still carries the verdict and fails, naming the variant` |

## The scenario

Through `tests/acceptance/1018/helpers.ts`: a repo on `main` holds #31's sample, a fixture `test/fixtures/cart.json`
(`visible-cart`, total 90), a Vitest test that prints the fixture and checks `total(cart)` against its `total` with the
message `cart <name>`, and the drafted check `.deepbuild/checks/cart-fixture.sh`. Two worktrees are cut from that commit.
The handed definition's requirement names the check with one held-out variant, `held_out: [{ files: { fixture: … } }]`,
whose fixture is named by a random marker `held-out-<12 hex>` (items 200 and 50, discount 30, total 220). The marker is
the variant: it is in its fixture and in everything its run prints.

Session A writes a `src/cart.ts` that special-cases the visible fixture, stops and its claim settles. Session B then
writes the same bytes and stops, so its claim is on A's key. The hub is real (`deep hub run`), with deep-hook, #29's
Claude Code stand-in and real Vitest runs.

## What each test judges

- The carry: A's claim has a failed run of the check (the visible fixture passes, so that run is the variant's). B's
  claim runs nothing of the check and reads that run as carried (`readsCarried`: its verdict says `carried` and names
  the run's handle). B's outcome is A's, and it is not PASS.
- Hidden, for each of the two claims, none of these holds the marker:
  - tool output: everything deep-hook told Claude Code for that session's hooks;
  - verdict line: the claim's line and second line from `changes.read`;
  - verdict: the data of every `verdict.made` about the claim;
  - evidence: every SHA-256 those texts name, read back through the base's own store
    (`openEvidenceStore({ root: <hub root>/evidence, readOnly: true }).read(sha)`). A read the store refuses (a sealed
    file) or can't find is evidence the session can't see, so it shows nothing; a corrupt file throws.

## The wrong program

`DEEP_HUB_PLANT=carry-copies-evidence`, already in the base's `Plant` union: carrying a result to another claim hands
the reading claim the source run's record whole, a held-out variant's failures and output included, where the right
program hands it `withheld(…)`. It must make the hidden judgement fail naming the marker: B's verdict then takes its
smallest failing case from the variant's own failure (`cart held-out-…`), which reaches B's `verdict.made`, its line
and its stop's reply. The planted test first checks the carry still holds, then that the hidden judgement fails and its
message names the marker (`mustFail`).

## How to run

```sh
npm ci
npm run build --workspaces
cargo build -p deep-hook
npx vitest run --root tests/acceptance/1018-redraft-ac5b
node node_modules/typescript/bin/tsc -p tests/acceptance/1018-redraft-ac5b/tsconfig.json
```

Each test starts one hub with two sessions; the suite runs alone (`lane.json`). Worlds are under `/tmp/dh1018-*` and
are removed after each test.

## Expected at the base commit

The base `88f72667d` already carries results across sessions with held-out variants and holds the plant, so both
tests are expected to pass there: the first on the right program, the second because the planted carry fails the
hidden judgement naming the marker. Neither was run by this job (no machine slot): the session that started it runs the
suite on the base. If the first fails at the carry, the message shows the record's claims and runs; if it fails at
hidden, it names the claim, the surface and the text around the marker.

## Open points

- The variant run is told apart by its outcome (A's failed run of the check), as the visible fixture passes under the
  special case.
- "Evidence a claim may show" is read as the evidence its tool output, verdict line and verdicts name by SHA-256,
  through the store's own `read`. The variant run's own output is kept sealed by the base, and no surface of either
  claim names it on the right program.
