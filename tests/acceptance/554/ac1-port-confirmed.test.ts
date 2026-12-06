import { hitsProgram } from '../210/programs.ts';
import { describe, expect, it } from 'vitest';
import { GEAR, HITS, NOTES, PORT, gearManifest, notesPlays, portPiece } from './fixtures.ts';
import {
  AC, FULL, TIMEOUT, confirmedSendFailures, failsNaming, none, outsOf, playMatch, portOf, rollbacksOf, sentEntries, useBuilds, useChildren, useCleanup, useTemp,
  type MatchAsk, type Planted,
} from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useCleanup();
useChildren();
const temp = useTemp();

const STEPS = 480;
const LATE = [
  { player: 2, step: 107, to: 1, at: 113 },
  { player: 1, step: 202, to: 2, at: 209 },
  { player: 2, step: 307, to: 1, at: 314 },
  { player: 1, step: 402, to: 2, at: 408 },
];
const ask = (planted?: Planted): MatchAsk => ({
  document: portPiece(), programs: [hitsProgram()], steps: STEPS, plays: notesPlays(STEPS),
  relay: { seed: 554, deliver: LATE }, connect: [PORT],
  install: { plugin: GEAR, manifest: gearManifest({ entries: [NOTES], rows: [HITS] }) }, ...(planted ? { planted } : {}),
});

describe(`${AC[1]} a port in a match sends only confirmed steps`, () => {
  it(`${AC[1]} under planted late inputs each copy's port sends only confirmed steps, each once, and both plug-ins receive the same entries by hash`, async () => {
    const m = await playMatch(builds.show(), temp(), 'AC1: the drum pad for two', ask());
    const f: string[] = [];
    for (const c of m.copies) {
      expect(portOf(c, PORT, 'AC1')['state'], `AC1: copy ${c.player}'s port is open after its Connect`).toBe('open');
      if (!rollbacksOf(c, 'AC1').length) f.push(`copy ${c.player} never rolled back, so the late inputs didn't bite`);
      f.push(...confirmedSendFailures(c, outsOf(c, PORT, 'AC1'), NOTES, 'hits', 'AC1'));
    }
    const [one, two] = m.copies.map((c) => sentEntries(outsOf(c, PORT, 'AC1')));
    if (!one!.length) f.push('the plug-in on copy 1 received no entry');
    if (JSON.stringify(one) !== JSON.stringify(two)) f.push(`the two plug-ins received different entries by hash: ${one!.length} and ${two!.length} entries`);
    none(f, 'AC1: confirmed steps only, the same entries on both plug-ins');
  }, TIMEOUT);

  it(`${AC[1]} a planted port that sends predicted steps sends an entry a rollback later replaced and fails, naming the step`, async () => {
    const m = await playMatch(builds.show(), temp(), 'AC1: the drum pad for two, planted', ask('net_port_sends_predicted'));
    const f = m.copies.flatMap((c) => confirmedSendFailures(c, outsOf(c, PORT, 'AC1 planted'), NOTES, 'hits', 'AC1 planted'));
    const replaced = m.copies.flatMap((c) => rollbacksOf(c, 'AC1 planted').flatMap((r) => Array.from({ length: r.from - r.to + 1 }, (_, i) => r.to + i)));
    failsNaming(f, [new RegExp(`step (${[...new Set(replaced)].join('|') || 'none'})\\b`)], 'AC1: the port that sends predicted steps, named at a step a rollback replaced');
  }, TIMEOUT);
});
