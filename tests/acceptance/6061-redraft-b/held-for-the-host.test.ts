import './code-without-lister.ts';
import { expect, test, vi } from 'vitest';
import { asksBesides, issueOf, MIN, shown, waitUntil, World, type Ev } from '../1332/helpers.ts';

vi.mock(import('../29/h-d.ts'), async (importOriginal) => {
  const { CODE, CODE_CLI } = await import('./code-without-lister.ts');
  return { ...(await importOriginal()), REPO: CODE, CLI: CODE_CLI };
});

const HELD = 100;
const NEXT = 101;
const SCOPE = 'work through #100 and #101 with Claude Code, one at a time';
const COMMAND = 'cargo build -p deep-js-list';
const UNBUILT = 'no deep-js-list is built under';

interface HeldRun { w: World; approval: string; movedOn: boolean }

async function runHeldForWantOfTheLister(): Promise<HeldRun> {
  const w = await World.open({ issues: [{}, {}], plan: { [HELD]: { launches: ['work'] }, [NEXT]: { launches: ['gated'] } } });
  const asked = await w.run(SCOPE);
  if (asked.code !== 0) throw Error(`BLOCKED: deep work "${SCOPE}" raised no approval: ${shown(asked)}`);
  const { ask } = await w.approve(asked);
  const judged = await waitUntil(async () => (await w.events()).find((e) => e.kind === 'landing.made' && e.data.step === 'judged' && issueOf(e.data) === HELD), 20 * MIN, 1000);
  if (!judged) throw Error(`BLOCKED: #${HELD}'s change was never judged for landing within 20 minutes (launches: ${JSON.stringify(w.on(HELD).map((l) => l.behavior))})`);
  const verdict = (await w.events()).find((e) => e.kind === 'verdict.made' && e.data.claim === judged.data.claim);
  if (judged.data.outcome !== 'BLOCKED' || !JSON.stringify(verdict?.data.reasons ?? null).includes(UNBUILT)) {
    throw Error(`BLOCKED: the world's landing must read BLOCKED because the hub's code finds no deep-js-list: ${JSON.stringify(judged.data)} ${JSON.stringify(verdict?.data ?? null).slice(0, 800)}`);
  }
  const movedOn = await waitUntil(() => w.on(NEXT).length > 0, 30 * MIN, 1000);
  return { w, approval: ask, movedOn: movedOn === true };
}
let held: Promise<HeldRun> | undefined;

const statesOf = (events: readonly Ev[], n: number): Ev[] => events.filter((e) => e.kind === 'work.state' && issueOf(e.data) === n);
const attemptsOn = (w: World, n: number): string => w.on(n).map((l) => `attempt ${l.launch} ${l.agent} at ${new Date(l.started).toISOString()}`).join('; ');

test("#6061.b21e3c49 A work run whose landing reads BLOCKED because `deep-js-list` isn't built shows, in `deep work show` and the issue's newest `work.state`, the words `cargo build -p deep-js-list`", async () => {
  const { w, movedOn } = await (held ??= runHeldForWantOfTheLister());
  expect(movedOn, `the run goes on to #${NEXT} once #${HELD} is held (attempts on #${HELD}: ${attemptsOn(w, HELD)})`).toBe(true);
  const s = await w.show();
  expect(s.rows.get(HELD)?.text ?? `no row for #${HELD}: ${s.ran.stdout.slice(-1500)} ${s.ran.stderr.slice(-400)}`, `deep work show's row for #${HELD} names what to build`).toContain(COMMAND);
  const newest = statesOf(await w.events(), HELD).at(-1);
  expect(JSON.stringify(newest?.data ?? null), `#${HELD}'s newest work.state names what to build`).toContain(COMMAND);
}, 60 * MIN);

test('#6061.3f0b45d6 That run starts one attempt on the issue, not three, and raises at most one ask, which names the same command', async () => {
  const { w, approval, movedOn } = await (held ??= runHeldForWantOfTheLister());
  expect(movedOn, `the run goes on to #${NEXT} once #${HELD} is held (attempts on #${HELD}: ${attemptsOn(w, HELD)})`).toBe(true);
  expect(w.on(HELD).length, `one attempt on #${HELD}, held for what only the host can fix (attempts: ${attemptsOn(w, HELD)})`).toBe(1);
  const asks = (await asksBesides(w, approval)).filter((a) => !String(a.data.proves ?? '').startsWith('doctor '));
  expect(asks.length, `at most one ask besides the run's approval: ${asks.map((a) => JSON.stringify(a.data).slice(0, 400)).join(' | ')}`).toBeLessThanOrEqual(1);
  for (const a of asks) expect(JSON.stringify(a.data), 'the ask names what to build').toContain(COMMAND);
}, 60 * MIN);
