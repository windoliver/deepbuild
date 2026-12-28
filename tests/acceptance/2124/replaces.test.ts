import { afterAll, describe, expect, it } from 'vitest';
import { ID, cleanup, host, pkg } from './helpers.ts';

afterAll(cleanup, 60_000);

const OWNER = 'acme/stocks';
const TAKER = 'other/peek';
const SELF = 'other/own';

const cases = [
  { list: 'stores', name: 'ext.stocks.alert' },
  { list: 'events', name: 'ext.stocks.moved' },
  { list: 'notices', name: 'ext.stocks.warned' },
  { list: 'actions', name: 'ext.stocks.sell' },
] as const;

describe(`${ID.replaces} no package takes another plug-in's name by listing it in replaces`, () => {
  for (const { list, name } of cases) {
    it(`${ID.replaces} with ${OWNER} installed owning the ${list} name ${name}, installing ${TAKER} that lists ${name} in ${list} and in replaces is refused, naming ${name}`, async () => {
      const h = await host();
      const owner = await h.install({ from: pkg(OWNER, { [list]: [name] }), builtBy: null });
      expect(owner.id, `${OWNER} installs, owning ${name}`).toBe(OWNER);
      const ownName = name.replace('ext.stocks.', 'ext.own.');
      const self = await h.install({ from: pkg(SELF, { [list]: [ownName], replaces: [ownName] }), builtBy: null });
      expect(self.id, `${SELF} listing its own ${ownName} in ${list} and in replaces installs`).toBe(SELF);
      let refusal: string | undefined;
      try {
        await h.install({ from: pkg(TAKER, { [list]: [name], replaces: [name] }), builtBy: null });
      } catch (error) {
        refusal = String((error as Error)?.message ?? error);
      }
      const installed = (await h.installed()).map((p) => p.id).sort();
      expect(refusal, `installing ${TAKER} with ${list} and replaces both ["${name}"] was not refused; installed now: ${installed.join(', ')}`).toBeDefined();
      expect(refusal, `the refusal names ${name}`).toContain(name);
      expect(installed, `after the refusal only ${OWNER} and ${SELF} are installed`).toEqual([SELF, OWNER].sort());
    }, 120_000);
  }
});
