import { expect, test } from 'vitest';
import { CLOCK, COMMAND, HELD, MIN, newestState, scene, type Scene } from './world.ts';

const SHOWS_THE_COMMAND = "#6061.b21e3c49 A work run whose landing reads BLOCKED because `deep-js-list` isn't built shows, in `deep work show` and the issue's newest `work.state`, the words `cargo build -p deep-js-list`";
const ONE_ATTEMPT_ONE_ASK = '#6061.3f0b45d6 That run starts one attempt on the issue, not three, and raises at most one ask, which names the same command';

let shared: Promise<Scene> | undefined;

test(SHOWS_THE_COMMAND, async () => {
  const { w, held } = await (shared ??= scene());
  const shown = await w.show();
  const row = shown.rows.get(HELD);
  expect(row, `deep work show prints #${HELD}'s row: ${shown.ran.stdout.slice(-2000)} ${shown.ran.stderr.slice(-400)}`).toBeDefined();
  expect(row!.text, `deep work show's row for #${HELD}, whose landing's verdict reads ${held.slice(0, 600)}, names ${COMMAND}`).toContain(COMMAND);
  const newest = newestState(await w.events(), HELD);
  expect(JSON.stringify(newest?.data ?? null), `#${HELD}'s newest work.state names ${COMMAND}`).toContain(COMMAND);
}, 60 * MIN);

test(ONE_ATTEMPT_ONE_ASK, async () => {
  const { w, approval, clockLanded } = await (shared ??= scene());
  const attempts = (): string => w.on(HELD).map((l) => `attempt ${l.launch} ${l.agent} at ${new Date(l.started).toISOString()}`).join('; ') || 'none';
  expect(clockLanded, `#${CLOCK}, one at a time after #${HELD}, lands while #${HELD}'s change is held (attempts on #${HELD}: ${attempts()})`).toBe(true);
  expect(w.on(HELD).length, `the run starts one attempt on #${HELD}, not one per send-back (attempts: ${attempts()})`).toBe(1);
  const asks = (await w.events()).filter((e) => e.kind === 'ask.created' && `ask:${e.id}` !== approval && !String(e.data.proves ?? '').startsWith('doctor '));
  expect(asks.length, `the run raises at most one ask besides its approval: ${asks.map((e) => JSON.stringify(e.data).slice(0, 400)).join(' | ')}`).toBeLessThanOrEqual(1);
  for (const a of asks) expect(JSON.stringify(a.data), `the ask ${a.id} names ${COMMAND}`).toContain(COMMAND);
}, 60 * MIN);
