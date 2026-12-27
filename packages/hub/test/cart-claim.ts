import { expect } from 'vitest';
import { CART_JS, ClaudeSession, makeWorld, settle, startHub, trust, type Draft, type Ev } from '../../../tests/acceptance/352/helpers.ts';

const ASK = 'say in the cart what the total adds';
const CHECK = '.deepbuild/checks/total.sh';
const DRAFT: Draft = {
  ask: ASK,
  requirements: [{ id: 'R1', text: 'The total adds the lines', source_line: 'ask#L1', refuted_by: 'a total that is not the sum of its lines', check: CHECK, on_base: 'passes', asserts: ['tests/unit.test.js:5'], depth: 'unit', oracle: 'code', near_misses: [] }],
  deliverables: ['src/cart.js'],
  budget: null,
};

export const ofClaims = (all: readonly Ev[], kind: string): Ev[] => {
  const claims = new Set(all.filter((e) => e.kind === 'claim.made').map((e) => `claim:${e.id}`));
  return all.filter((e) => e.kind === kind && claims.has(String(e.data.claim)));
};

export async function cartWritten(files: Record<string, string> = {}, env: Record<string, string> = {}) {
  const w = makeWorld({ drafts: [DRAFT], files: { [CHECK]: '#!/bin/sh\nnode --test tests/unit.test.js\n', ...files } });
  await trust(w, []);
  const hub = await startHub(w, env);
  const s = ClaudeSession.open(w, w.repo);
  await s.start();
  await s.typed(ASK);
  const locked = (all: Ev[]) => all.some((e) => e.kind === 'definition.locked');
  let events = await settle(hub, locked, 10_000);
  for (const end = Date.now() + 300_000; !locked(events) && Date.now() < end;) {
    await s.read('tests/unit.test.js');
    events = await settle(hub, locked, 10_000);
  }
  expect(locked(events), 'the handed definition locked').toBe(true);
  await s.write('src/cart.js', CART_JS.replace('// end of cart', '// the total adds the lines'));
  return { w, hub, s };
}
