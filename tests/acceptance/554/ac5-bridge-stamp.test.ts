import { describe, it } from 'vitest';
import { DELAY, PLUGIN, TILT, foldProgram, manifestFor, tiltBytes, tiltDeclaration, tiltPiece } from './fixtures.ts';
import {
  AC, FULL, TIMEOUT, bridgeFailures, failsNaming, none, playMatch, sameHashes, useBuilds, useChildren, useCleanup, useTemp,
  type BridgeSend, type MatchAsk, type Planted,
} from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useCleanup();
useChildren();
const temp = useTemp();

const STEPS = 420;
const SENDS: BridgeSend[] = [60, 130, 200, 270, 340].map((at, k) => ({ player: 2, at, plugin: PLUGIN, payload: { class: TILT, bytes: tiltBytes(100 + 50 * k) } }));
const ask = (planted?: Planted): MatchAsk => ({
  document: tiltPiece(), programs: [foldProgram()], steps: STEPS, plays: {}, relay: { seed: 554 }, bridge: SENDS,
  install: { plugin: PLUGIN, manifest: manifestFor({ [TILT]: tiltDeclaration() }) }, ...(planted ? { planted } : {}),
});

describe(`${AC[5]} a bridge entry in a match is stamped delay steps on`, () => {
  it(`${AC[5]} a bridge entry on player 2's copy is stamped delay match steps after the step the input track's rule gives and reaches player 1 at that step with no rollback`, async () => {
    const m = await playMatch(builds.show(), temp(), 'AC5: the tilt table for two', ask());
    none([...bridgeFailures(m.copies, SENDS, DELAY, 'AC5'), ...sameHashes(m.copies[0]!, m.copies[1]!, 'AC5: copy 1 and copy 2', STEPS - 20)], 'AC5: bridge entries stamped delay steps on');
  }, TIMEOUT);

  it(`${AC[5]} a planted core that stamps it at the next step makes player 1 roll back on every bridge entry and fails, naming the step`, async () => {
    const m = await playMatch(builds.show(), temp(), 'AC5: the tilt table for two, planted', ask('net_bridge_at_next_step'));
    const f = bridgeFailures(m.copies, SENDS, DELAY, 'AC5 planted');
    for (const b of SENDS) failsNaming(f, [new RegExp(`rolled back over step ${b.at + 1}\\b`)], `AC5 planted: player 1's rollback for the bridge entry stamped at step ${b.at + 1}`);
  }, TIMEOUT);
});
