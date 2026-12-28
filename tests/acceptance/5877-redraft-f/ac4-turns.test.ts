import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, boundKind, leaseHolds, openHub, playtestInput, runPlaytest, show, type Held } from './helpers.ts';

const BOUND = 4;

function longestWait(holds: Held[], holder: string, from: number): number {
  const mine = holds.filter((h) => h.holder === holder);
  const others = holds.filter((h) => h.holder !== holder);
  const until = Math.max(...mine.map((h) => h.to));
  const marks = [...new Set([from, until, ...holds.flatMap((h) => [h.from, h.to])])].filter((t) => t >= from && t <= until).sort((a, b) => a - b);
  let longest = 0;
  let since: number | undefined;
  for (const t of marks) {
    const waiting = t < until && !mine.some((h) => h.from <= t && h.to > t) && others.some((h) => h.from <= t && h.to > t);
    if (waiting) since ??= t;
    else if (since !== undefined) {
      longest = Math.max(longest, t - since);
      since = undefined;
    }
  }
  return longest;
}

describe(`${AC[4]} two sessions asking for twenty take turns`, () => {
  it(`${AC[4]} two playtests asking for twenty each are granted in turn, and neither waits longer than one run while the other holds a replica`, async () => {
    const hub = await openHub({ kinds: [boundKind(BOUND)] });
    const from = Date.now();
    const [a, b] = await Promise.all([runPlaytest(hub, playtestInput()), runPlaytest(hub, playtestInput({ seed: 5878 }))]);
    for (const r of [a, b]) expect(r['at_once'], `each asks for twenty and is granted the bound of ${BOUND}: ${show({ at_once: r['at_once'], why: r['at_once_why'] })}`).toBe(BOUND);
    const holds = await leaseHolds(hub.record, 'replica');
    const holders = [...new Set(holds.map((h) => h.holder))];
    expect(holders.length, `the lease record holds replica leases of two sessions: ${show(holders)}`).toBe(2);
    const oneRun = 2 * Math.max(...holds.map((h) => h.to - h.from));
    const over = holders.map((holder) => ({ holder, wait: longestWait(holds, holder, from) })).filter((w) => w.wait > oneRun);
    expect(over.map((w) => `${w.holder} waited ${w.wait} ms while the other held a replica, longer than one run's ${oneRun} ms`).join('; '), 'the sessions that waited longer than one run').toBe('');
  }, TIMEOUT);
});
