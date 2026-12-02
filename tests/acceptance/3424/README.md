# Acceptance tests for #3424: a browser journey read at a narrow width and in dark, with layout findings

Written first, blind, by a job that never saw an implementation of #3424. On December 2, 2026, at the base commit
`78ec768d5` (origin/main), it read:

- issue #3424: its Scope, its seven criteria and its Proof ("the fixture shop through each finding and its twin, and
  the first criterion failing on the merge base"). It has no comments.
- `docs/technical-design.md` through `node scripts/design-section.mjs --issue 3424`: First-party extensions that ship
  on by default (the `journeys` row), Check, How runs become one of five verdicts (the environment profile in a
  run's key; Failing on an assertion); and Dogfooding, Tests written first and Wrong programs
- `AGENTS.md`, `scripts/proof-change.mjs` (criterion IDs), the conventions of `tests/acceptance/37/` and
  `packages/checks-journey/src/index.ts`'s public entry and `run.ts`'s `PROFILE` at the base

The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job.

## How to run

With the repo's Node and Playwright's Chromium installed:

```sh
npm ci
npm run build --workspaces
node node_modules/vitest/vitest.mjs run --root tests/acceptance/3424 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/3424/tsconfig.json
```

- Every file starts the fixture shop (`fixtures/shop/server.mjs`) as a real stack through the supervisor, from a
  temporary checkout's `.deepbuild/done.yaml` environment block, and drives a real browser at four profiles; files
  run one at a time (`lane.json`).
- `helpers.ts` removes `CLAUDE*`, `DEEP_*` and `AI_AGENT` from the environment and points `HOME` at a temp folder.
  Every folder is under `/tmp/dh3424-*` and removed after its file. The shop writes `<checkout>/.pids/server.<pid>`;
  leftovers are stopped by that PID only, after checking it still runs from `/tmp/dh3424-*`.
- On Linux, run Vitest with a Node the supervisor's sandbox can read, as `tests/acceptance/37/README.md` says.
- Vitest writes its cache under `tests/acceptance/3424/node_modules/`; delete it before committing.

## The fixture shop

One page, `/cart`, with the cart and an Actions region holding Add tea and Pay (each 100 x 32 px), and the order
page a Pay leads to. `build.json` flags pick the variant:

| Flag | What it is |
|---|---|
| `pay-at-500` | Pay at 500 px from the left at every width, in a page that clips horizontally: outside a 390 px viewport, no scroll reaches it |
| `pay-wraps` | Pay at 500 px at 1280 wide, back in the flow under the cart at narrow width |
| `dark-333` | in dark, body text `#333` on `#111` (1.49:1) |
| `dark-4.5` | in dark, body text `#e12d94` on `#111` (4.500:1) |
| `overlap-12` | at narrow width, Pay drawn 12 px over Add tea |
| `stacked` | at narrow width, the two buttons stacked with an 8 px gap |
| `no-pay` | no Pay button: the checkout journey fails at its fixed profile |

## The surface under test

The issue names no function. This job defines the smallest addition to `packages/checks-journey/src/index.ts`'s
public entry that reaches every criterion. The tests reach the browser, the stack, the replays and the findings only
through it. Everything at the base stays as it is; these are the additions.

<!-- SURFACE:BEGIN -->
```ts
import type { Failure } from '@deepbuild/conformance';

export type Plant = /* the base's plants */
  | 'reads-right-of-390-as-outside'
  | 'gate-without-requirement'
  | 'one-key-across-profiles';

export type { Locator };

export type FindingKind = 'outside-viewport' | 'cut-off' | 'overlap' | 'no-name' | 'contrast';
export interface Finding {
  kind: FindingKind;
  locator: Locator;
  box: Box;
  with?: { locator: Locator; box: Box };
  ratio?: number;
}
export interface LayoutStep {
  id: string;
  state: 'read' | 'not reached';
  findings: Finding[];
  screenshot: string | null;
  marked: string | null;
}
export interface LayoutProfile {
  name: 'fixed' | 'narrow' | 'dark' | 'narrow-dark';
  width: number;
  height: number;
  theme: 'light' | 'dark';
  environment: Record<string, string>;
  key: string;
  steps: LayoutStep[];
}
export interface LayoutReading { journey: string; run: string; profiles: LayoutProfile[] }

export interface Requirement {
  req: string; depth: Depth; oracle: 'code' | 'model' | 'person';
  names?: { width?: number; theme?: 'light' | 'dark'; finding?: FindingKind };
}
export interface Cover { /* the base's fields */ failure?: Failure }

export function readLayout(run: JourneyRun, o: JourneyRunOptions): Promise<LayoutReading | null>;
export function requirementCover(run: JourneyRun, requirement: Requirement, options?: { plant?: Plant; reading?: LayoutReading }): Cover;
```
<!-- SURFACE:END -->

- `readLayout` takes a run `runJourney` returned and the options it ran with. For a passed run it replays the saved
  script at narrow (390 x 844, light), dark (1280 x 720) and narrow-dark (390 x 844) on the stack the journey ran on,
  and returns four profiles: `fixed` (the run's own 1280 x 720 light) and the three replays. Each profile's
  `environment` is the run's environment profile (`viewport` as `<w>x<h>`, `color_scheme`) and `key` the run's key.
  For a run that didn't pass it returns `null` and starts nothing.
- A finding's `box` is in CSS pixels of its profile's viewport; an `overlap` names one control in `locator` and the
  other in `with`; a `contrast` finding carries its `ratio`.
- `requirementCover` with a `reading` and a requirement whose `names` names a width, a theme or a finding that a
  profile's findings match gives `FAIL` with `failure.assertion` true and a message naming the step and the finding;
  without `names`, the reading changes nothing.

## Criteria

| Criterion | ID | File | Planted twin |
|---|---|---|---|
| 1 pay control 500 px from the left | `#3424.37cef72c` | `outside.test.ts` | base failure (BASE-FAILURE.txt) |
| 2 control wrapped under the cart | `#3424.9afde3df` | `outside.test.ts` | `reads-right-of-390-as-outside` |
| 3 `#333` on `#111` in dark | `#3424.0e95e455` | `contrast.test.ts` | `dark-4.5` shop |
| 4 buttons overlapping by 12 px | `#3424.00300aa0` | `overlap.test.ts` | `stacked` shop |
| 5 a requirement naming a width | `#3424.5cf8fce5` | `gate.test.ts` | `gate-without-requirement` |
| 6 four runs, four keys | `#3424.52e9db87` | `keys.test.ts` | `one-key-across-profiles` |
| 7 a failed journey isn't replayed | `#3424.4e4bee7c` | `failed.test.ts` | none named |

## What has run

Nothing. The job that wrote this suite ran no test and no type check: its machine's rules forbid starting a test unit
without a GO from the run queue, and its worktree has no `node_modules`. `BASE-FAILURE.txt` says why each test is
expected to fail at `78ec768d5`; the implementing session runs the suite there and records the output.
