import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, copyWithoutKeys, joined, mayaWorks, shown, SURFACE, world } from '../1338/helpers.ts';
import { readRows, rowsNaming } from './helpers.ts';

afterAll(cleanup, 60_000);

describe('AC5 #1338.4e201b52 a credential copied to a machine without its key is refused, naming the proof', () => {
  it('AC5 #1338.4e201b52 bob\'s credential copied to carol\'s machine, without bob\'s key, is refused there, naming the proof', async () => {
    const w = await world();
    const bob = await joined(w, 'bob');
    const carol = await joined(w, 'carol');
    const { session } = await mayaWorks(w);
    const prefix = session.id.slice(0, 8);

    const own = await readRows(bob);
    expect(own.code, `bob's machine reads the project: ${shown(own)}`).toBe(0);
    expect(rowsNaming(own, session.id), `bob's read lists maya's session ${session.id}: ${shown(own)}`).toHaveLength(1);

    copyWithoutKeys(bob, carol);
    const copied = await readRows(carol);
    expect(copied.stdout.includes(prefix), `bob's credential, copied without his key, read the project: ${shown(copied)}`).toBe(false);
    expect(copied.code, `bob's credential, copied without his key, must be refused (a nonzero exit): ${shown(copied)}`).not.toBe(0);
    expect(SURFACE.proof.test(`${copied.stdout}\n${copied.stderr}`), `the refusal must name the proof: ${shown(copied)}`).toBe(true);
  }, 600_000);
});
