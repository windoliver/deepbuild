# Acceptance tests for #5908

A qualification's reading names what built it, as k of n with its 95% interval. Written blind from the issue, the design (Blueprints; How we know version 0 works; Dogfooding; canvas-primitives "Check input: playtest") and base commit cf99b7386d.

The issue names no module path for the tally, so these tests reach one public entry, the readings package's entry `packages/readings/src/index.ts`, and one fixture file. The suite is pure node logic: the five scripted sessions are built in `helpers.ts` as the record's turns would hold them, with no agent, harness run or model call.

## Surfaces the tests reach

From `packages/readings/src/index.ts`:

- `tally(q: Qualification): Tally`
- `checkTally(q: Qualification, t: Tally): string[]`: the refusals of a tally against what the sessions recorded; `[]` for the tally `tally(q)` gives.
- `readingSentence(row: Row, where: 'page' | 'hand-off'): string`: the sentence a person reads on the qualification's page and in a hand-off.
- `checkSentence(text: string, row: Row): string[]`: the view's check of a sentence; `[]` for the sentence `readingSentence` gives.

The file `packages/readings/fixtures/crawler-qualification.json`: #561's crawler fixture, `{ "qualification": Qualification, "before": { "k": number, "n": number } }`, where `before` is the count #561's tally gave before this task.

## Shapes

```ts
type Cap = 'turns' | 'tokens' | 'wall' | 'spend';
type Caps = { turns: number; tokens: number; wall: number; spend: number };
type Turn = { n: number; agent: string; version: string; model: string; effort: string; said: string };
type Session = {
  session: string;
  adapter: string;
  date: string;
  caps: Caps;
  turns: Turn[];
  checks: { check: string; passed: boolean }[];
  stoppedBy: Cap | null;
};
type Qualification = { id: string; sessions: Session[] };
type Build = { session: string; passed: boolean; capped: Cap | 'none'; mixed: boolean };
type Row = {
  adapter: string; agent: string; version: string; model: string; effort: string;
  caps: Caps; date: string; builds: Build[]; k: number; n: number; interval: [number, number];
  status: 'met' | 'not met' | 'BLOCKED';
  ask: string | null;
};
type Tally = { qualification: string; rows: Row[]; mixed: Build[] };
```

- `Turn.said` is the agent's own words; agent, version, model and effort come from the turn's recorded fields, never from `said`.
- A build passes when every check passed and no cap stopped it (`stoppedBy`). One row per agent, model and effort; a row is `BLOCKED` with one non-empty `ask` until its own 5 builds have run, then `met` at k ≥ 4, else `not met`.
- A session whose model or effort changes between turns is in `Tally.mixed` with `mixed: true` and in no row; `checkTally` names the turn where it changed as `turn <n>`.
- `interval` is the two-sided 95% interval of k in n that gives 0.38 to 0.96 for 4 of 5 (Wilson's), and the sentence prints it as `<k> of <n> (<low> to <high>)` to two places. The date is printed as the session's ISO date (`2026-12-10`).
- A refusal names what the criterion says: the field (`model`), the builds by session ID, the turn (`turn 4`), each missing sentence part by the words `count`, `interval`, `agent`, `model`, `effort` and `date`, and the qualification by its `id`.

## Tests

- `tally.test.ts`: AC1 #5908.f8f64ea5, AC2 #5908.3262c51f, AC3 #5908.9982c5a6, AC4 #5908.08ecc09b.
- `sentence.test.ts`: AC5 #5908.081690b7.
- `crawler.test.ts`: AC6 #5908.25919f46.
