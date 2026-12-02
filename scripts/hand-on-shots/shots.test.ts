import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { App, appBinary, REFERENCE, sleep as wait } from '../../tests/acceptance/1172/helpers.ts';
import { callOwner, cleanup, DRAFT_QUESTION, handOnAccepted, mayaAsksOnHerPath, SURFACE, world } from '../../tests/acceptance/3407/helpers.ts';
import { afterAll } from 'vitest';

afterAll(() => cleanup(), 60_000);
const OUT = process.env.DEEP3407_SHOTS ?? 'docs/evidence/3407';
const BEFORE = process.env.DEEP3407_BEFORE === '1';
const WHY_TO_YOU = 'You settle order states since the billing move';
const WHY_TO_BOB = 'Bob wrote the orders page';

it('takes the ask page of a handed ask from the app at the reference window', async () => {
  const w = await world();
  const { raised } = await mayaAsksOnHerPath(w);
  if (!BEFORE) await handOnAccepted(w, w.maya, raised.handle, 'you', WHY_TO_YOU);
  const app = await App.launch({ home: w.home, binary: await appBinary() });
  try {
    mkdirSync(OUT, { recursive: true });
    const shot = async (name: string): Promise<void> => {
      await wait(2500);
      const picture = await app.capture(name);
      expect([picture.width, picture.height], `${name} is the reference window`).toEqual([REFERENCE.width * REFERENCE.scale, REFERENCE.height * REFERENCE.scale]);
      copyFileSync(picture.path, join(OUT, `${name}.png`));
    };
    expect((await app.press(DRAFT_QUESTION)).found, 'the ask\'s row in the list').toBe(true);
    await shot(BEFORE ? 'before-card' : 'after-card-handed-to-you');
    if (BEFORE) return;
    const handed = await callOwner(w, SURFACE.handOn, { ask: raised.handle, to: 'bob', why: WHY_TO_BOB });
    expect(handed.error, 'your own hand-on to bob').toBeUndefined();
    await shot('after-card-handed-to-bob');
  } finally {
    await app.stop();
  }
});
