# Acceptance tests for #3237: a passed journey walked again by keys alone

Written first, blind, by a job that never saw an implementation of #3237. On December 3, 2026, at the base commit
`a2053e605` (main), it read:

- issue #3237: its Scope, its nine criteria and its Proof ("the fixture shop's two readings, the planted runner
  failing, and the claim's verdict with and without the requirement"). It has no comments.
- `docs/technical-design.md` through `node scripts/design-section.mjs --issue 3237`: First-party extensions that ship
  on by default (the `journeys` row), Check, How runs become one of five verdicts (Failing on an assertion)
- `AGENTS.md`, `scripts/proof-change.mjs` (criterion IDs), `scripts/lanes-lists.mjs` (the `timed` key), the
  conventions of `tests/acceptance/3424/`, and `packages/checks-journey/src/index.ts` and `journey.ts` at the base

The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job.

## How to run

With the repo's Node and Playwright's Chromium installed:

```sh
npm ci
npm run build --workspaces
node node_modules/vitest/vitest.mjs run --root tests/acceptance/3237 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/3237/tsconfig.json
```

- Every file starts the fixture shop (`fixtures/shop/server.mjs`) as a real stack through the supervisor, from a
  temporary checkout's `.deepbuild/done.yaml`, runs a journey by pointer with `runJourney`, then walks it by keys;
  files run one at a time (`lane.json`).
- `budget.test.ts` is the timed file of criterion 9. After one warm-up it takes five readings of the keys walk's time
  over the journey's own run, each with the load at its start and end, and judges them against 2 with
  `scripts/benchmark.mjs`'s `judgeLimit`: off a reference Mac, or under load, it reads `INCONCLUSIVE` and skips. The criterion's other half, the fast lane's time unchanged against the merge
  base on the reference Mac, is the local preflight's comparison, not this file's.
- `helpers.ts` removes `CLAUDE*`, `DEEP_*` and `AI_AGENT` from the environment and points `HOME` at a temp folder.
  Every folder is under `/tmp/dh3237-*` and removed after its file. The shop writes `<checkout>/.pids/server.<pid>`;
  leftovers are stopped by that PID only, after checking it still runs from `/tmp/dh3237-*`.
- Vitest writes its cache under `tests/acceptance/3237/node_modules/`; delete it before committing.

## The fixture shop

`/cart` holds the cart and an Actions region with Add tea (a button) and Pay, whose submit leads to `/order/<id>` with
an Order status. `/deep` holds 29 links, then a Gift wrap button showing a Gift wrap status. `/many` holds 40 links,
then a Gift card `div role=button` with a click handler and no tab stop, showing a Gift card status. `/menu` holds an
Account trigger in the Main navigation whose menu holds the Orders link.

| Flag | What it is |
|---|---|
| (none) | Pay is a `button`; Account is a `button` whose menu opens on hover and on focus |
| `pay-div` | Pay is a `div role=button` with a click handler and no tab stop |
| `pay-ignores-enter` | Pay is a `div role=button tabindex=0` with a click handler only: it takes focus and ignores Enter and Space |
| `menu-hover-only` | Account is a `div role=button` with no tab stop whose menu opens on hover alone |
| `no-pay` | no Pay control: the checkout journey fails by pointer |

| Journey | Steps |
|---|---|
| `checkout.yaml` | `open` (goto /cart), `pay` (click Pay, expect the Order status) |
| `stops.yaml` | `open-cart`, `pay`, `open-gift-wrap` (goto /deep), `wrap` (click Gift wrap, expect its status) |
| `many.yaml` | `open` (goto /many), `gift-card` (click Gift card, expect its status) |
| `menu.yaml` | `open` (goto /menu), `account` (hover Account, expect the Orders link) |

## The surface under test

The issue names no function. This job defines the smallest addition to `packages/checks-journey/src/index.ts`'s
public entry that reaches every criterion, read the way #3424's `readLayout` is. Everything at the base stays.

<!-- SURFACE:BEGIN -->
```ts
export type Plant = /* the base's plants */
  | 'pointer-when-unfocused'
  | 'drops-reached-count'
  | 'keys-gate-on-reading-alone'
  | 'unbounded-tab';

export interface KeysStep {
  id: string;
  state: 'reached' | 'not reached' | 'reached and nothing happened';
  stops: number | null;
  locator: Locator | null;
  failure: Failure | null;
}
export interface KeysReading {
  journey: string; run: string;
  outcome: JourneyRun['outcome']; failures: Failure[];
  steps: KeysStep[];
  video: string | null; trace: string | null; record: string | null;
}

export interface Requirement { /* the base's fields */ names?: { /* the base's */ keyboard?: boolean } }

export function readKeys(run: JourneyRun, o: JourneyRunOptions): Promise<KeysReading | null>;
export function requirementCover(run: JourneyRun, requirement: Requirement, options?: { plant?: Plant; reading?: LayoutReading; keys?: KeysReading }): Cover;
```
<!-- SURFACE:END -->

- `readKeys` takes a run `runJourney` returned and the options it ran with. For a passed run it walks the same steps
  with no pointer event and returns the reading; for a run that didn't pass it returns `null` and starts nothing.
- `stops` is the number of Tab presses the step made: for a reached step, until focus was on its control (the press
  that lands included, so Pay after Add tea is 2); for a not reached step, the presses of its one full cycle, one more
  than the page's focusable elements. `steps` lists the most stops first.
- `locator` is the step's control as the journey file names it.
- A step reached and nothing happened carries `failure`: its own expect, on an assertion, at that expect's line.
- `video`, `trace` and `record` (the step results) are evidence hashes whose `source` is the journey's run.
- `requirementCover` with `keys` and a requirement whose `names.keyboard` is true gives `FAIL` with
  `failure.assertion` true and a message naming the not reached step; without it, the reading changes nothing.
- `outcome` is the keys run's own; a step that runs past its deadline makes it `overran`.

## Criteria

| Criterion | ID | File | Planted twin |
|---|---|---|---|
| 1 pay as a div, not reached | `#3237.859b37e2` | `reached.test.ts` | base failure (BASE-FAILURE.txt) |
| 2 pay as a button, reached | `#3237.09ae3bd3` | `reached.test.ts` | `pointer-when-unfocused` |
| 3 30 stops above 2 | `#3237.ab93b8c0` | `stops.test.ts` | `drops-reached-count` |
| 4 focus taken, Enter ignored | `#3237.2fe29427` | `enter.test.ts` | none named (criterion 2's button) |
| 5 hover menu by focus | `#3237.03d75999` | `hover.test.ts` | `menu-hover-only` shop |
| 6 a requirement naming the keyboard | `#3237.6c6d8caf` | `gate.test.ts` | `keys-gate-on-reading-alone` |
| 7 41 presses for 40 focusable | `#3237.3f601bb0` | `bound.test.ts` | `unbounded-tab` |
| 8 evidence by hash, none for a failed journey | `#3237.4102a8dc` | `evidence.test.ts` | none named |
| 9 under twice the journey's time | `#3237.fa012bec` | `budget.test.ts` (timed) | none named |

## What has run

Nothing but a type check of this folder. The job that wrote it ran no test: its machine's rules forbid starting a
test without a GO from the run queue. `BASE-FAILURE.txt` is filled by the implementing session.
