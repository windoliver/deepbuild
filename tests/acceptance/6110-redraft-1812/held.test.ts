import { expect, test } from 'vitest';
import { rowsOf } from '../1332/helpers.ts';
import { COMMAND, MIN, newestState, scene, type Scene } from './world.ts';

const SHOWS_THE_COMMAND = "#6110.22e792bd A workspace work run whose task's merge reads BLOCKED because `deep-js-list` isn't built shows, in `deep work show` and the task's newest `work.state`, the words `cargo build -p deep-js-list` (redraft 1812)";
const ONE_ATTEMPT_ONE_ASK = '#6110.278c26ea That run starts one attempt on the task, not three, and raises at most one ask about it, which names the same command (redraft 1812)';

let shared: Promise<Scene> | undefined;

test(SHOWS_THE_COMMAND, async () => {
  const { w, held, verdict } = await (shared ??= scene());
  const ran = await w.deep(['work', 'show', '--repo', w.folder, '--json']);
  const row = rowsOf(ran.json).get(held.n);
  expect(row, `deep work show prints #${held.n}'s row: ${ran.stdout.slice(-2000)} ${ran.stderr.slice(-400)}`).toBeDefined();
  expect(row!.text, `deep work show's row for #${held.n}, whose merge's verdict reads ${verdict.slice(0, 600)}, names ${COMMAND}`).toContain(COMMAND);
  const newest = newestState(await w.events(), held.n);
  expect(JSON.stringify(newest?.data ?? null), `#${held.n}'s newest work.state names ${COMMAND}`).toContain(COMMAND);
}, 60 * MIN);

test(ONE_ATTEMPT_ONE_ASK, async () => {
  const { w, held, clock, approval, clockFinished } = await (shared ??= scene());
  const attempts = (): string => w.on(held.n).map((l) => `attempt ${l.launch} ${l.agent} at ${new Date(l.started).toISOString()}`).join('; ') || 'none';
  expect(clockFinished, `#${clock.n}, one at a time after #${held.n}, finishes while #${held.n}'s change is held (attempts on #${held.n}: ${attempts()})`).toBe(true);
  expect(w.on(held.n).length, `the run starts one attempt on #${held.n}, not one per send-back (attempts: ${attempts()})`).toBe(1);
  const asks = (await w.events()).filter((e) => e.kind === 'ask.created' && `ask:${e.id}` !== approval && !String(e.data.proves ?? '').startsWith('doctor '));
  expect(asks.length, `the run raises at most one ask besides its approval: ${asks.map((e) => JSON.stringify(e.data).slice(0, 400)).join(' | ')}`).toBeLessThanOrEqual(1);
  for (const a of asks) expect(JSON.stringify(a.data), `the ask ${a.id} names ${COMMAND}`).toContain(COMMAND);
}, 60 * MIN);
