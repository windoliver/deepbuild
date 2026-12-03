import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { Agent, approvedHold, cleanup, deepAsYou, eventsOf, FLOOR_S, heldFor, ID, MINUTE, PUSH, startsIn, stopHub, world, worlds } from './helpers.ts';

afterAll(async () => {
  for (const w of worlds.splice(0)) await stopHub(w.hub).catch(() => undefined);
  await cleanup();
}, 5 * MINUTE);

const UNDECLARED = /undeclared|not declared/i;

describe(`#3252 AC7 ${ID.before}`, () => {
  it(`${ID.before} a home and record from before this, with no hold value set, hold 10 s and never read as undeclared`, async () => {
    const w = await world();
    const failures: string[] = [];
    const config = JSON.parse(readFileSync(join(w.root, 'config.json'), 'utf8')) as { asks: Record<string, unknown> };
    if (Object.keys(config.asks).some((k) => /hold/i.test(k))) failures.push(`the fixture's config.json already sets a hold: ${JSON.stringify(config.asks)}`);
    const a = await Agent.start(w);
    const hold = await approvedHold(w, a, PUSH);
    if (startsIn(hold.receipt) !== FLOOR_S) failures.push(`the receipt of ${hold.label} reads ${startsIn(hold.receipt) ?? 'no length'}, not 10 s: ${hold.receipt.slice(0, 300)}`);
    if (UNDECLARED.test(hold.receipt)) failures.push(`the receipt of ${hold.label} reads the hold as undeclared: ${hold.receipt.slice(0, 300)}`);
    failures.push(...await heldFor(w, a, hold, FLOOR_S));
    const held = (await eventsOf(w)).filter((e) => e.kind === 'approval.held' && e.subject === hold.h.ask);
    if (held.some((e) => UNDECLARED.test(JSON.stringify(e.data)))) failures.push(`the approval.held of ${hold.h.ask} reads the hold as undeclared: ${JSON.stringify(held.map((e) => e.data))}`);
    for (const args of [['inbox', '--json'], ['status']]) {
      const r = await deepAsYou(w, args);
      if (UNDECLARED.test(r.text)) failures.push(`deep ${args.join(' ')} reads the hold as undeclared: ${r.text.slice(0, 400)}`);
    }
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60 * MINUTE);
});
