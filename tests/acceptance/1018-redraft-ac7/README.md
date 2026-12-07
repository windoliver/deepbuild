# Blind redraft of #1018's audit criterion: audits are chosen by the seed

Criterion `#1018.735c36dc`, the issue line that begins "Audits are chosen by the seed": with `audit.rate: 0.05` and
`audit.seed: 7`, 1,000 carried reads over 200 keys in the sample repo audit the same keys on two runs and on a second
host. A planted auditor that draws from the clock picks another set on the second run and fails, naming the first key
that differs.

The job that wrote this saw no implementation of #1018's audits. The implementer doesn't edit these files. A dispute
goes to a blind redraft (design: Dogfooding).

## What was read

- Issue #1018's body: Scope, the audit lines, the criteria, Proof.
- `docs/technical-design.md`, as the issue links it: How runs become one of five verdicts (Pinned to a commit, Carried
  across sessions, The stack a check runs against, Run counts), An agent says it's done, Sessions that know about each other.
- `AGENTS.md`.
- At base `88f72667d`:
  - `tests/acceptance/1018/` (`README.md`, `helpers.ts`, `hub.test.ts`, `tsconfig.json`, `BASE-FAILURE.txt`);
  - `tests/acceptance/1018-redraft-1830/`;
  - `tests/acceptance/29/h-d.ts`, `tests/acceptance/31/helpers.ts`, `tests/acceptance/875/helpers.ts`;
  - `tests/acceptance/1033/helpers.ts`, for the `node --test` check form;
  - `packages/hub/src/plant.ts`, `packages/hub/src/runs.ts` and `packages/checks-command/src/index.ts`, for how a
    command check is run and read;
  - `scripts/wait-ratchet.mjs` and a few `lane.json` files.
- One fact given beyond these: audits are configured in the hub's `config.json` under its root as
  `{"audit": {"rate": <n>, "seed": <n>}}`. Rate defaults to 0.05 and seed to 0.

## Criterion table

| Tag | Test (`audits.test.ts`) |
| --- | --- |
| `#1018.735c36dc` | `1,000 carried reads over 200 keys audit the same keys on a second run of the hub and on a second host` |
| `#1018.735c36dc` | `(wrong program audit-draws-from-clock) an auditor that draws from the clock picks another set on the second run and fails, naming the first key that differs` |

## How to run

```sh
npm ci                                    # once, if node_modules is missing
npm run build --workspaces                # the deep CLI the hub runs from
cargo build -p deep-hook                  # the hook binary (the suite builds it once if it's missing)
npx vitest run --root tests/acceptance/1018-redraft-ac7
node node_modules/typescript/bin/tsc -p tests/acceptance/1018-redraft-ac7/tsconfig.json
```

The suite runs alone (`lane.json`). Both tests are in one file and run one after the other.

## The scenario

The real hub (`deep hub run`), deep-hook and #29's Claude Code stand-in run the scenario, through `tests/acceptance/1018/helpers.ts`
(`open`, `writes`, `stop`, `settled`, `mustFail`). Nothing stands in for DeepBuild.

- **A world** (`auditWorld`). The world sits under `/tmp/dh1018-*` and is laid out as #1018's `makeTrees` lays one out,
  with two differences:
  - no Vitest is cloned in;
  - the root's `config.json` holds `"audit": {"rate": 0.05, "seed": 7}` beside your ask settings.

  Its repo is #31's sample repo (`SEEDED`) plus 200 checks, in one commit on `main`. Each check
  `.deepbuild/checks/key-NNN` is one command line, `node --test test/keys/key-NNN.mjs`, and each file holds a
  node:test test of its own. So there are 200 keys: each check's digest and read files differ from every other's. The
  handed definition for the prompt has 200 requirements, one per check, with `on_base: passes` (no base runs). The
  worktrees are cut from that commit.

  The files are named `key-NNN.mjs`, not `key-NNN.test.mjs`. The command check kind plants a control in every file of
  the checkout named `*.test.*` or `*.spec.*` (`packages/checks-command/src/controls.ts`). It does that for each run and
  takes the control out when that run ends. A claim's runs share one checkout. With 200 such files and runs going at
  once, one run's removal shifts the lines of another run's control. The first draft's writer read INVALID that way:
  "can't fail: the report can't record a failure: its control … failed at …:14, not at …:18". 93 of its 200 runs were
  `uncounted`. A control also changes the bytes a run reads, which would keep reads from carrying. `node --test` runs a
  file it is named whatever its name, and its reporter still counts the test. The criterion is about audits, not
  controls, so the files hold no control.
- **The writer** (`writerRunsEveryKey`). The first session claims `src/cart.ts` fixed and runs all 200 checks.
  - Its claim must read PASS with 200 clean runs.
  - Otherwise the scenario is BLOCKED (thrown): no read could carry.
- **A wave of readers** (`readersWave`). Five more sessions, in five more worktrees, make the same change and stop at
  once.
  - Each claim's 200 checks share keys with the writer's runs, so each read would carry: 5 × 200 = 1,000 carried reads
    over 200 keys.
  - The keys a wave audited are the checks with any `run.started` owned by a reader's claim. Without audits, a reader's
    claim runs nothing.
  - Reading the set by check this way doesn't depend on the order or timing of the five readers. One run per key may let
    a second reader's audit wait on the first reader's run instead of starting its own.
- **Two runs.** The first run is a hub that runs the writer and a first wave. The second run is the hub stopped and
  started again on the same root, record and repo, with a second wave of five new sessions in five more worktrees. Its
  1,000 reads carry the writer's results from the record.
- **A second host.**
  - A test can't have a second machine. A second host here is a second world: its own home, hub root, record, evidence
    store, repo and worktrees, sharing nothing with the first. The same files are committed there at a commit of its own.
  - Its hub runs its own writer and one wave. Nothing carries from the first world, as a result kept on another host
    never carries.
  - Its audited keys are compared with the first run's by check ID. Each check is one key in either world, so the same
    check means the same key.
  - It runs on the same machine, so it can't show the hash ignores a machine-specific field. Only another machine could.

## The judgements

- `auditsAShare(wave)`:
  - Every reader's claim reads PASS.
  - The readers audited at least 1 and at most 30 of the 200 keys.
  - At rate 0.05 a seeded hash picks about 10 keys. Under 1 or over 30 is far outside chance (the binomial tail past 30
    is below 1e-8), and over 30 means the reads didn't carry.
  - This is judged after the first wave, before the hub is started again, so a hub that carries nothing fails early.
- `sameKeysAudited(a, b)`:
  - The two sets of audited keys are equal.
  - Otherwise it fails naming the first key that differs, in check-ID order (`.deepbuild/checks/key-NNN`), and the
    run it was audited on.
- The right program: first run vs second run, and first run vs second host. Each wave must audit a share.
- The planted program: the same world runs twice with the plant. `sameKeysAudited(first, second)` must fail, and its
  message must name the first key that differs (`mustFail`).
  - The plant test doesn't judge `auditsAShare`. An auditor drawing per read from the clock picks about 50 reads, and
    may pass more than 30 keys. What the criterion names is the second run's other set.

## The wrong program

| `DEEP_HUB_PLANT` | What it does wrong | What it must make fail |
| --- | --- | --- |
| `audit-draws-from-clock` | The auditor decides whether a read is audited from the clock, such as the time of the read or of the hub's start, in place of the hash of the key and `audit.seed`. Every other part of #1018 is unchanged. | The second run (the hub started again) picks another set of audited keys, so `sameKeysAudited(first run, second run)` fails naming the first key that differs. |

The implementer adds `audit-draws-from-clock` to `Plant` in `packages/hub/src/plant.ts`. On the base the hub refuses the
name, so the planted test is BLOCKED there, never a pass. It draws from the hub's clock for the read's time, or for the
time the hub started; starting the hub again between the two runs catches both.

## Bounds and time

| Step | Bound |
| --- | --- |
| a session's definition locks (`open`, #1018's helper) | 180 s |
| the writer's 200 runs settle (`WRITER_MS`) | 150 s |
| a wave's five claims settle (`WAVE_MS`) | 90 s |
| the seeded test | 720 s |
| the planted test | 390 s |

- The hub runs checks on half the cores. A `node --test` run of one trivial test is well under a second, so the
  writer's 200 runs should take about 20 to 60 s on a busy Mac.
- A wave runs only its audits, about 10 keys.
- The whole suite should take about 5 to 8 minutes. Both test bounds together stay under 20 minutes.

## Expected failure at the base (`88f72667d`)

- **Seeded test.** The base hub has no carry across sessions and no audits, so each reader's claim runs all 200 checks
  itself: 1,000 runs in the first wave.
  - These don't fit the 90 s wave bound, so `settled` returns at its bound with runs still going.
  - `auditsAShare` then fails on the first run, naming the reader's claim not reading PASS, or a share of `200` against
    the bound of 30.
  - On a machine too loaded for the writer's 200 runs to settle in 150 s, the test is BLOCKED at the writer's step
    instead, never a pass.
- **Planted test.** The base hub refuses `DEEP_HUB_PLANT=audit-draws-from-clock` (`names no planted program`), so it is
  BLOCKED.

## Open points

- **The returned draft.** The first draft was BLOCKED at the writer's step, at the base and at the change alike. The
  controls' race made its claim INVALID, and a verdict other than PASS only rises, so its other checks read "runs still
  to come". This draft changes only the key files' names (`key-NNN.mjs`) and adds the last verdict's reasons to the
  writer's BLOCKED message. The criterion, the scale, the judgements, the plant and the bounds are unchanged.

- **Which run is an audit.** No audit event exists at the base, so an audit is read from behaviour: a run on a reader's
  own claim of a check whose result would carry. If the implementation marks audit runs in the record, these tests
  don't read that mark.
- **Keys by check ID.** The issue compares keys. The tests compare the check each audited run ran: in this sample each
  check has one key per world. Key digests aren't read, since their field in the record isn't known at the base.
- **Every read of an audited key.** The issue says a read is audited when a hash of its key and `audit.seed` falls under
  the rate. So all five readers' reads of a chosen key are audited, and the union per wave is the chosen set.
