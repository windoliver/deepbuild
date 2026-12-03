import { expect, it } from 'vitest';
import { admit, committed, cycleIn, levelOf, message, openWorld, piece } from './helpers.ts';

const AC = '#4475.55b89499';
const A = 'acme/alpha';
const B = 'acme/beta';

it(`${AC} two concurrent installs, ${A}@2 using ${B}'s reading and ${B}@2 using ${A}'s, commit no cycle: one installs and the other is refused naming the cycle`, async () => {
  const w = await openWorld();
  await admit(w.host, piece({ id: A, provides: [levelOf(A)] }));
  await admit(w.host, piece({ id: B, provides: [levelOf(B)] }));
  const aUsesB = piece({ id: A, version: '2.0.0', provides: [levelOf(A)], uses: [levelOf(B)] });
  const bUsesA = piece({ id: B, version: '2.0.0', provides: [levelOf(B)], uses: [levelOf(A)] });
  const settled = await Promise.allSettled([
    w.host.install({ from: aUsesB, builtBy: null }),
    w.host.install({ from: bUsesA, builtBy: null }),
  ]);
  const outcomes = settled.map((s, i) => `${i ? B : A}@2.0.0: ${s.status === 'fulfilled' ? 'installed' : `refused: ${message(s.reason)}`}`);
  const onDisk = committed(w.home);
  expect(cycleIn(onDisk), `installed.json holds no cycle of uses (${outcomes.join('; ')})`).toBeNull();
  expect(cycleIn(await w.host.installed()), `the host's installed packages hold no cycle of uses (${outcomes.join('; ')})`).toBeNull();
  expect(settled.filter((s) => s.status === 'fulfilled'), `exactly one of the two installs goes through (${outcomes.join('; ')})`).toHaveLength(1);
  const refused = settled.find((s): s is PromiseRejectedResult => s.status === 'rejected')!;
  expect(message(refused.reason), 'the other is refused, naming the cycle').toMatch(/cycle/i);
  expect(message(refused.reason), 'the cycle names both packages').toContain(A);
  expect(message(refused.reason), 'the cycle names both packages').toContain(B);
  const winner = settled[0]!.status === 'fulfilled' ? A : B;
  const loser = winner === A ? B : A;
  expect(onDisk.map((e) => `${e.id}@${e.version}`).sort(), 'installed.json holds the winner at 2.0.0 and the refused package at 1.0.0').toEqual([`${winner}@2.0.0`, `${loser}@1.0.0`].sort());
}, 180_000);
