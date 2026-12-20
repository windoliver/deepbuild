import { symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { REPO } from '../29/h-d.ts';
import { waitUntil } from '../1347-redraft-1812/helpers.ts';
import { LISTER } from '../6061/world.ts';
import { COMMAND, MIN, newestState, scene } from '../6110-redraft-1812/world.ts';

test('your "I did it" on the unblock ask of a workspace task held on a missing deep-js-list judges its merge with the workspace\'s main again and finishes it, with no second attempt', async () => {
  const { w, held, approval } = await scene();
  const asks = (await w.events()).filter((e) => e.kind === 'ask.created' && `ask:${e.id}` !== approval);
  const unblock = asks.find((e) => e.data.kind === 'unblock' && JSON.stringify(e.data).includes(COMMAND));
  expect(unblock, `the run raises an unblock ask for #${held.n} naming ${COMMAND}: ${asks.map((e) => JSON.stringify(e.data).slice(0, 300)).join(' | ')}`).toBeDefined();
  symlinkSync(join(REPO, 'target', 'debug', LISTER), join(w.tmp, 'code', 'target', 'debug', LISTER));
  const answered = await w.deep(['inbox', 'answer', `ask:${unblock!.id}`, 'done']);
  expect(answered.code, `deep inbox answer ask:${unblock!.id} done: ${answered.stderr.slice(-600)}`).toBe(0);
  const finished = await waitUntil(async () => newestState(await w.events(), held.n)?.data.word === 'PASS', 20 * MIN, 2000);
  const newest = newestState(await w.events(), held.n);
  expect(finished, `#${held.n} finishes once you answer "I did it": its newest work.state is ${JSON.stringify(newest?.data ?? null)}`).toBe(true);
  expect(w.on(held.n).length, `"I did it" starts no second attempt on #${held.n}`).toBe(1);
}, 60 * MIN);
