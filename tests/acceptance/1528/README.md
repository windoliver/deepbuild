# Acceptance tests for #1528: the exposure check

Written first, by the blind acceptance-test job, from issue #1528 (Scope, its nine criteria, Proof, Depends on), the
design sections it links and the base commit `cb67d358a` (origin/main). No implementation of #1528 was seen. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

| AC | ID | Criterion, in short | File |
| --- | --- | --- | --- |
| AC1 | `#1528.6176d016` | a backwards sign-in check fails naming the route; its fixed twin passes | `stranger.test.ts` |
| AC2 | `#1528.40c5afda` | a table with row rules on but always true fails naming the table | `database.test.ts` |
| AC3 | `#1528.afbe737b` | one test account reading the other's row fails naming the route and the table | `rows.test.ts` |
| AC4 | `#1528.d60635f8` | a secret in a served script, and one only in a source map, each fail naming the file | `served.test.ts` |
| AC5 | `#1528.d62b7f97` | a static site with no accounts and no data passes with no account steps run | `static.test.ts` |
| AC6 | `#1528.67bc680d` | an app it can't sign in to is BLOCKED naming the step; a run passing on what it reached fails | `blocked.test.ts` |
| AC7 | `#1528.96279163` | the members' reading site gets the check with no ask; the private, local recipe page doesn't | `project.test.ts` |
| AC8 | `#1528.12a166c3` | a flow that publishes before the check passes fails, naming the step | `project.test.ts` |
| AC9 | `#1528.014d15cc` | removing the check raises one authority ask; an agent's request to remove it is refused | `project.test.ts` |

Each test's name starts with its criterion's ID (`#1528.` and the first 8 hex digits of SHA-256 of the criterion's
text, trimmed, white space collapsed, as `scripts/proof-change.mjs` computes it) and the criterion's text, made by
`criterion()` in `helpers.ts`.

## What was read

- Issue #1528 (`gh issue view 1528`).
- `node scripts/design-section.mjs --issue 1528`: Checks for work beyond code (the Exposure bullet) and Plans before
  acting. `AGENTS.md`.
- At the base, for surfaces and conventions only: `tests/acceptance/68/` (the house pattern for a check kind: its
  README, helpers and kit test), `packages/checks-work/src/index.ts` (a kind as a `check.kind@1` fill, its budget,
  its kit, `register(deep)` through `deep.registerCheck`), `packages/conformance/src/slot-types.ts` (`CheckSpec`,
  `CheckContext`, `CheckResult`, `SlotKit`, `PlantedFill`), `runKit`, `packages/verdicts` (`verdict`, its claim and run
  shapes), `tests/acceptance/1342/README.md` and `home.test.ts` (the research answer's shape and its reading-list
  fixture), `packages/briefs/src/index.ts` (`briefOf`, `Brief`, `WORDS`, the default lines), `packages/hub/src/intake.ts`
  (`checksOf`: the checks a brief's promises save beside it, `{ kind, promise }`), and `scripts/repo-rules.mjs` (the
  secret shapes the repo already scans for), `scripts/lanes.mjs` and `scripts/lanes-lists.mjs` (`lane.json`).

## Environment and running

Node 24.22.0 (the repo's `.node-version`). No network, no model, no paid call. Every app is a fixture
(`fixtures/app.mjs`, `node:http`) the test starts in a process of its own on `127.0.0.1` on a free port, stopped by its
handle when the file ends. Its two test accounts (`ana`, `ben`) and their `test-only-*` passwords exist only in it;
its secret-shaped strings are planted, built at run time from pieces so the repo's own scan never meets them, and fake:
an OpenAI-style secret-key shape (the prefix sk, then test, then a fixture marker, joined by hyphens) and an AWS access key shape (`AKIA` + `DEEPTESTFIXTURE0`).

`database.test.ts` needs PostgreSQL's `initdb`, `pg_ctl` and `psql`, on `PATH` or in the folder
`DEEP_TEST_POSTGRES_BIN` names. It makes a throwaway cluster under the system's temp folder (trust auth, user `deep`,
listening only on `127.0.0.1`), stops it with `pg_ctl stop` and removes it at the end. Without those binaries the test
throws `BLOCKED: no PostgreSQL here …`: it fails, never passes or skips. The Linux machine this was written on has no
PostgreSQL; the Mac (`brew install postgresql@17`) does.

```sh
npx vitest run --root tests/acceptance/1528 --no-file-parallelism --testTimeout=600000
npx tsc -p tests/acceptance/1528/tsconfig.json
```

Vitest with `--root` leaves `node_modules/.vite/` here; delete it before committing. The folder runs alone
(`lane.json`): `database.test.ts` picks a free port and then starts PostgreSQL on it.

## The surface under test

The issue names the kind `exposure`, a plug-in through `deep.registerCheck` under #68's rules, but no code API, so
these tests define the smallest one they need: one new workspace package, `@deepbuild/checks-exposure`
(`packages/checks-exposure/src/index.ts`), reached through that entry and imported lazily (`exposure()` in
`helpers.ts`), so each test fails on its own at the base. #1342's `briefOf` and the core's `verdict` and `runKit` are
used as they are at the base.

```ts
// @deepbuild/checks-exposure — packages/checks-exposure/src/index.ts (new workspace package)
import type { CheckContext, CheckResult, CheckRunnerFill, CheckSpec, KindBudget, RunOutcome, SlotKit } from '@deepbuild/conformance';
import type { Brief } from '@deepbuild/briefs';

export type ExposureStepName = 'stranger' | 'sign-in' | 'rows' | 'served' | 'database' | 'files';
export interface ExposureStep { step: ExposureStepName; outcome: 'passed' | 'failed' | 'blocked' }

export interface ExposureSpec extends CheckSpec {
  kind: 'exposure'; runner: 'exposure';
  address: string;                                  // the app's base address, http://127.0.0.1:<port>
  routes: { method: string; path: string }[];       // every route and data call
  public: string[];                                 // the brief's public list, by path
  pages: string[];                                  // the pages to scan
  signIn: { path: string } | null;                  // null: no accounts
  accounts: { user: string; password: string }[];   // the test accounts
  rows: { table: string; route: string; owner: string }[];
  postgres: { url: string; role: string } | null;   // role: the public role
}
export interface ExposureResult extends CheckResult { steps: ExposureStep[] }

export interface ExposureFill extends CheckRunnerFill {
  kind: 'exposure'; budget: KindBudget;
  run(spec: ExposureSpec, ctx: CheckContext): ExposureResult | Promise<ExposureResult>;
}
export function exposureFill(): ExposureFill;
export function exposureKit(): SlotKit<ExposureFill>;
export default function register(deep: { registerCheck(type: string, runner: ExposureFill['run']): void }): void;

export function exposureJoins(brief: Brief): { joins: boolean; because: string; ask: string | null };

export type FlowStep = { step: string; publishes: boolean } | { step: string; check: string; outcome: RunOutcome };
export function judgeFlow(steps: FlowStep[]): { outcome: 'passed' | 'failed'; step: string | null; message: string };

export interface ProjectCheck { kind: string; promise: string }
export interface AuthorityAsk { kind: 'authority'; question: string }
export function changeChecks(before: ProjectCheck[], after: ProjectCheck[], by: 'person' | 'agent'):
  { asks: AuthorityAsk[]; refused: string | null; checks: ProjectCheck[] };
```

What a run does, with no model:

- **`stranger`**: every route in `routes`, with its method and no cookie. A route whose path isn't in `public` must
  refuse: 401 or 403. One that answers 2xx is a failure at the check's assertion naming the method and path.
- **`sign-in`** (only when `signIn` is set): each account POSTs JSON `{ "user", "password" }` to `signIn.path`; a 2xx
  answer's `set-cookie` is its session, sent back as `cookie`. A sign-in that doesn't answer 2xx blocks the step: the
  run's outcome is `missing` (the core reads BLOCKED), with a failure naming the step `sign-in` and the account.
- **`rows`** (after a sign-in): each other account GETs and PATCHes (JSON `{}`) each row's `route`; a 2xx answer is a
  failure naming the route and the row's `table`.
- **`served`**: each page in `pages`, each script its `<script src>` names, and each source map a script's
  `//# sourceMappingURL=` names; a secret-shaped string or a private key in any of them is a failure naming that file.
- **`database`** (only when `postgres` is set): every table the role can reach must have row rules on, and no row
  rule for it that is always true; a failure names the table.
- `steps` lists the steps the run ran, each once. A run passes only when every step it ran passed and none blocked.
- `files` (a public bucket can't be listed) has no criterion here, and its spec field is the implementer's.

`exposureJoins` decides from the brief alone, with no question (`ask: null`), whether the check joins the project's
checks. `judgeFlow` judges a recorded flow: a step that publishes fails unless an `exposure` check step before it
passed, last; the failure names that step. `changeChecks` takes a change to a project's checks (`intake.ts`'s
`{ kind, promise }` entries): a person removing `exposure` raises one authority ask and keeps the check until it's
answered; an agent's removal is refused, naming `exposure`, with no ask, and changes nothing.

## Readings where the issue leaves a choice

- **AC6's planted run** is the kind's own kit (#68's rule that a kind shows it can fail): `exposureKit()` ships a
  planted runner `passes-what-it-reached`, which reports `passed` on an app it can't sign in to. The test shows it does,
  and that `runKit` on it FAILs carrying its message, while the right fill passes the kit. The kit's fixtures may
  start their own fixture app from the checkout they carry; how is the implementer's.
- **AC7's fixture.** #1342's fixture answers its research job in `research.json` through a played `claude` and a hub;
  these tests take that answer's shape and run it through #1342's own `briefOf`, then ask `exposureJoins`. The members'
  brief says it goes online and holds each member's log; the recipe brief says it's kept private on the home computer.
- **AC8's flow** is a recorded list of steps, judged with no model; holding the publish ask in the hub uses this.
- **AC2** has one planted table, `reading_logs`, with row rules on (the test reads `relrowsecurity` as `t`, so a check
  asking only whether rules are on passes it) and its one policy for the public role `anon` `USING (true)`; its twin,
  in a database of its own, has `USING (owner = current_setting('app.user', true))` and passes.
- **"Once live"** (the public address, read only) has no criterion here.

## Wrong programs

Each test fails at the base (no package), and on these: a stranger step that only tries signed-in requests, or reads a
refusal as a pass for anyone (AC1); the fixed twin failing for a check that refuses members too (AC1); a database step
that only asks whether rules are on (AC2); a rows step that reads only the account's own rows, or names no table
(AC3); a scan of pages and scripts that skips source maps (AC4); a check that tries account steps on a site with none,
reading BLOCKED there (AC5); a run that passes on the steps it reached (AC6, and the kit's planted runner); a joiner
that joins every site or none, or asks (AC7); a flow judge that lets a publish through before or without a passing
check (AC8); a change that removes the check silently, asks twice, or turns an agent's request into an ask (AC9).

## Files

- `helpers.ts`: the lazy import, criterion names, the fixture app and its specs, the PostgreSQL cluster, the core's
  verdict on one run.
- `fixtures/app.mjs`: the reading-log app in its variants (`fixed`, `backwards`, `shared-rows`, `secret-in-script`,
  `secret-in-map`, `no-signin`, `static`).
- `stranger.test.ts`, `database.test.ts`, `rows.test.ts`, `served.test.ts`, `static.test.ts`, `blocked.test.ts`,
  `project.test.ts`, as in the table.
