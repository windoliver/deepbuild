import { describe, expect, it } from 'vitest';
import { Replica } from '../184/helpers.ts';
import { pieceOf } from '../556/helpers.ts';
import { GAP_COURSE } from '../1069/fixtures.ts';
import { keep } from '../1069/stage.ts';
import { MACHINE, TIMEOUT, driveBin, gpuClients, openStage, platformerInput, playtest, shown } from './helpers.ts';

async function playOnFreshReplica(frames: number[]): Promise<{ ok: unknown; clients: string[] }> {
  const replica = await Replica.start(driveBin('debug'));
  const reply = await replica.call({ call: 'play', piece: pieceOf(keep({ course: GAP_COURSE })), seed: 5877, span: { steps: 120 }, values: [], frames });
  return { ok: reply['ok'], clients: gpuClients(replica.pid) };
}

describe('a run that draws no frame needs no GPU', () => {
  it('a play with no frames asked opens no GPU device in the replica process', async () => {
    const { ok, clients } = await playOnFreshReplica([]);
    expect(ok).toBe(true);
    expect(clients).toEqual([]);
  }, TIMEOUT);

  it('a play that records a frame opens a GPU device in the replica process', async () => {
    const { ok, clients } = await playOnFreshReplica([0]);
    expect(ok).toBe(true);
    expect(clients.length).toBeGreaterThan(0);
  }, TIMEOUT);

  it('a playtest with no frames takes no GPU lease, and one with frames takes it as today', async () => {
    const s = await openStage(MACHINE.four);
    const none = await playtest(s, await platformerInput(undefined, { runs: 2 }));
    expect(none.testsRun, shown(none)).toBe(2);
    expect(await s.granted()).not.toContain('gpu');
    const framed = await playtest(s, await platformerInput(undefined, { runs: 2, frames: { every: 1 } }));
    expect(framed.testsRun, shown(framed)).toBe(2);
    expect(await s.granted()).toContain('gpu');
  }, TIMEOUT);
});
