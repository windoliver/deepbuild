import { describe, expect, it } from 'vitest';
import { TIMEOUT, binOf, prebuild } from '../535/helpers.ts';
import { MACHINE, STUCK_SHOW, baseRecord, changed, drawKit } from './kit.ts';

const ID = '#6297.812b10af';

prebuild(['full']);

describe(`${ID} Every document of the canvas kit draws the same pixels as before`, () => {
  it(`${ID} every document of the canvas kit draws, at five times over its span, the pixels it drew at the base`, () => {
    const base = baseRecord();
    const others = changed(base, drawKit([binOf()], (name) => base.documents[name]?.by)).map(({ name, what }) => `${name}: ${what}`);
    expect(others, `${others.length} of ${Object.keys(base.documents).length} documents draw something else than at ${base.commit}, recorded on ${base.machine}; this machine is ${MACHINE}:\n${others.join('\n')}`).toEqual([]);
  }, TIMEOUT);

  it(`${ID} the planted twin, a program that stays on each run's first frame and lost a document of the canvas kit, fails the same comparison, which names every document that moves and the lost one, and no other`, () => {
    const base = baseRecord();
    const documents = Object.entries(base.documents);
    const moving = documents.filter(([, { draws }]) => draws.length > 1).map(([name]) => name);
    const lost = documents.find(([, { draws }]) => draws.length === 1)![0];
    const named = changed(base, drawKit([process.execPath, STUCK_SHOW, binOf(), lost], (name) => base.documents[name]?.by)).map(({ name }) => name);
    expect(named.sort()).toEqual([lost, ...moving].sort());
  }, TIMEOUT);
});
