import { beforeAll, describe, expect, it } from 'vitest';
import { openWorld, passedJourney, readingOf, stepOf, type World } from './helpers.ts';

let world: World;
beforeAll(async () => { world = await openWorld(); });

describe('#3237.03d75999 a hover step that opens a menu reads reached where the menu also opens on focus, and not reached where it opens on hover alone', () => {
  it('#3237.03d75999 an Account menu that opens on hover and on focus reads its hover step reached', async () => {
    const { run, options } = await passedJourney(world, 'menu', []);
    expect(stepOf(await readingOf(run, options), 'account').state).toBe('reached');
  }, 600_000);

  it('#3237.03d75999 an Account menu that opens on hover alone reads its hover step not reached', async () => {
    const { run, options } = await passedJourney(world, 'menu', ['menu-hover-only']);
    const account = stepOf(await readingOf(run, options), 'account');
    expect(account.state).toBe('not reached');
    expect(account.locator).toEqual({ role: 'button', name: 'Account', within: { role: 'navigation', name: 'Main' } });
  }, 600_000);
});
