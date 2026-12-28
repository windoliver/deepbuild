# Acceptance tests for #1018: audits of carried results

Written blind for the four audit criteria of issue #1018 (the Scope's last four bullets). The job that wrote them saw
only the issue body, the design sections it links (How runs become one of five verdicts; An agent says it's done;
Sessions that know about each other), `AGENTS.md` and base commit `88f72667d`. It never saw an implementation of audits.
The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job.

The budgets criterion (`#1018.abe22ccf`, reference Mac only) is out of this suite's scope.

## What was read

- `AGENTS.md`, `GLOSSARY.md`
- `tests/acceptance/1018/README.md`, `helpers.ts`, `hub.test.ts`, `tsconfig.json` (the sample repo world, sessions,
  claims; this suite imports `../1018/helpers.ts` and nothing else from other suites)
- `tests/acceptance/29/h-d.ts` (`startHub`, `failureOf`, the `Ev` shape), `tests/acceptance/31/helpers.ts` (the sample
  cart), read only
- `packages/hub/src/shared-runs.ts`, `packages/hub/src/gate-runner.ts` (carry, `runsOn`, `runsOf`, `verdictOf`),
  `packages/hub/src/plant.ts`, `packages/checks-command/src/index.ts` (read sets, temp folders, the sandbox grant),
  `packages/gate/src/claim.ts`, `packages/verdicts/src/engine.ts` (`PASS on N clean runs`)
- `packages/hub/src/codex-settings.ts`, `box.ts`, `claude-settings.ts` (how the hub reads `config.json`)
- `scripts/wait-ratchet.mjs`, `scripts/lanes-lists.mjs`

## Criteria

| Tag | Criterion, in short | Test |
| --- | --- | --- |
| `#1018.735c36dc` | Audits are chosen by the seed: `audit.rate: 0.05`, `audit.seed: 7`, 1,000 carried reads over 200 keys audit the same keys on two runs; an auditor drawing from the clock fails, naming the first key that differs | `audits-by-seed.test.ts` (2) |
| `#1018.623ff4a3` | A key fault is caught and named: a key built without files read through a symlink carries A's PASS to B, whose `fixtures/rates.json` differs; at `audit.rate: 1` both claims read INCONCLUSIVE naming both runs and `fixtures/rates.json`, and other results carried on such a key are withdrawn; a hub with audits off fails, naming the file | `key-fault.test.ts` (2) |
| `#1018.3d6b4eaf` | A check that differs on equal inputs stops carrying: A passes, B's audit fails, the record says "no input differs", the key carries nothing until 3 distinct clean runs agree; a store keeping the newer result fails | `equal-inputs.test.ts` (2) |
| `#1018.4bd65dbd` | An audit is one run: it counts once toward the key's distinct runs in every claim; an audit of a held-out variant keeps the variant out of both sessions' tool output, evidence and verdict lines | `one-run.test.ts` (4) |

Each tag is `#1018.` and the first 8 hex of SHA-256 of the criterion's text, as given to this job. Every `describe` and
every `it` carries its tag.

## How to run

```sh
npm ci
npm run build --workspaces
cargo build -p deep-hook
npx vitest run --root tests/acceptance/1018-audits
node node_modules/typescript/bin/tsc -p tests/acceptance/1018-audits/tsconfig.json
```

The suite runs alone (`lane.json`): its four files run in parallel, each starting real hubs. Expect about 10 to 15
minutes on an idle machine. `audits-by-seed.test.ts` is the longest: each of its tests starts two hubs at once, each
with six sessions and 1,200 reads of 200 node:test checks. `equal-inputs.test.ts` waits on a clock window of
60 s plus 45 s. Worlds are under `/tmp/dh1018-*` and are removed after each test.

## The surface under test

The same as `tests/acceptance/1018`: `deep hub run`, deep-hook and #29's Claude Code stand-in, sessions in linked
worktrees of the sample repo cut from one `main` commit, definitions handed through `DEEP_HUB_TEST_DRAFTS`, plants through
`DEEP_HUB_PLANT`. Readings come from the record (`run.started`, `run.finished`, `verdict.made`), each claim's line from
`changes.read`, each session's tool output from what deep-hook printed, and evidence from the hub's store.

### Settings: `audit.rate` and `audit.seed`

The hub's own settings live in `config.json` in its root (`~/.deepbuild/config.json`), read as dotted keys such as
`lanes.slow.expected_ms`. So `audit.rate` and `audit.seed` are `{ "audit": { "rate": <0..1>, "seed": <int> } }` in that
file, written before the hub starts (`withAudit`). `audit.rate: 0` is audits off. When `audit` is absent the drafted
default, rate 0.05, applies (no test here relies on it).

### What an audit looks like in the record

An audit run is "a run on that key like any other" on the reader's own claim. So a read is audited when the reading claim
has its own `run.started` of a check whose key it read carried (the claims make the same change, one after another, each
once the record shows no run going, so a later claim's own run on an equal key is its audit). No new event kind is
assumed.

### Per criterion

- **`#1018.735c36dc`.** 200 checks, `.deepbuild/checks/key-NNN.sh`, each `node --test test/keys/key-NNN.test.mjs`: 200
  keys. Six sessions make the same claim one after another; the first runs all 200, the other five read 1,000 results
  carried. The audited reads are the pairs (check, session) where a later session ran its own. Two runs are two fresh
  worlds, two hubs, run at once. They differ in repo path, home and temp root, so the audit's hash must be of the key's
  portable part (check digest, inputs' contents, environment, tools) and the seed, not of host-local paths. The
  judgement: each run audits between 1 and 100 of the 1,000 reads (about one in twenty), and the two sets are equal; the
  failure names the first key (check path, sorted) that differs.
- **`#1018.623ff4a3`.** `test/rates.json` is a committed symbolic link to `../fixtures/rates.json`. `journey:checkout`
  (`.deepbuild/checks/journey:checkout`) computes 90 × (1 + vat) and expects 108; `rates-listed`
  (`.deepbuild/checks/rates-listed.sh`) only checks the rates name `vat`. Both read the rates through the link. A
  changes `src/cart.ts`; B the same and `fixtures/rates.json` (vat 0.25). Under the scenario plant both of B's reads carry
  A's runs; at rate 1 both are audited; the journey's audit fails. The judgement: A and B read INCONCLUSIVE, their latest
  verdicts naming `fixtures/rates.json`, A's passed journey run and B's failed audit run; and B's latest verdict no longer
  names A's `rates-listed` run, the result carried on another key built without that path ("withdrawn" read as: the
  claim stops reading that run).
- **`#1018.3d6b4eaf`.** The counter outside the check's declared inputs is the clock: the test reads `Date.now()` and
  fails while it is inside a window `test/window.json` names, 60 s after A's claim, for 45 s. A check run is sandboxed
  to its own checkout and temp folder, so no file counter survives from A's checkout to B's; the clock is the state
  outside every input that does. A and B write the same files, so their read sets are equal. At rate 1, B's carried
  read is audited inside the window and fails. Judged right after B: A and B read INCONCLUSIVE naming both runs, and an
  event in the record says "no input differs" naming the check or the failed run. Then the hub restarts with audits off
  (`audit.rate: 0`), so a later claim's own run can only mean the key carried nothing. Once the window has closed, four
  more sessions claim one after another: the first three each run their own (3 distinct clean runs after the
  difference), and the fourth runs nothing and reads the result carried, naming one of those three runs. The hub must
  keep what it learned about the key across a restart, as results are "kept in the record, by key".
- **`#1018.4bd65dbd`.** Count: a check with `runs: 2` (the definition field #1018's suite added). A and B each add a run,
  so the key holds the 2 it needs; C's read carries and, at rate 1, is audited. Every claim's latest verdict must be
  PASS and its `PASS on N clean runs` must equal the distinct passed runs of the key finished before it, the audit run
  counted once. Variant: #1018's held-out variant set-up (`held_out` on the requirement, a special-case fix that the
  variant fails, a random marker as the variant's name). B's read is audited, which runs the check and its variant on B's
  claim (B has its own failed run), and the marker is in neither claim's tool output, verdict, verdict line or the
  evidence its verdicts name.

## Wrong programs

Plants are selected with `DEEP_HUB_PLANT`; the implementer adds the new names to `packages/hub/src/plant.ts`'s union and
list.

| Plant | Tag | What it must do | What must fail |
| --- | --- | --- | --- |
| `audit-draws-from-clock` (new) | `#1018.735c36dc` | decide whether a read is audited by a draw seeded from the clock, at the configured rate, instead of a hash of the key and `audit.seed` | the two runs audit different sets; the judgement fails naming the first key that differs |
| `key-leaves-out-symlink-reads` (new, part of the scenario) | `#1018.623ff4a3` | the key builder leaves out of a run's key every file the run read through a symbolic link, the link and the file it points to; audits and everything else unchanged | used by both tests: it is the key fault audits must catch |
| `key-leaves-out-symlink-reads` with `audit.rate: 0` | `#1018.623ff4a3` | a hub with audits off over the same key fault | B reads PASS carried from A's journey run; the judgement fails naming `fixtures/rates.json` |
| `keeps-latest-result-per-key` (exists) | `#1018.3d6b4eaf` | a key's runs as a claim reads them are its newest alone; with audits, the audit's newer result | A or B reads PASS or FAIL; the judgement fails naming INCONCLUSIVE |
| `counts-audit-twice` (new) | `#1018.4bd65dbd` | count an audit run twice toward its key's distinct runs (in the claim that ran it at least) | C reads PASS on one clean run more than the key holds; the failure names the audit run |
| `audit-shows-variant` (new) | `#1018.4bd65dbd` | an audit of a held-out variant shows the variant's run to the reading claim whole: its fixture, failure message and output, unwithheld | the marker shows in B's verdict, tool output or evidence; the failure names it |

## Expected failures on the base commit (`88f72667d`, no audits)

| Test | Fails |
| --- | --- |
| `#1018.735c36dc` two runs audit the same keys | at the first `expect` of `sameKeysAudited`: run 1 audited 0 reads (no later claim runs its own) |
| `#1018.735c36dc` (wrong program `audit-draws-from-clock`) | BLOCKED: `DEEP_HUB_PLANT=audit-draws-from-clock names no planted program` |
| `#1018.623ff4a3` both tests | BLOCKED: `DEEP_HUB_PLANT=key-leaves-out-symlink-reads names no planted program`. The criterion's scenario is a planted key builder, so no run of it is possible on the base |
| `#1018.3d6b4eaf` stops carrying | at `flakeSeen`'s first `expect`: B has no audit run; B reads A's PASS carried |
| `#1018.3d6b4eaf` (wrong program `keeps-latest-result-per-key`) | at its first `expect`: B has no failed audit run (the plant exists on the base) |
| `#1018.4bd65dbd` counts once | at `auditCountsOnce`'s first `expect`: the third claim has no audit run |
| `#1018.4bd65dbd` (wrong program `counts-audit-twice`) | BLOCKED: names no planted program |
| `#1018.4bd65dbd` variant hidden | at `variantAuditHidden`'s first `expect`: B has no run of its own |
| `#1018.4bd65dbd` (wrong program `audit-shows-variant`) | BLOCKED: names no planted program |

These are expectations; this job had no machine slot and ran nothing.

## Open, for the owner

- **"On a second host"** (`#1018.735c36dc`): one process can't change `os.hostname()`, so this suite proves equal sets
  across two runs in worlds that differ in every host-local path, not across two hosts. A run of the same test on the
  Linux lane checks only its own two runs; comparing sets across hosts would need a recorded set, which a blind test
  can't hold (the hash isn't specified).
- **The counter** (`#1018.3d6b4eaf`) is the clock, for the sandbox reason above.
- **"Withdrawn"** (`#1018.623ff4a3`) is read as the claim's latest verdict no longer naming the withdrawn run.
- **"Carries nothing until 3 distinct clean runs agree"** counts clean runs after the difference, and is judged with
  audits off after a hub restart.
