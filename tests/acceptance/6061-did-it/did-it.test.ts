import { symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { REPO } from '../29/h-d.ts';
import { waitUntil } from '../1332/helpers.ts';
import { COMMAND, HELD, LISTER, MIN, newestState, scene } from '../6061/world.ts';

test('your "I did it" on the unblock ask of a change held on a missing deep-js-list judges its merge again and lands it, with no second attempt', async () => {
  const { w, code, approval } = await scene();
  const asks = (await w.events()).filter((e) => e.kind === 'ask.created' && `ask:${e.id}` !== approval);
  const unblock = asks.find((e) => e.data.kind === 'unblock' && JSON.stringify(e.data).includes(COMMAND));
  expect(unblock, `the run raises an unblock ask for #${HELD} naming ${COMMAND}: ${asks.map((e) => JSON.stringify(e.data).slice(0, 300)).join(' | ')}`).toBeDefined();
  symlinkSync(join(REPO, 'target', 'debug', LISTER), join(code, 'target', 'debug', LISTER));
  const answered = await w.deep(['inbox', 'answer', `ask:${unblock!.id}`, 'done']);
  expect(answered.code, `deep inbox answer ask:${unblock!.id} done: ${answered.stderr.slice(-600)}`).toBe(0);
  const landed = await waitUntil(async () => newestState(await w.events(), HELD)?.data.word === 'PASS', 20 * MIN, 2000);
  const newest = newestState(await w.events(), HELD);
  expect(landed, `#${HELD} lands once you answer "I did it": its newest work.state is ${JSON.stringify(newest?.data ?? null)}`).toBe(true);
  expect(w.on(HELD).length, `"I did it" starts no second attempt on #${HELD}`).toBe(1);
}, 60 * MIN);
